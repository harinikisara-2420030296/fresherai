import test from 'node:test';
import assert from 'node:assert';
import http from 'http';
import { spawn } from 'child_process';
import {
  getLLMConfig,
  createLLM,
  invokeWithRetry,
  executeStructuredPromptWithMeta,
  llmGenerateQuestionSchema,
  createRedisClient
} from '../packages/shared/index.js';
import { createInterviewTools } from '../services/interview-service/tools.js';
import { createInterviewAgentGraph } from '../services/interview-service/graph.js';

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function httpRequest(method, url, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port,
        path: parsedUrl.pathname + parsedUrl.search,
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...headers
        }
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => { raw += c; });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(raw) });
          } catch (e) {
            resolve({ status: res.statusCode, body: raw });
          }
        });
      }
    );
    req.on('error', reject);
    req.setTimeout(15000, () => {
      req.destroy();
      reject(new Error(`Request timeout: ${method} ${url}`));
    });
    if (payload) req.write(payload);
    req.end();
  });
}

test('LLM Factory, Tools & LangGraph Agent Unit Suite', async (t) => {
  await t.test('1. LLM Provider & API Key Validation + Strict Mode', async () => {
    const origProvider = process.env.LLM_PROVIDER;
    const origGemini = process.env.GEMINI_API_KEY;
    const origOpenAI = process.env.OPENAI_API_KEY;

    try {
      process.env.LLM_PROVIDER = 'gemini';
      process.env.GEMINI_API_KEY = 'your_gemini_api_key_here';
      const cfg1 = getLLMConfig();
      assert.strictEqual(cfg1.isConfigured, false);
      assert.ok(cfg1.reason.includes('GEMINI_API_KEY'));
      assert.strictEqual(createLLM({ strict: false }), null);
      assert.throws(() => createLLM({ strict: true }), /GEMINI_API_KEY/);

      process.env.LLM_PROVIDER = 'openai';
      process.env.OPENAI_API_KEY = '';
      const cfg2 = getLLMConfig();
      assert.strictEqual(cfg2.isConfigured, false);
      assert.ok(cfg2.reason.includes('OPENAI_API_KEY'));

      process.env.OPENAI_API_KEY = 'sk-test-valid-mock-key-1234567890';
      const cfg3 = getLLMConfig();
      assert.strictEqual(cfg3.isConfigured, true);
      assert.strictEqual(cfg3.provider, 'openai');
      const openaiInstance = createLLM({ strict: true });
      assert.ok(openaiInstance !== null);

      // Explicit fallback provenance check (never pretends fallback is LLM)
      process.env.LLM_PROVIDER = 'gemini';
      process.env.GEMINI_API_KEY = '';
      const result = await executeStructuredPromptWithMeta({
        prompt: 'Generate question',
        schema: llmGenerateQuestionSchema,
        fallbackGenerator: () => ({ question: 'Explicit fallback question about JavaScript closures.' })
      });
      assert.strictEqual(result.meta.source, 'fallback');
      assert.ok(result.meta.fallbackReason);
    } finally {
      process.env.LLM_PROVIDER = origProvider;
      process.env.GEMINI_API_KEY = origGemini;
      process.env.OPENAI_API_KEY = origOpenAI;
    }
  });

  await t.test('2. Retry Helper Recovers on Transient Errors and Fails Fast on Auth Errors', async () => {
    let attempts = 0;
    const res = await invokeWithRetry(
      async () => {
        attempts++;
        if (attempts < 2) {
          const err = new Error('429 rate limit exceeded');
          err.status = 429;
          throw err;
        }
        return 'ok';
      },
      { maxRetries: 3, baseDelayMs: 20 }
    );
    assert.strictEqual(res, 'ok');
    assert.strictEqual(attempts, 2);

    let authAttempts = 0;
    await assert.rejects(
      () =>
        invokeWithRetry(
          async () => {
            authAttempts++;
            const err = new Error('401 API_KEY_INVALID');
            err.status = 401;
            throw err;
          },
          { maxRetries: 3, baseDelayMs: 20 }
        ),
      /401/
    );
    assert.strictEqual(authAttempts, 1);
  });

  await t.test('3. All 7 Real Callable LangChain Tools Execute & Enforce Candidate Isolation', async () => {
    const store = new Map();
    const redis = createRedisClient('redis://127.0.0.1:6399'); // uses in-memory fallback cleanly
    const mockSession = {
      _id: 'sess_tool_1',
      userId: 'user_A',
      candidateId: 'cand_A',
      role: 'Backend Developer',
      type: 'technical',
      useResume: true,
      currentIndex: 1,
      totalQuestions: 6,
      difficulty: 'easy',
      currentTopic: 'Authentication',
      coveredTopics: ['Authentication'],
      strongAreas: [],
      weakAreas: [],
      questions: [{ index: 1, text: 'Explain how you implemented authentication in your project.', topic: 'Authentication', difficulty: 'easy', answer: '', scores: {} }]
    };
    store.set('sess_tool_1', mockSession);

    const { tools, toolMap } = createInterviewTools({
      getSessionRecord: async (id) => store.get(id) || null,
      saveSessionRecord: async (s) => { store.set(s._id, s); return s; },
      redis,
      feedbackServiceUrl: 'http://127.0.0.1:59994',
      userServiceUrl: 'http://127.0.0.1:59991'
    });

    assert.strictEqual(tools.length, 7);

    // 1. analyze_resume
    const resumeParsed = JSON.parse(await toolMap.analyze_resume.invoke({
      resumeText: 'Built a scalable microservices platform with Java, Spring Boot, PostgreSQL, Redis, and Docker.',
      role: 'Backend Developer'
    }));
    assert.ok(resumeParsed.skills.includes('Java'));
    assert.ok(resumeParsed.skills.includes('Redis'));

    // 2. retrieve_interview_history (authorized vs unauthorized)
    const histAllowed = JSON.parse(await toolMap.retrieve_interview_history.invoke({
      sessionId: 'sess_tool_1',
      candidateId: 'cand_A'
    }));
    assert.strictEqual(histAllowed.authorized, true);

    const histDenied = JSON.parse(await toolMap.retrieve_interview_history.invoke({
      sessionId: 'sess_tool_1',
      candidateId: 'cand_B'
    }));
    assert.strictEqual(histDenied.authorized, false);
    assert.ok(histDenied.error.includes('Access denied'));

    // 3. evaluate_candidate_answer
    const evalRes = JSON.parse(await toolMap.evaluate_candidate_answer.invoke({
      question: 'Explain how you implemented authentication in your project.',
      answer: 'I used JWT authentication with short-lived access tokens and httpOnly refresh tokens.',
      role: 'Backend Developer',
      type: 'technical',
      timedOut: false
    }));
    assert.ok(evalRes.score > 0);

    // 4. adjust_question_difficulty (up on strong score, down on weak score)
    const upDiff = JSON.parse(await toolMap.adjust_question_difficulty.invoke({
      currentDifficulty: 'easy',
      recentScores: [90],
      questionNumber: 1
    }));
    assert.strictEqual(upDiff.newDifficulty, 'medium');

    const downDiff = JSON.parse(await toolMap.adjust_question_difficulty.invoke({
      currentDifficulty: 'hard',
      recentScores: [40],
      questionNumber: 3
    }));
    assert.strictEqual(downDiff.newDifficulty, 'medium');

    // 5. generate_follow_up (JWT follow-up probing why JWT over sessions)
    const followUp = JSON.parse(await toolMap.generate_follow_up.invoke({
      role: 'Backend Developer',
      type: 'technical',
      previousQuestion: 'Explain how you implemented authentication in your project.',
      candidateAnswer: 'I used JWT authentication.',
      previousScore: 76,
      topic: 'Authentication',
      difficulty: 'medium',
      askedQuestions: ['Explain how you implemented authentication in your project.']
    }));
    assert.strictEqual(followUp.isFollowUp, true);
    assert.ok(/jwt|session|refresh|token/i.test(followUp.question));

    // 6. generate_interview_question (no duplicate)
    const nextQ = JSON.parse(await toolMap.generate_interview_question.invoke({
      role: 'Backend Developer',
      type: 'technical',
      difficulty: 'medium',
      targetTopic: 'DBMS & Indexing',
      resumeAnalysis: resumeParsed,
      askedQuestions: ['Explain how you implemented authentication in your project.', followUp.question],
      questionNumber: 3,
      totalQuestions: 6
    }));
    assert.ok(nextQ.question.length > 15);
    assert.notStrictEqual(nextQ.question, followUp.question);

    // 7. generate_final_interview_report
    const report = JSON.parse(await toolMap.generate_final_interview_report.invoke({
      sessionId: 'sess_tool_1',
      candidateId: 'cand_A'
    }));
    assert.ok(report.summary);
    assert.strictEqual(store.get('sess_tool_1').status, 'completed');

    await redis.quit();
  });

  await t.test('4. LangGraph StateGraph Multi-Turn Execution & Adaptive Difficulty', async () => {
    const store = new Map();
    const redis = createRedisClient('redis://127.0.0.1:6399');
    const graph = createInterviewAgentGraph({
      getSessionRecord: async (id) => store.get(id) || null,
      saveSessionRecord: async (s) => { store.set(s._id, s); return s; },
      redis,
      feedbackServiceUrl: 'http://127.0.0.1:59994',
      userServiceUrl: 'http://127.0.0.1:59991'
    });

    const sessionId = 'lg_test_1';
    const turn1 = await graph.invoke(
      {
        sessionId,
        candidateId: 'cand_lg',
        role: 'Java Backend Developer',
        interviewType: 'technical',
        useResume: true,
        resumeText: 'Proficient in Java, Spring Boot, Hibernate, PostgreSQL, and Docker.',
        questionNumber: 1,
        totalQuestions: 3,
        latestAnswer: null,
        difficulty: 'easy'
      },
      { configurable: { thread_id: sessionId } }
    );

    assert.ok(turn1.generatedQuestion?.text);
    assert.ok(turn1.resumeAnalysis?.skills?.includes('Java'));

    // Persist turn 1 session
    store.set(sessionId, {
      _id: sessionId,
      userId: 'user_lg',
      candidateId: 'cand_lg',
      role: 'Java Backend Developer',
      type: 'technical',
      useResume: true,
      resumeContext: 'Proficient in Java, Spring Boot, Hibernate, PostgreSQL, and Docker.',
      resumeAnalysis: turn1.resumeAnalysis,
      currentIndex: 1,
      totalQuestions: 3,
      currentTopic: turn1.generatedQuestion.topic,
      coveredTopics: turn1.coveredTopics,
      difficulty: turn1.generatedQuestion.difficulty,
      strongAreas: [],
      weakAreas: [],
      questions: [{
        index: 1,
        text: turn1.generatedQuestion.text,
        topic: turn1.generatedQuestion.topic,
        difficulty: turn1.generatedQuestion.difficulty,
        answer: 'I implemented JWT authentication with Spring Security and Redis token blacklisting.',
        code: '',
        timedOut: false
      }]
    });

    const turn2 = await graph.invoke(
      {
        sessionId,
        candidateId: 'cand_lg',
        role: 'Java Backend Developer',
        interviewType: 'technical',
        useResume: true,
        questionNumber: 1,
        totalQuestions: 3,
        latestQuestionText: turn1.generatedQuestion.text,
        latestAnswer: 'I implemented JWT authentication with Spring Security and Redis token blacklisting.',
        latestCode: '',
        latestTimedOut: false
      },
      { configurable: { thread_id: sessionId } }
    );

    assert.ok(turn2.latestEvaluation?.score > 0);
    assert.ok(turn2.generatedQuestion?.text);
    assert.notStrictEqual(turn2.generatedQuestion.text, turn1.generatedQuestion.text);

    await redis.quit();
  });
});

test('End-to-End Microservices Integration: 3 Distinct Sessions, Candidate Isolation, Resume & Roadmap', async () => {
  const services = [
    { name: 'Gateway', port: 5000, dir: 'services/api-gateway' },
    { name: 'User Service', port: 5001, dir: 'services/user-service' },
    { name: 'Resume Service', port: 5002, dir: 'services/resume-service' },
    { name: 'Interview Service', port: 5003, dir: 'services/interview-service' },
    { name: 'Feedback Service', port: 5004, dir: 'services/feedback-service' },
    { name: 'Roadmap Service', port: 5005, dir: 'services/roadmap-service' }
  ];

  const procs = services.map((s) =>
    spawn('node', ['index.js'], {
      cwd: s.dir,
      stdio: 'pipe',
      env: { ...process.env, PORT: String(s.port) }
    })
  );

  try {
    // Wait for services to listen
    await wait(5500);

    const headersA = { Authorization: 'Bearer mock_token_candidate_alpha' };
    const headersB = { Authorization: 'Bearer mock_token_candidate_beta' };
    const headersC = { Authorization: 'Bearer mock_token_candidate_gamma' };

    // Sync users & give Candidate A and B distinct resumes
    await httpRequest('POST', 'http://127.0.0.1:5000/api/auth/sync', {
      firebaseUid: 'candidate_alpha',
      name: 'Alpha Candidate',
      email: 'alpha@college.edu'
    }, headersA);
    await httpRequest('POST', 'http://127.0.0.1:5001/internal/update-resume', {
      userId: 'candidate_alpha',
      fileName: 'Alpha_Backend.pdf',
      text: 'Built distributed microservices with Java, Spring Boot, PostgreSQL, Redis caching, and JWT authentication.'
    });

    await httpRequest('POST', 'http://127.0.0.1:5000/api/auth/sync', {
      firebaseUid: 'candidate_beta',
      name: 'Beta Candidate',
      email: 'beta@college.edu'
    }, headersB);
    await httpRequest('POST', 'http://127.0.0.1:5001/internal/update-resume', {
      userId: 'candidate_beta',
      fileName: 'Beta_Frontend.pdf',
      text: 'Frontend developer specializing in React 18, TypeScript, Next.js, Tailwind CSS, and GraphQL state management.'
    });

    // Session 1: Backend Developer with Java/Redis/JWT resume
    const s1 = await httpRequest('POST', 'http://127.0.0.1:5000/api/interviews', {
      role: 'Backend Developer',
      type: 'technical',
      useResume: true
    }, headersA);
    assert.strictEqual(s1.status, 200);
    const s1Id = s1.body.data._id;
    const s1Q1 = s1.body.data.questions[0].text;
    assert.ok(s1Q1.length > 10);

    // Candidate Isolation: Candidate B cannot read Candidate A's session
    const crossRead = await httpRequest('GET', `http://127.0.0.1:5000/api/interviews/${s1Id}`, null, headersB);
    assert.strictEqual(crossRead.status, 403);

    // Candidate A submits JWT answer -> verify follow-up / next question generated & persisted
    const s1A1 = await httpRequest('POST', `http://127.0.0.1:5000/api/interviews/${s1Id}/answer`, {
      answer: 'I used JWT authentication with access tokens and refresh tokens stored in Redis.',
      code: '',
      timedOut: false
    }, headersA);
    assert.strictEqual(s1A1.status, 200);
    assert.strictEqual(s1A1.body.data.finished, false);
    const s1Q2 = s1A1.body.data.nextQuestion.text;
    assert.notStrictEqual(s1Q2, s1Q1);

    // Session 2: Frontend Developer with React/TypeScript resume
    const s2 = await httpRequest('POST', 'http://127.0.0.1:5000/api/interviews', {
      role: 'Frontend Developer',
      type: 'technical',
      useResume: true
    }, headersB);
    assert.strictEqual(s2.status, 200);
    const s2Q1 = s2.body.data.questions[0].text;
    assert.notStrictEqual(s2Q1, s1Q1);

    // Session 3: HR Interview without resume
    const s3 = await httpRequest('POST', 'http://127.0.0.1:5000/api/interviews', {
      role: 'ML Engineer',
      type: 'hr',
      useResume: false
    }, headersC);
    assert.strictEqual(s3.status, 200);
    const s3Id = s3.body.data._id;
    const s3Questions = [s3.body.data.questions[0].text];

    // Complete all 6 questions of Session 3 and verify no duplicates + final report
    for (let i = 1; i <= 6; i++) {
      const ansRes = await httpRequest('POST', `http://127.0.0.1:5000/api/interviews/${s3Id}/answer`, {
        answer: `Detailed response for HR question ${i} explaining teamwork, ownership, time management, and measurable project outcomes.`,
        code: '',
        timedOut: false
      }, headersC);
      assert.strictEqual(ansRes.status, 200);
      if (i < 6) {
        assert.strictEqual(ansRes.body.data.finished, false);
        assert.ok(!s3Questions.includes(ansRes.body.data.nextQuestion.text), 'Duplicate question detected');
        s3Questions.push(ansRes.body.data.nextQuestion.text);
      } else {
        assert.strictEqual(ansRes.body.data.finished, true);
      }
    }

    const reportRes = await httpRequest('GET', `http://127.0.0.1:5000/api/interviews/${s3Id}/report`, null, headersC);
    assert.strictEqual(reportRes.status, 200);
    assert.strictEqual(reportRes.body.data.status, 'completed');
    assert.strictEqual(reportRes.body.data.reportStatus, 'ready');
    assert.strictEqual(reportRes.body.data.questions.length, 6);

    // Existing modules: Resume Scorer & Roadmap Generator still work
    const roadmapRes = await httpRequest('POST', 'http://127.0.0.1:5000/api/roadmaps', {
      role: 'Backend Engineer',
      salaryLPA: '12 LPA',
      useResume: false
    }, headersA);
    assert.strictEqual(roadmapRes.status, 200);
    assert.ok(roadmapRes.body.data.modules.length >= 3);

    const scoreRes = await httpRequest('POST', 'http://127.0.0.1:5000/api/resume/score', {
      useStoredResume: true
    }, headersA);
    assert.strictEqual(scoreRes.status, 200);
    assert.ok(typeof scoreRes.body.data.score === 'number');
  } finally {
    for (const p of procs) {
      p.kill('SIGTERM');
    }
  }
});
