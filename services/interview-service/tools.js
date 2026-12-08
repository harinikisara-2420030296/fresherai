import axios from 'axios';
import mongoose from 'mongoose';
import {
  z,
  tool,
  logger,
  executeStructuredPromptWithMeta,
  llmResumeAnalysisSchema,
  llmAgentQuestionSchema,
  llmEvaluateAnswerExtendedSchema,
  llmGenerateReportSchema
} from '@fresher-ai/shared';

const normalizeText = (str = '') =>
  String(str).toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();

const isDuplicateQuestion = (candidateQuestion, askedQuestions = []) => {
  const normCandidate = normalizeText(candidateQuestion);
  if (!normCandidate) return true;
  return askedQuestions.some((q) => {
    const normExisting = normalizeText(typeof q === 'string' ? q : q?.text || '');
    if (!normExisting) return false;
    if (normCandidate === normExisting) return true;
    // Check high word overlap (>= 80%)
    const wordsA = new Set(normCandidate.split(' ').filter((w) => w.length > 3));
    const wordsB = new Set(normExisting.split(' ').filter((w) => w.length > 3));
    if (wordsA.size < 4 || wordsB.size < 4) return false;
    let overlap = 0;
    for (const w of wordsA) if (wordsB.has(w)) overlap++;
    return overlap / Math.min(wordsA.size, wordsB.size) >= 0.8;
  });
};

const TOPIC_CATALOG = {
  technical: [
    'Resume & Project Architecture',
    'DSA & Coding Challenge',
    'JavaScript / Python / Java Internals',
    'OOP & Design Principles',
    'DBMS & Query Optimization',
    'Operating Systems & Concurrency',
    'Computer Networks & Security',
    'System Design & Scalability'
  ],
  hr: [
    'Background & Technical Motivation',
    'Ownership & Problem Solving Under Pressure',
    'Teamwork & Conflict Resolution',
    'Adaptability & Handling Failure',
    'Time Management & Prioritization',
    'Career Vision & Culture Fit'
  ]
};

function extractFallbackResumeAnalysis(resumeText = '', role = 'Software Engineer') {
  const knownSkills = [
    'JavaScript', 'TypeScript', 'React', 'Next.js', 'Node.js', 'Express',
    'Python', 'Django', 'FastAPI', 'Java', 'Spring Boot', 'C++',
    'MongoDB', 'PostgreSQL', 'MySQL', 'Redis', 'Docker', 'Kubernetes',
    'AWS', 'GraphQL', 'REST API', 'Microservices', 'LangChain', 'TensorFlow', 'PyTorch', 'Git'
  ];
  const detectedSkills = knownSkills.filter((skill) =>
    new RegExp(`\\b${skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(resumeText)
  );
  const sentences = resumeText
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);

  const projectSnippets = sentences
    .filter((s) => /built|developed|engineered|created|designed|project|platform|system|api|app/i.test(s))
    .slice(0, 3)
    .map((s, idx) => ({
      name: `Resume Highlight ${idx + 1}`,
      technologies: detectedSkills.slice(0, 4),
      summary: s.slice(0, 180)
    }));

  const suggestedTopics = [
    ...detectedSkills.slice(0, 3).map((s) => `${s} & Practical Architecture`),
    'DSA & Coding',
    'DBMS & System Design'
  ];

  return {
    candidateName: 'Candidate',
    primaryRoleFit: role,
    experienceLevel: /senior|lead|5\+\s*years/i.test(resumeText) ? 'intermediate' : 'fresher',
    skills: detectedSkills.length > 0 ? detectedSkills : ['Problem Solving', 'Web Development', 'Databases'],
    projects: projectSnippets,
    suggestedTopics: suggestedTopics.length > 0 ? suggestedTopics : TOPIC_CATALOG.technical.slice(0, 4)
  };
}

function buildContextualFallbackQuestion({
  role,
  type,
  difficulty,
  targetTopic,
  resumeAnalysis,
  askedQuestions = [],
  isFollowUp = false,
  candidateAnswer = '',
  previousQuestion = '',
  questionNumber = 1
}) {
  if (isFollowUp && candidateAnswer) {
    const ans = candidateAnswer.trim();
    const keywords = [
      { re: /\bjwt\b|json web token/i, q: `You mentioned using JWT. Why did you choose JWT over stateful session-based authentication, and how do you handle token revocation or refresh tokens?`, topic: 'Authentication & Security' },
      { re: /\bredis\b|cache|caching/i, q: `Following up on caching: how would you prevent cache stampedes or stale data if your Redis cache invalidates during peak traffic?`, topic: 'Caching & Scalability' },
      { re: /\bmongo|mongoose|nosql/i, q: `You referenced MongoDB. When would you embed documents versus reference them across collections, and how would you index that schema?`, topic: 'DBMS & Indexing' },
      { re: /\bsql|postgres|mysql|join/i, q: `Regarding your relational database approach: how do ACID isolation levels and B-Tree indexes affect write latency under heavy concurrency?`, topic: 'DBMS & Transactions' },
      { re: /\breact|hooks|context|redux|state/i, q: `Building on your React state answer: how do you prevent unnecessary component re-renders when sharing frequent updates across a large component tree?`, topic: 'Frontend Performance' },
      { re: /\bmicroservice|docker|queue|kafka|bullmq/i, q: `In the distributed architecture you described, how do you handle partial service failures, retries, and idempotency between services?`, topic: 'Distributed Systems' },
      { re: /\bpython|java|javascript|async|thread|event loop/i, q: `Following up on your runtime explanation: what happens under the hood with memory or thread/event-loop blocking when an operation becomes CPU-bound?`, topic: 'Runtime & Concurrency' }
    ];

    for (const item of keywords) {
      if (item.re.test(ans) && !isDuplicateQuestion(item.q, askedQuestions)) {
        return {
          question: `[Fallback Follow-Up] ${item.q}`,
          topic: item.topic,
          difficulty,
          isFollowUp: true,
          followUpReason: 'Probing specific technology mentioned in candidate answer',
          requiresCode: false,
          expectedConcepts: ['Trade-offs', 'Edge cases', 'Production reliability']
        };
      }
    }

    const genericFollowUp = `[Fallback Follow-Up] Thinking deeper about "${previousQuestion.slice(0, 75)}...", what are the main edge cases or performance trade-offs of the approach you just described?`;
    if (!isDuplicateQuestion(genericFollowUp, askedQuestions)) {
      return {
        question: genericFollowUp,
        topic: targetTopic || 'Deep Dive',
        difficulty,
        isFollowUp: true,
        followUpReason: 'Probing depth and trade-offs from previous answer',
        requiresCode: false,
        expectedConcepts: ['Trade-offs', 'Failure modes']
      };
    }
  }

  // Resume-specific fallback question if resume skills/projects exist
  const skills = resumeAnalysis?.skills || [];
  const projects = resumeAnalysis?.projects || [];
  if (skills.length > 0 && questionNumber <= 2) {
    const skill = skills[(questionNumber - 1) % skills.length];
    const projHint = projects[0]?.summary ? ` referencing your project ("${projects[0].summary.slice(0, 70)}...")` : '';
    const q = `[Fallback Resume-Based] On your resume you list ${skill}. Walk me through a concrete technical challenge you solved using ${skill}${projHint} for a ${role} role.`;
    if (!isDuplicateQuestion(q, askedQuestions)) {
      return {
        question: q,
        topic: `${skill} & Resume Project`,
        difficulty,
        isFollowUp: false,
        followUpReason: '',
        requiresCode: false,
        expectedConcepts: [skill, 'Architecture', 'Problem Solving']
      };
    }
  }

  // Topic-driven non-duplicate fallback
  const pool = type === 'hr'
    ? [
        { topic: 'Motivation & Background', text: `[Fallback] Tell me about a technical project you built for ${role} that you are most proud of, and what role you played.` },
        { topic: 'Conflict Resolution', text: `[Fallback] Describe a time you disagreed with a teammate on a technical decision. How did you resolve it constructively?` },
        { topic: 'Ownership & Deadlines', text: `[Fallback] Tell me about a tight deadline where requirements changed mid-way. How did you prioritize and deliver?` },
        { topic: 'Learning from Failure', text: `[Fallback] Describe a significant bug or mistake you made in a project. What did you learn and change afterward?` },
        { topic: 'Team Collaboration', text: `[Fallback] How do you handle code reviews when receiving critical feedback on code you spent days writing?` },
        { topic: 'Career Growth', text: `[Fallback] What engineering skill are you currently strengthening to excel as a ${role}?` }
      ]
    : [
        { topic: 'DSA & Coding', text: `[Fallback] Coding Challenge (${difficulty}): Write a function in your preferred language to detect duplicates or find two numbers summing to a target in O(N) time. Explain time and space complexity.`, requiresCode: true },
        { topic: 'OOP & Design', text: `[Fallback] Explain polymorphism, encapsulation, and composition vs inheritance with a real ${role} example.` },
        { topic: 'DBMS & Indexing', text: `[Fallback] How do database indexes speed up queries, what data structures power them, and when can an index hurt performance?` },
        { topic: 'Operating Systems', text: `[Fallback] Explain the difference between processes, threads, and coroutines/event loops, including how race conditions and deadlocks occur.` },
        { topic: 'Computer Networks', text: `[Fallback] Trace what happens from typing a URL to receiving an HTTPS API response, covering DNS, TCP handshake, TLS, and HTTP status codes.` },
        { topic: 'System Design', text: `[Fallback] Design a scalable rate limiter or URL shortener for a ${role} service handling 10,000 requests per second.` }
      ];

  const chosen = pool.find((item) => !isDuplicateQuestion(item.text, askedQuestions)) || {
    topic: targetTopic || 'Engineering Concepts',
    text: `[Fallback Q${questionNumber}] Explain a core ${targetTopic || role} concept at ${difficulty} level and how you would apply it in production.`,
    requiresCode: false
  };

  return {
    question: chosen.text,
    topic: chosen.topic,
    difficulty,
    isFollowUp: false,
    followUpReason: '',
    requiresCode: Boolean(chosen.requiresCode),
    expectedConcepts: [chosen.topic, role]
  };
}

/**
 * Factory creating the 7 real callable LangChain tools backed by persistent state & LLM.
 */
export function createInterviewTools({
  getSessionRecord,
  saveSessionRecord,
  redis,
  feedbackServiceUrl,
  userServiceUrl
}) {
  // 1. analyze_resume
  const analyze_resume = tool(
    async ({ resumeText, role }) => {
      if (!resumeText || resumeText.trim().length < 15) {
        return JSON.stringify({
          source: 'none',
          candidateName: 'Candidate',
          primaryRoleFit: role,
          experienceLevel: 'fresher',
          skills: [],
          projects: [],
          suggestedTopics: TOPIC_CATALOG.technical.slice(0, 5),
          fallbackReason: 'No resume text provided.'
        });
      }

      const prompt = `Analyze the following candidate resume for a "${role}" mock interview.
Resume Text:
"""
${resumeText.slice(0, 4000)}
"""
Extract:
- candidateName
- primaryRoleFit
- experienceLevel ("fresher", "junior", or "intermediate")
- skills (concrete languages, frameworks, databases, cloud tools found in the resume)
- projects (list of { name, technologies, summary } from the resume)
- suggestedTopics (4-6 targeted interview topics grounded specifically in this resume and "${role}")`;

      const { data, meta } = await executeStructuredPromptWithMeta({
        prompt,
        schema: llmResumeAnalysisSchema,
        systemMessage: 'You are an expert technical recruiter extracting structured skills and projects from a resume. Output ONLY valid JSON.',
        fallbackGenerator: () => extractFallbackResumeAnalysis(resumeText, role),
        temperature: 0.1
      });

      return JSON.stringify({
        ...data,
        source: meta.source,
        provider: meta.provider,
        model: meta.model,
        fallbackReason: meta.fallbackReason
      });
    },
    {
      name: 'analyze_resume',
      description: 'Extracts structured skills, projects, experience level, and role-relevant interview topics from a candidate resume.',
      schema: z.object({
        resumeText: z.string().describe('Raw text extracted from the candidate uploaded resume'),
        role: z.string().describe('Target job role for the interview')
      })
    }
  );

  // 2. retrieve_interview_history
  const retrieve_interview_history = tool(
    async ({ sessionId, candidateId }) => {
      const session = await getSessionRecord(sessionId);
      if (!session) {
        return JSON.stringify({ error: 'Interview session not found', authorized: false });
      }

      // Strict candidate isolation check
      const ownerCandidateId = session.candidateId || session.userId?.toString();
      if (
        ownerCandidateId &&
        candidateId &&
        ownerCandidateId.toString() !== candidateId.toString() &&
        session.userId?.toString() !== candidateId.toString()
      ) {
        return JSON.stringify({
          error: 'Access denied: candidate cannot access another candidate interview history.',
          authorized: false
        });
      }

      let redisState = null;
      try {
        const raw = await redis.get(`session:interview:${sessionId}`);
        if (raw) redisState = JSON.parse(raw);
      } catch (e) {
        // non-blocking
      }

      const questions = session.questions || [];
      return JSON.stringify({
        authorized: true,
        sessionId: session._id.toString(),
        candidateId: ownerCandidateId,
        role: session.role,
        type: session.type,
        useResume: Boolean(session.useResume),
        resumeContext: session.resumeContext || '',
        resumeAnalysis: session.resumeAnalysis || null,
        currentIndex: session.currentIndex || 1,
        totalQuestions: session.totalQuestions || 6,
        currentTopic: redisState?.currentTopic || session.currentTopic || 'Core Concepts',
        coveredTopics: redisState?.coveredTopics || session.coveredTopics || [],
        difficulty: redisState?.difficulty || session.difficulty || 'easy',
        strongAreas: redisState?.strongAreas || session.strongAreas || [],
        weakAreas: redisState?.weakAreas || session.weakAreas || [],
        questionsAsked: questions.map((q) => ({
          index: q.index,
          text: q.text,
          topic: q.topic,
          difficulty: q.difficulty,
          isFollowUp: q.isFollowUp,
          source: q.source
        })),
        answersReceived: questions
          .filter((q) => q.answer || q.timedOut)
          .map((q) => ({
            index: q.index,
            question: q.text,
            answer: q.answer,
            code: q.code,
            timedOut: q.timedOut,
            score: q.scores?.score ?? 0,
            feedback: q.feedback
          })),
        evaluationScores: questions
          .filter((q) => q.scores && q.scores.score !== undefined && (q.answer || q.timedOut))
          .map((q) => ({ index: q.index, ...q.scores }))
      });
    },
    {
      name: 'retrieve_interview_history',
      description: 'Retrieves persistent interview session state, Q&A history, covered topics, strong/weak areas, and difficulty scoped strictly to sessionId and candidateId.',
      schema: z.object({
        sessionId: z.string().describe('Interview session ID'),
        candidateId: z.string().describe('Authenticated candidate ID or user ID for ownership verification')
      })
    }
  );

  // 3. evaluate_candidate_answer
  const evaluate_candidate_answer = tool(
    async ({ question, answer, code = '', role, type, timedOut = false }) => {
      try {
        const res = await axios.post(`${feedbackServiceUrl}/internal/evaluate`, {
          question,
          answer: timedOut && !answer.trim() ? 'No answer provided. Time over.' : answer,
          code,
          role,
          type,
          timedOut
        });
        if (res?.data?.data) {
          return JSON.stringify(res.data.data);
        }
      } catch (err) {
        logger.warn(`Feedback service HTTP call failed (${err.message}); evaluating directly via LLM factory.`);
      }

      if (timedOut || !answer || !answer.trim() || answer.toLowerCase().includes('no answer provided')) {
        return JSON.stringify({
          score: 0,
          clarity: 0,
          relevance: 0,
          communication: 0,
          correctness: 0,
          detail: 0,
          efficiency: 0,
          creativity: 0,
          problemSolving: 0,
          feedback: 'No answer was provided within the time limit.',
          suggestedImprovements: ['Provide a concise explanation even when uncertain.'],
          detectedStrengths: [],
          detectedGaps: ['Timed out without response'],
          followUpCandidate: false,
          followUpAngle: '',
          source: 'system_timeout',
          provider: null,
          model: null,
          fallbackReason: null
        });
      }

      const prompt = `Evaluate this ${type} interview answer for "${role}":
Question: "${question}"
Candidate Answer: "${answer}"
${code ? `Code:\n${code}` : ''}
Return 0-100 scores (score, clarity, relevance, communication, correctness, detail, efficiency, creativity, problemSolving), specific feedback referencing what they wrote, suggestedImprovements, detectedStrengths, detectedGaps, followUpCandidate, and followUpAngle.`;

      const { data, meta } = await executeStructuredPromptWithMeta({
        prompt,
        schema: llmEvaluateAnswerExtendedSchema,
        systemMessage: 'You are an exacting Senior Technical Interviewer. Output ONLY valid JSON.',
        fallbackGenerator: () => {
          const words = answer.trim().split(/\s+/).filter(Boolean).length;
          const base = Math.min(88, Math.max(45, 42 + words));
          return {
            score: base,
            clarity: base,
            relevance: base,
            communication: base,
            correctness: base,
            detail: Math.max(35, base - 5),
            efficiency: base,
            creativity: Math.max(35, base - 5),
            problemSolving: base,
            feedback: `[Fallback Evaluation] Feedback service unreachable & LLM unavailable (${words} words evaluated).`,
            suggestedImprovements: ['Add concrete technical examples and edge cases.'],
            detectedStrengths: ['Attempted explanation'],
            detectedGaps: ['LLM grading unavailable'],
            followUpCandidate: words >= 6,
            followUpAngle: 'trade-offs and implementation details'
          };
        },
        temperature: 0.1
      });

      return JSON.stringify({
        ...data,
        source: meta.source,
        provider: meta.provider,
        model: meta.model,
        fallbackReason: meta.fallbackReason
      });
    },
    {
      name: 'evaluate_candidate_answer',
      description: 'Evaluates the candidate answer and optional code across 8 dimensions, identifies strengths/gaps, and determines if a follow-up question is warranted.',
      schema: z.object({
        question: z.string(),
        answer: z.string(),
        code: z.string().optional().default(''),
        role: z.string(),
        type: z.enum(['technical', 'hr']),
        timedOut: z.boolean().optional().default(false)
      })
    }
  );

  // 4. adjust_question_difficulty
  const adjust_question_difficulty = tool(
    async ({ currentDifficulty, recentScores, questionNumber, timedOut = false }) => {
      const levels = ['easy', 'medium', 'hard'];
      const currentIdx = Math.max(0, levels.indexOf(currentDifficulty));
      const latestScore = recentScores.length > 0 ? recentScores[recentScores.length - 1] : 70;
      const avgScore = recentScores.length > 0
        ? recentScores.reduce((a, b) => a + b, 0) / recentScores.length
        : 70;

      let nextIdx = currentIdx;
      let reason = `Maintaining ${currentDifficulty} difficulty based on steady performance (${Math.round(avgScore)}/100 avg).`;

      if (timedOut || latestScore < 55) {
        nextIdx = Math.max(0, currentIdx - 1);
        reason = nextIdx < currentIdx
          ? `Stepping down difficulty from ${currentDifficulty} to ${levels[nextIdx]} after score ${latestScore}/100 to solidify fundamentals.`
          : `Keeping difficulty at ${levels[nextIdx]} after score ${latestScore}/100.`;
      } else if (latestScore >= 82 || (avgScore >= 78 && questionNumber >= 2)) {
        nextIdx = Math.min(2, currentIdx + 1);
        reason = nextIdx > currentIdx
          ? `Increasing difficulty from ${currentDifficulty} to ${levels[nextIdx]} due to strong performance (${latestScore}/100).`
          : `Maintaining peak ${levels[nextIdx]} difficulty for high-performing candidate (${latestScore}/100).`;
      } else if (questionNumber >= 4 && currentIdx === 0) {
        nextIdx = 1;
        reason = 'Progressing from easy to medium for later-stage interview depth.';
      }

      return JSON.stringify({
        previousDifficulty: currentDifficulty,
        newDifficulty: levels[nextIdx],
        latestScore,
        averageScore: Math.round(avgScore),
        reason
      });
    },
    {
      name: 'adjust_question_difficulty',
      description: 'Dynamically adjusts question difficulty (easy, medium, hard) based on candidate evaluation scores and interview stage.',
      schema: z.object({
        currentDifficulty: z.enum(['easy', 'medium', 'hard']),
        recentScores: z.array(z.number()),
        questionNumber: z.number(),
        timedOut: z.boolean().optional().default(false)
      })
    }
  );

  // 5. generate_follow_up
  const generate_follow_up = tool(
    async ({
      role,
      type,
      previousQuestion,
      candidateAnswer,
      candidateCode = '',
      previousScore,
      topic,
      difficulty,
      resumeSummary = '',
      askedQuestions = []
    }) => {
      const prompt = `You are conducting a live, adaptive multi-turn ${type} interview for a "${role}" position.
Current Difficulty: "${difficulty}"
Current Topic: "${topic}"
${resumeSummary ? `Candidate Resume Summary: ${resumeSummary}` : ''}

Previous Question You Asked:
"${previousQuestion}"

Candidate's Actual Answer:
"${candidateAnswer}"
${candidateCode ? `Candidate's Submitted Code:\n${candidateCode}` : ''}
Evaluation Score: ${previousScore}/100

Already Asked Questions (DO NOT REPEAT OR PARAPHRASE THESE):
${JSON.stringify(askedQuestions)}

Task:
Generate ONE sharp, natural conversational follow-up question directly responding to what the candidate just said in their answer.
Examples of great follow-ups:
- If they said "I used JWT authentication", ask: "Why did you choose JWT instead of session-based authentication, and how do you handle token expiration or refresh tokens?"
- If they mentioned Redis caching, ask about eviction policies, cache invalidation, or cache stampede protection.
- If they scored low (< 60), gently probe a foundational detail or ask them to clarify the specific gap in their reasoning.
- If they wrote code, ask about an edge case, time/space complexity, or optimization.

Return valid JSON matching:
{
  "question": "...",
  "topic": "${topic}",
  "difficulty": "${difficulty}",
  "isFollowUp": true,
  "followUpReason": "short explanation of why you are asking this follow-up based on their answer",
  "requiresCode": false,
  "expectedConcepts": ["concept1", "concept2"]
}`;

      const fallbackFn = () =>
        buildContextualFallbackQuestion({
          role,
          type,
          difficulty,
          targetTopic: topic,
          askedQuestions,
          isFollowUp: true,
          candidateAnswer,
          previousQuestion
        });

      const { data, meta } = await executeStructuredPromptWithMeta({
        prompt,
        schema: llmAgentQuestionSchema,
        systemMessage: 'You are a Senior Staff Engineer conducting a multi-turn conversational interview. Output ONLY valid JSON.',
        fallbackGenerator: fallbackFn,
        temperature: 0.55
      });

      // Anti-duplicate safeguard
      let finalQuestion = { ...data, isFollowUp: true, difficulty };
      if (isDuplicateQuestion(finalQuestion.question, askedQuestions)) {
        const deduped = fallbackFn();
        finalQuestion = { ...deduped, isFollowUp: true };
      }

      return JSON.stringify({
        ...finalQuestion,
        source: meta.source,
        provider: meta.provider,
        model: meta.model,
        fallbackReason: meta.fallbackReason
      });
    },
    {
      name: 'generate_follow_up',
      description: 'Generates a multi-turn contextual follow-up question directly referencing and probing deeper into the candidate previous answer.',
      schema: z.object({
        role: z.string(),
        type: z.enum(['technical', 'hr']),
        previousQuestion: z.string(),
        candidateAnswer: z.string(),
        candidateCode: z.string().optional().default(''),
        previousScore: z.number(),
        topic: z.string(),
        difficulty: z.enum(['easy', 'medium', 'hard']),
        resumeSummary: z.string().optional().default(''),
        askedQuestions: z.array(z.string()).default([])
      })
    }
  );

  // 6. generate_interview_question
  const generate_interview_question = tool(
    async ({
      role,
      type,
      difficulty,
      targetTopic,
      resumeAnalysis = null,
      interviewHistorySummary = '',
      askedQuestions = [],
      questionNumber = 1,
      totalQuestions = 6
    }) => {
      const resumeBlock = resumeAnalysis
        ? `Candidate Resume Profile:
- Skills: ${JSON.stringify(resumeAnalysis.skills || [])}
- Projects: ${JSON.stringify(resumeAnalysis.projects || [])}
- Suggested Resume Topics: ${JSON.stringify(resumeAnalysis.suggestedTopics || [])}`
        : 'No resume attached for this session.';

      const domainCoverage = type === 'technical'
        ? 'Supported domains: Resume-based technical questions, Project deep dives, DSA & coding (set requiresCode: true when asking to write code), Java/Python/JavaScript, OOP, DBMS, Operating Systems, Computer Networks, and System Design.'
        : 'Supported domains: Behavioral STAR scenarios, ownership, teamwork, conflict resolution, deadline management, learning from mistakes, and motivation.';

      const prompt = `You are a Senior Engineering Interviewer conducting Question ${questionNumber} of ${totalQuestions} for a "${role}" (${type}) interview.
Target Difficulty: "${difficulty}"
Target Topic to Explore Next: "${targetTopic}"
${domainCoverage}

${resumeBlock}

${interviewHistorySummary ? `Previous Interview Context & Performance:\n${interviewHistorySummary}` : 'This is the opening question of the interview.'}

Already Asked Questions (STRICTLY DO NOT REPEAT OR CLOSELY PARAPHRASE ANY OF THESE):
${JSON.stringify(askedQuestions)}

Session Uniqueness Seed: ${Date.now()}-${Math.floor(Math.random() * 100000)}

Instructions:
1. Generate ONE original, realistic, conversational interview question focused on "${targetTopic}" at "${difficulty}" difficulty.
2. If Resume Profile is provided and this is an early or project-focused question, directly reference a real skill or project from the candidate's resume.
3. For coding / DSA questions (especially around Q4-Q5 in technical interviews), ask a clear problem suitable for the code editor and set "requiresCode": true.
4. Ensure it is genuinely fresh and distinct from all previously asked questions.

Return valid JSON matching:
{
  "question": "...",
  "topic": "${targetTopic}",
  "difficulty": "${difficulty}",
  "isFollowUp": false,
  "followUpReason": "",
  "requiresCode": false,
  "expectedConcepts": ["concept1", "concept2"]
}`;

      const fallbackFn = () =>
        buildContextualFallbackQuestion({
          role,
          type,
          difficulty,
          targetTopic,
          resumeAnalysis,
          askedQuestions,
          isFollowUp: false,
          questionNumber
        });

      const { data, meta } = await executeStructuredPromptWithMeta({
        prompt,
        schema: llmAgentQuestionSchema,
        systemMessage: 'You are an expert Technical & Behavioral Interviewer generating unique dynamic questions. Output ONLY valid JSON.',
        fallbackGenerator: fallbackFn,
        temperature: 0.7
      });

      let finalQuestion = { ...data, difficulty, isFollowUp: false };

      // Guarantee no duplicate question even if LLM repeated something
      if (isDuplicateQuestion(finalQuestion.question, askedQuestions)) {
        logger.warn('Detected potential duplicate question from LLM; regenerating with strict exclusion.');
        const retry = await executeStructuredPromptWithMeta({
          prompt: `${prompt}\n\nCRITICAL: Your previous output duplicated an asked question. Pick a completely different angle on "${targetTopic}".`,
          schema: llmAgentQuestionSchema,
          systemMessage: 'Output ONLY valid JSON with a completely different question.',
          fallbackGenerator: fallbackFn,
          temperature: 0.85,
          maxRetries: 1
        });
        finalQuestion = isDuplicateQuestion(retry.data.question, askedQuestions)
          ? fallbackFn()
          : { ...retry.data, difficulty, isFollowUp: false };
      }

      return JSON.stringify({
        ...finalQuestion,
        source: meta.source,
        provider: meta.provider,
        model: meta.model,
        fallbackReason: meta.fallbackReason
      });
    },
    {
      name: 'generate_interview_question',
      description: 'Generates an original, non-duplicate interview question dynamically tailored to the role, resume analysis, topic, difficulty, and conversation history.',
      schema: z.object({
        role: z.string(),
        type: z.enum(['technical', 'hr']),
        difficulty: z.enum(['easy', 'medium', 'hard']),
        targetTopic: z.string(),
        resumeAnalysis: z.any().optional().nullable(),
        interviewHistorySummary: z.string().optional().default(''),
        askedQuestions: z.array(z.string()).default([]),
        questionNumber: z.number().default(1),
        totalQuestions: z.number().default(6)
      })
    }
  );

  // 7. generate_final_interview_report
  const generate_final_interview_report = tool(
    async ({ sessionId, candidateId }) => {
      const session = await getSessionRecord(sessionId);
      if (!session) {
        return JSON.stringify({ error: 'Interview session not found' });
      }

      const ownerCandidateId = session.candidateId || session.userId?.toString();
      if (
        ownerCandidateId &&
        candidateId &&
        ownerCandidateId.toString() !== candidateId.toString() &&
        session.userId?.toString() !== candidateId.toString()
      ) {
        return JSON.stringify({ error: 'Unauthorized report generation attempt' });
      }

      let report = null;
      try {
        const res = await axios.post(`${feedbackServiceUrl}/internal/generate-report`, {
          interviewId: sessionId,
          interviewData: session
        });
        if (res?.data?.data) {
          report = res.data.data;
        }
      } catch (err) {
        logger.warn(`Feedback service report HTTP call failed (${err.message}); synthesizing directly.`);
      }

      if (!report) {
        const questions = session.questions || [];
        const scores = questions.map((q) => q.scores?.score ?? 0);
        const overallScore = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;

        const { data, meta } = await executeStructuredPromptWithMeta({
          prompt: `Synthesize final interview report for ${session.role} (${session.type}), score ${overallScore}/100.\nQuestions & Answers:\n${questions.map((q, i) => `Q${i + 1}: ${q.text}\nAnswer: ${q.answer}\nScore: ${q.scores?.score ?? 0}`).join('\n')}`,
          schema: llmGenerateReportSchema,
          fallbackGenerator: () => ({
            overallScore,
            summary: `[Fallback Report] Completed ${questions.length} questions for ${session.role} with an overall score of ${overallScore}/100.`,
            strengths: session.strongAreas?.length >= 2 ? session.strongAreas.slice(0, 4) : ['Completed all interview stages', 'Demonstrated core role awareness'],
            areasToImprove: session.weakAreas?.length >= 2 ? session.weakAreas.slice(0, 4) : ['Expand on implementation trade-offs', 'Practice complexity analysis'],
            recommendations: ['Practice coding under timed constraints', 'Review core CS fundamentals and system design']
          })
        });
        report = { ...data, overallScore, source: meta.source, provider: meta.provider, model: meta.model, fallbackReason: meta.fallbackReason };
      }

      // Persist report fields on session
      session.overallScore = report.overallScore;
      session.summary = report.summary;
      session.strengths = report.strengths;
      session.areasToImprove = report.areasToImprove;
      session.recommendations = report.recommendations;
      session.reportStatus = 'ready';
      session.reportSource = report.source || 'llm';
      session.status = 'completed';
      session.completedAt = new Date().toISOString();
      await saveSessionRecord(session);

      if (session.userId) {
        try {
          await axios.post(`${userServiceUrl}/internal/invalidate-cache`, {
            userId: session.userId.toString()
          });
        } catch (e) {
          // non-blocking
        }
      }

      return JSON.stringify(report);
    },
    {
      name: 'generate_final_interview_report',
      description: 'Synthesizes and persists the final comprehensive multi-question interview report and invalidates dashboard cache.',
      schema: z.object({
        sessionId: z.string(),
        candidateId: z.string()
      })
    }
  );

  const tools = [
    analyze_resume,
    retrieve_interview_history,
    evaluate_candidate_answer,
    adjust_question_difficulty,
    generate_follow_up,
    generate_interview_question,
    generate_final_interview_report
  ];

  const toolMap = Object.fromEntries(tools.map((t) => [t.name, t]));

  return { tools, toolMap, TOPIC_CATALOG };
}
