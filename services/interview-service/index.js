import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import axios from 'axios';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import {
  logger,
  AppError,
  ErrorCodes,
  errorHandler,
  createInterviewSchema,
  submitAnswerSchema,
  createRedisClient,
  getLLMConfig
} from '@fresher-ai/shared';
import { Interview } from './models.js';
import { createInterviewAgentGraph } from './graph.js';

const app = express();
const PORT = process.env.PORT || process.env.INTERVIEW_SERVICE_PORT || 5003;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/fresher_ai';
const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
const FEEDBACK_SERVICE_URL = process.env.FEEDBACK_SERVICE_URL || 'http://localhost:5004';
const USER_SERVICE_URL = process.env.USER_SERVICE_URL || 'http://localhost:5001';

app.use(helmet());
app.use(cors());
app.use(express.json());

// Initialize Redis Client
const redis = createRedisClient(REDIS_URL);

// In-Memory Storage Fallback (active if MongoDB is unavailable)
const memInterviews = new Map();

// Preload Seeded Completed Interview (for immediate report demo)
const seedInterviewTech = {
  _id: 'demo_interview_tech_1',
  userId: '6650a1b2c3d4e5f6a7b8c9d0',
  candidateId: 'demo_user_harini_123',
  role: 'Backend Developer',
  type: 'technical',
  useResume: true,
  status: 'completed',
  totalQuestions: 6,
  currentIndex: 6,
  currentTopic: 'System Design',
  coveredTopics: ['JavaScript', 'React', 'Closures', 'MongoDB', 'Algorithms', 'System Design'],
  difficulty: 'hard',
  strongAreas: ['Algorithms', 'JavaScript Internals', 'Distributed Caching'],
  weakAreas: ['Query Profiling'],
  overallScore: 88,
  summary: 'The candidate demonstrated strong technical proficiency across JavaScript runtime internals, asynchronous patterns, database design, algorithms, and distributed caching systems.',
  strengths: [
    'High algorithmic problem-solving speed and optimal O(N) Kadane implementation',
    'Accurate understanding of JavaScript closures, scopes, and prototype mechanics',
    'Solid architectural awareness regarding distributed Redis rate limiters and atomicity'
  ],
  areasToImprove: [
    'Elaborate more on query profiling tools like MongoDB executionStats',
    'Detail memory leak prevention techniques when utilizing long-lived closures',
    'Mention high-availability patterns such as Redis Sentinel in system design'
  ],
  recommendations: [
    'Practice live coding complex dynamic programming problems under strict timers.',
    'Dive deeper into database isolation levels and distributed consensus algorithms.',
    'Refine system design diagrams and back-of-the-envelope capacity estimations.'
  ],
  reportStatus: 'ready',
  reportSource: 'seed',
  startedAt: new Date(Date.now() - 7200000).toISOString(),
  completedAt: new Date(Date.now() - 6600000).toISOString(),
  questions: [
    {
      index: 1,
      text: 'What is the difference between null and undefined in JavaScript, and how do they behave in type comparisons?',
      topic: 'JavaScript Fundamentals',
      difficulty: 'easy',
      source: 'seed',
      askedAt: new Date(Date.now() - 7200000).toISOString(),
      answer: 'undefined means a variable has been declared but has not yet been assigned a value, whereas null is an assignment value that represents the intentional absence of any object value.',
      code: '',
      timedOut: false,
      scores: { score: 88, clarity: 85, relevance: 90, communication: 86, correctness: 90, detail: 84, efficiency: 85, creativity: 80, problemSolving: 88 },
      feedback: 'Excellent explanation covering both primitive semantics and strict equality comparisons.',
      suggestedImprovements: ['Mention practical use cases in API payloads.']
    },
    {
      index: 2,
      text: 'How do you handle state management in a React application? When would you choose Context API versus external state libraries?',
      topic: 'React State Management',
      difficulty: 'easy',
      source: 'seed',
      askedAt: new Date(Date.now() - 7100000).toISOString(),
      answer: 'For local component state, useState and useReducer are ideal. For low-frequency global data like theme or auth, Context API works well. For high-frequency updates, Redux Toolkit or Zustand prevent unnecessary re-renders.',
      code: '',
      timedOut: false,
      scores: { score: 85, clarity: 86, relevance: 88, communication: 84, correctness: 86, detail: 82, efficiency: 85, creativity: 80, problemSolving: 85 },
      feedback: 'Very clear distinction between local component state and global selector-based architectures.',
      suggestedImprovements: ['Mention server state tools like TanStack Query.']
    },
    {
      index: 3,
      text: 'Explain the concept of closures in JavaScript and provide an example use case.',
      topic: 'Closures & Scope',
      difficulty: 'medium',
      source: 'seed',
      askedAt: new Date(Date.now() - 7000000).toISOString(),
      answer: 'A closure is the combination of a function bundled together with references to its surrounding lexical environment.',
      code: 'function createCounter() {\n  let count = 0;\n  return () => ++count;\n}',
      timedOut: false,
      scores: { score: 90, clarity: 92, relevance: 90, communication: 90, correctness: 92, detail: 88, efficiency: 90, creativity: 85, problemSolving: 92 },
      feedback: 'Strong definition accompanied by a concise, working code snippet.',
      suggestedImprovements: ['Mention memory considerations if closures retain large object references.']
    },
    {
      index: 4,
      text: 'How do you design database indexes in MongoDB to optimize search queries on a large collection?',
      topic: 'DBMS & Indexing',
      difficulty: 'medium',
      source: 'seed',
      askedAt: new Date(Date.now() - 6900000).toISOString(),
      answer: 'Indexes support efficient execution of queries in MongoDB using B-tree structures following the Equality, Sort, Range (ESR) rule.',
      code: 'db.users.createIndex({ status: 1, createdAt: -1 });',
      timedOut: false,
      scores: { score: 82, clarity: 80, relevance: 85, communication: 82, correctness: 84, detail: 80, efficiency: 82, creativity: 78, problemSolving: 84 },
      feedback: 'Good citation of the ESR rule and acknowledgement of write trade-offs.',
      suggestedImprovements: ['Mention explain("executionStats") for query profiling.']
    },
    {
      index: 5,
      text: 'Write a JavaScript function to find the maximum subarray sum (Kadane’s algorithm) in O(N) time.',
      topic: 'DSA & Coding',
      difficulty: 'hard',
      source: 'seed',
      askedAt: new Date(Date.now() - 6800000).toISOString(),
      answer: 'Here is the implementation of Kadane algorithm that tracks current subarray sum and updates the global maximum:',
      code: 'function maxSubArray(nums) {\n  let currentMax = nums[0];\n  let globalMax = nums[0];\n  for (let i = 1; i < nums.length; i++) {\n    currentMax = Math.max(nums[i], currentMax + nums[i]);\n    globalMax = Math.max(globalMax, currentMax);\n  }\n  return globalMax;\n}',
      timedOut: false,
      scores: { score: 95, clarity: 94, relevance: 96, communication: 92, correctness: 96, detail: 90, efficiency: 98, creativity: 88, problemSolving: 96 },
      feedback: 'Optimal O(N) time and O(1) space complexity solution. Clean syntax.',
      suggestedImprovements: ['Discuss handling edge cases when array is completely negative.']
    },
    {
      index: 6,
      text: 'How would you architect a distributed rate limiter that handles 100,000 requests per second across microservices?',
      topic: 'System Design',
      difficulty: 'hard',
      source: 'seed',
      askedAt: new Date(Date.now() - 6700000).toISOString(),
      answer: 'Use Redis with a sliding window log or token bucket algorithm implemented via Lua scripts to ensure atomic execution.',
      code: '',
      timedOut: false,
      scores: { score: 86, clarity: 85, relevance: 88, communication: 85, correctness: 88, detail: 84, efficiency: 88, creativity: 84, problemSolving: 88 },
      feedback: 'Solid architectural proposal emphasizing atomicity with Redis Lua scripts.',
      suggestedImprovements: ['Mention Redis Sentinel for automatic failover.']
    }
  ]
};
memInterviews.set(seedInterviewTech._id, seedInterviewTech);

// Persistent Session Helpers
async function getSessionRecord(sessionId) {
  if (mongoose.connection.readyState === 1) {
    try {
      const doc = mongoose.Types.ObjectId.isValid(sessionId)
        ? await Interview.findById(sessionId)
        : await Interview.findOne({ _id: sessionId });
      if (doc) return doc;
    } catch (e) {
      // fallback to memory
    }
  }
  return memInterviews.get(String(sessionId)) || null;
}

async function saveSessionRecord(session) {
  const idStr = session._id.toString();
  if (typeof session.save === 'function') {
    await session.save();
  }
  memInterviews.set(idStr, session.toObject ? session.toObject() : session);
  return session;
}

function assertSessionOwnership(interview, user) {
  const ownerCandidate = interview.candidateId?.toString();
  const ownerUser = interview.userId?.toString();
  const reqCandidate = user.firebaseUid?.toString();
  const reqUser = user._id?.toString();

  const matchesCandidate = ownerCandidate && reqCandidate && ownerCandidate === reqCandidate;
  const matchesUser = ownerUser && reqUser && ownerUser === reqUser;

  if (!matchesCandidate && !matchesUser) {
    throw new AppError(
      'Access denied: You do not have permission to access another candidate\'s interview session.',
      403,
      ErrorCodes.FORBIDDEN
    );
  }
}

// Initialize LangGraph Interview Agent
const interviewAgentGraph = createInterviewAgentGraph({
  getSessionRecord,
  saveSessionRecord,
  redis,
  feedbackServiceUrl: FEEDBACK_SERVICE_URL,
  userServiceUrl: USER_SERVICE_URL
});

// Initialize BullMQ Queue with error handling
let reportQueue = null;
try {
  const queueConnection = new IORedis(REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    retryStrategy: () => null
  });
  queueConnection.on('error', (err) => {
    logger.warn(`BullMQ Redis queue connection notice: ${err.message}. Direct LangGraph report generation active.`);
  });
  reportQueue = new Queue('report-generation', { connection: queueConnection });
  reportQueue.on('error', (err) => {
    logger.warn(`BullMQ queue notice: ${err.message}`);
  });
  logger.info('BullMQ report-generation queue initialized');
} catch (err) {
  logger.warn(`BullMQ queue initialization note: ${err.message}`);
}

// Connect to MongoDB with 2s timeout
mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 2000 })
  .then(() => logger.info(`Interview Service connected to MongoDB: ${MONGO_URI}`))
  .catch((err) => logger.warn(`MongoDB not detected (${err.message}). High-performance memory persistence active.`));

// Health Check
app.get('/health', (req, res) => {
  res.json({
    success: true,
    service: 'interview-service',
    status: 'healthy',
    db: mongoose.connection.readyState === 1 ? 'mongodb' : 'in-memory-ready',
    llm: getLLMConfig(),
    timestamp: new Date().toISOString()
  });
});

// Middleware to resolve User (including real uploaded resume from MongoDB or User Service)
const getUserIdFromHeader = async (req) => {
  const firebaseUid = req.headers['x-user-id'] || 'demo_user_harini_123';

  if (mongoose.connection.readyState === 1) {
    try {
      const usersCollection = mongoose.connection.collection('users');
      const user = await usersCollection.findOne({ firebaseUid });
      if (user) return user;
    } catch (e) {
      // fall through
    }
  }

  // Fetch authoritative user & uploaded resume from user-service
  try {
    const userRes = await axios.get(`${USER_SERVICE_URL}/internal/user/${encodeURIComponent(firebaseUid)}`, {
      timeout: 2000
    });
    if (userRes?.data?.data) {
      return userRes.data.data;
    }
  } catch (e) {
    // non-blocking fallback
  }

  return {
    _id: '6650a1b2c3d4e5f6a7b8c9d0',
    firebaseUid,
    name: req.headers['x-user-name'] || 'Kisara Harini',
    coins: 3590,
    resume: {
      text: 'Experienced in React, Node.js, Express, MongoDB, and REST APIs.'
    }
  };
};

// ==========================================
// REST API Routes
// ==========================================

// POST /api/interviews: Create and start a new adaptive LangGraph mock interview
app.post('/api/interviews', async (req, res, next) => {
  try {
    const user = await getUserIdFromHeader(req);
    const { role, type, useResume } = createInterviewSchema.parse(req.body);
    const totalQuestions = Number(process.env.TOTAL_QUESTIONS) || 6;

    // 1. Deduct 50 coins via user-service
    try {
      await axios.post(`${USER_SERVICE_URL}/internal/deduct-coins`, {
        userId: user._id || user.firebaseUid,
        amount: 50,
        reason: `AI Mock Interview: ${role} (${type.toUpperCase()})`
      });
    } catch (coinErr) {
      const msg = coinErr?.response?.data?.message || 'Insufficient interview coins.';
      return next(new AppError(msg, 400, ErrorCodes.INSUFFICIENT_COINS));
    }

    // 2. Prepare session ID and invoke LangGraph Agent for Question 1
    const tempSessionId = `interview_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const resumeText = (useResume && user.resume?.text) ? user.resume.text : '';

    const agentResult = await interviewAgentGraph.invoke(
      {
        sessionId: tempSessionId,
        candidateId: user.firebaseUid,
        role,
        interviewType: type,
        useResume,
        resumeText,
        questionNumber: 1,
        totalQuestions,
        latestAnswer: null,
        difficulty: 'easy'
      },
      { configurable: { thread_id: tempSessionId } }
    );

    const q1 = agentResult.generatedQuestion;
    if (!q1?.text) {
      return next(new AppError('Interview Agent failed to generate opening question.', 502, ErrorCodes.LLM_ERROR));
    }

    const interviewData = {
      _id: tempSessionId,
      userId: user._id,
      candidateId: user.firebaseUid,
      role,
      type,
      useResume,
      resumeContext: resumeText.slice(0, 4000),
      resumeAnalysis: agentResult.resumeAnalysis || null,
      status: 'in_progress',
      totalQuestions,
      currentIndex: 1,
      currentTopic: q1.topic,
      coveredTopics: agentResult.coveredTopics || [q1.topic],
      difficulty: q1.difficulty || 'easy',
      strongAreas: [],
      weakAreas: [],
      toolHistory: agentResult.toolHistory || [],
      questions: [{
        index: 1,
        text: q1.text,
        topic: q1.topic,
        difficulty: q1.difficulty,
        isFollowUp: false,
        followUpReason: '',
        requiresCode: Boolean(q1.requiresCode),
        source: q1.source,
        provider: q1.provider || '',
        model: q1.model || '',
        fallbackReason: q1.fallbackReason || '',
        askedAt: new Date().toISOString()
      }],
      startedAt: new Date().toISOString(),
      createdAt: new Date().toISOString()
    };

    if (mongoose.connection.readyState === 1) {
      try {
        // Remove string _id before MongoDB ObjectId creation
        const { _id: _omit, ...mongoPayload } = interviewData;
        const interviewDoc = await Interview.create(mongoPayload);
        interviewData._id = interviewDoc._id.toString();
      } catch (e) {
        logger.warn(`MongoDB interview creation fallback to memory: ${e.message}`);
      }
    }

    memInterviews.set(interviewData._id.toString(), interviewData);

    // 3. Persist live session & agent state in Redis
    const sessionState = {
      candidateId: user.firebaseUid,
      currentIndex: 1,
      questionStartTimestamp: Date.now(),
      currentTopic: interviewData.currentTopic,
      difficulty: interviewData.difficulty,
      coveredTopics: interviewData.coveredTopics,
      strongAreas: interviewData.strongAreas,
      weakAreas: interviewData.weakAreas
    };
    await redis.set(`session:interview:${interviewData._id}`, JSON.stringify(sessionState), 'EX', 3600);

    res.json({
      success: true,
      data: {
        ...interviewData,
        llmStatus: {
          source: q1.source,
          provider: q1.provider,
          model: q1.model,
          fallbackReason: q1.fallbackReason
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/interviews: List all interviews owned by the authenticated candidate
app.get('/api/interviews', async (req, res, next) => {
  try {
    const user = await getUserIdFromHeader(req);
    if (mongoose.connection.readyState === 1) {
      try {
        const interviews = await Interview.find({
          $or: [{ userId: user._id }, { candidateId: user.firebaseUid }]
        }).sort({ createdAt: -1 });
        if (interviews.length > 0) return res.json({ success: true, data: interviews });
      } catch (e) {
        // fallback
      }
    }

    const userList = Array.from(memInterviews.values()).filter(
      (i) => i.candidateId === user.firebaseUid || i.userId?.toString() === user._id?.toString()
    );
    res.json({ success: true, data: userList });
  } catch (err) {
    next(err);
  }
});

// GET /api/interviews/:id: Fetch live interview session state, timer & agent context
app.get('/api/interviews/:id', async (req, res, next) => {
  try {
    const user = await getUserIdFromHeader(req);
    const interview = await getSessionRecord(req.params.id);

    if (!interview) {
      return next(new AppError('Interview session not found', 404, ErrorCodes.NOT_FOUND));
    }

    assertSessionOwnership(interview, user);

    if (interview.status === 'completed') {
      return res.json({
        success: true,
        data: {
          _id: interview._id,
          status: 'completed',
          role: interview.role,
          type: interview.type
        }
      });
    }

    // Read Redis session state for 60s timer calculation & agent metadata
    let secondsRemaining = 60;
    let redisMeta = null;
    try {
      const rawSession = await redis.get(`session:interview:${interview._id}`);
      if (rawSession) {
        redisMeta = JSON.parse(rawSession);
        const elapsedSec = Math.floor((Date.now() - redisMeta.questionStartTimestamp) / 1000);
        secondsRemaining = Math.max(0, 60 - elapsedSec);
      }
    } catch (e) {
      secondsRemaining = 60;
    }

    const currentQuestion = interview.questions[interview.currentIndex - 1] || interview.questions[0];
    const prevQuestion = interview.currentIndex > 1 ? interview.questions[interview.currentIndex - 2] : null;
    const conversationHistory = interview.questions
      .slice(0, Math.max(0, interview.currentIndex - 1))
      .map((q) => ({
        index: q.index,
        question: q.text,
        topic: q.topic,
        difficulty: q.difficulty,
        isFollowUp: Boolean(q.isFollowUp),
        answer: q.answer,
        score: q.scores?.score ?? 0,
        feedback: q.feedback
      }));

    res.json({
      success: true,
      data: {
        _id: interview._id,
        role: interview.role,
        type: interview.type,
        useResume: Boolean(interview.useResume),
        status: interview.status,
        currentIndex: interview.currentIndex,
        totalQuestions: interview.totalQuestions || 6,
        currentQuestion,
        secondsRemaining,
        previousFeedback: prevQuestion?.feedback || null,
        previousEvaluation: prevQuestion ? {
          score: prevQuestion.scores?.score ?? 0,
          feedback: prevQuestion.feedback,
          suggestedImprovements: prevQuestion.suggestedImprovements || []
        } : null,
        currentTopic: redisMeta?.currentTopic || currentQuestion?.topic || interview.currentTopic,
        difficulty: redisMeta?.difficulty || currentQuestion?.difficulty || interview.difficulty,
        coveredTopics: redisMeta?.coveredTopics || interview.coveredTopics || [],
        strongAreas: redisMeta?.strongAreas || interview.strongAreas || [],
        weakAreas: redisMeta?.weakAreas || interview.weakAreas || [],
        conversationHistory,
        llmStatus: {
          source: currentQuestion?.source || 'llm',
          provider: currentQuestion?.provider || null,
          model: currentQuestion?.model || null,
          fallbackReason: currentQuestion?.fallbackReason || null
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/interviews/:id/answer: Save answer -> LangGraph evaluates -> updates state -> decides & generates next question
app.post('/api/interviews/:id/answer', async (req, res, next) => {
  try {
    const user = await getUserIdFromHeader(req);
    const { answer, code = '', timedOut = false } = submitAnswerSchema.parse(req.body);

    const interview = await getSessionRecord(req.params.id);
    if (!interview) {
      return next(new AppError('Interview session not found', 404, ErrorCodes.NOT_FOUND));
    }

    assertSessionOwnership(interview, user);

    if (interview.status === 'completed') {
      return res.json({
        success: true,
        data: { finished: true, feedback: 'Interview is already completed.' }
      });
    }

    const currentIdx = interview.currentIndex;
    const totalQuestions = interview.totalQuestions || 6;
    const currentQ = interview.questions[currentIdx - 1];

    if (!currentQ) {
      return next(new AppError('Question state mismatch', 500, ErrorCodes.INTERNAL_ERROR));
    }

    // 1. Server-side timer check via Redis (60s + 10s grace limit)
    let isTimedOut = Boolean(timedOut);
    try {
      const rawSession = await redis.get(`session:interview:${interview._id}`);
      if (rawSession) {
        const parsed = JSON.parse(rawSession);
        const elapsedSec = Math.floor((Date.now() - parsed.questionStartTimestamp) / 1000);
        if (elapsedSec > 70 && !isTimedOut) {
          isTimedOut = true;
          logger.warn(`Server-side 60s timer enforcement triggered for interview ${interview._id}, Q${currentIdx}`);
        }
      }
    } catch (e) {
      // Non-blocking
    }

    const finalAnswerText = isTimedOut && !answer.trim() ? 'No answer provided. Time over.' : answer;

    // 2. Save candidate's answer immediately before LangGraph evaluation/planning
    currentQ.answer = finalAnswerText;
    currentQ.code = code;
    currentQ.timedOut = isTimedOut;

    // 3. Run LangGraph Interview Agent: evaluate_turn -> adjust_difficulty -> agent_orchestrator -> ToolNode -> next question or report
    const sessionIdStr = interview._id.toString();
    const agentResult = await interviewAgentGraph.invoke(
      {
        sessionId: sessionIdStr,
        candidateId: user.firebaseUid,
        role: interview.role,
        interviewType: interview.type,
        useResume: Boolean(interview.useResume),
        resumeText: interview.resumeContext || '',
        resumeAnalysis: interview.resumeAnalysis || null,
        questionNumber: currentIdx,
        totalQuestions,
        latestQuestionText: currentQ.text,
        latestAnswer: finalAnswerText,
        latestCode: code,
        latestTimedOut: isTimedOut,
        currentTopic: currentQ.topic || interview.currentTopic,
        coveredTopics: interview.coveredTopics || [],
        difficulty: interview.difficulty || currentQ.difficulty || 'easy',
        strongAreas: interview.strongAreas || [],
        weakAreas: interview.weakAreas || []
      },
      { configurable: { thread_id: sessionIdStr } }
    );

    const evaluation = agentResult.latestEvaluation;
    if (!evaluation) {
      return next(new AppError('Answer evaluation failed inside Interview Agent.', 502, ErrorCodes.LLM_ERROR));
    }

    // 4. Persist evaluation scores on current question
    currentQ.scores = {
      score: evaluation.score,
      clarity: evaluation.clarity,
      relevance: evaluation.relevance,
      communication: evaluation.communication,
      correctness: evaluation.correctness,
      detail: evaluation.detail,
      efficiency: evaluation.efficiency,
      creativity: evaluation.creativity,
      problemSolving: evaluation.problemSolving
    };
    currentQ.feedback = evaluation.feedback;
    currentQ.suggestedImprovements = evaluation.suggestedImprovements || [];
    currentQ.evaluationSource = evaluation.source || 'llm';

    // Update persistent agent state fields
    interview.difficulty = agentResult.difficulty || interview.difficulty;
    interview.currentTopic = agentResult.currentTopic || interview.currentTopic;
    interview.coveredTopics = agentResult.coveredTopics || interview.coveredTopics;
    interview.strongAreas = agentResult.strongAreas || interview.strongAreas;
    interview.weakAreas = agentResult.weakAreas || interview.weakAreas;
    if (Array.isArray(agentResult.toolHistory)) {
      interview.toolHistory = [...(interview.toolHistory || []), ...agentResult.toolHistory].slice(-30);
    }

    // 5. Advance or Complete Session
    if (currentIdx < totalQuestions) {
      const nextQData = agentResult.generatedQuestion;
      if (!nextQData?.text) {
        return next(new AppError('Interview Agent failed to produce the next question.', 502, ErrorCodes.LLM_ERROR));
      }

      const nextIdx = currentIdx + 1;
      const newQ = {
        index: nextIdx,
        text: nextQData.text,
        topic: nextQData.topic || interview.currentTopic,
        difficulty: nextQData.difficulty || interview.difficulty,
        isFollowUp: Boolean(nextQData.isFollowUp),
        followUpReason: nextQData.followUpReason || '',
        requiresCode: Boolean(nextQData.requiresCode),
        source: nextQData.source || 'llm',
        provider: nextQData.provider || '',
        model: nextQData.model || '',
        fallbackReason: nextQData.fallbackReason || '',
        askedAt: new Date().toISOString()
      };

      interview.questions.push(newQ);
      interview.currentIndex = nextIdx;
      await saveSessionRecord(interview);

      // Update Redis timer & agent state
      await redis.set(`session:interview:${sessionIdStr}`, JSON.stringify({
        candidateId: user.firebaseUid,
        currentIndex: nextIdx,
        questionStartTimestamp: Date.now(),
        currentTopic: interview.currentTopic,
        difficulty: interview.difficulty,
        coveredTopics: interview.coveredTopics,
        strongAreas: interview.strongAreas,
        weakAreas: interview.weakAreas
      }), 'EX', 3600);

      return res.json({
        success: true,
        data: {
          finished: false,
          feedback: evaluation.feedback,
          evaluation: {
            score: evaluation.score,
            feedback: evaluation.feedback,
            suggestedImprovements: evaluation.suggestedImprovements,
            source: evaluation.source
          },
          nextQuestion: interview.questions[interview.questions.length - 1],
          agentState: {
            difficulty: interview.difficulty,
            currentTopic: interview.currentTopic,
            coveredTopics: interview.coveredTopics,
            strongAreas: interview.strongAreas,
            weakAreas: interview.weakAreas,
            isFollowUp: newQ.isFollowUp,
            followUpReason: newQ.followUpReason
          },
          llmStatus: {
            source: newQ.source,
            provider: newQ.provider,
            model: newQ.model,
            fallbackReason: newQ.fallbackReason
          }
        }
      });
    } else {
      // Final Question Completed: report was already synthesized by LangGraph complete_interview node
      const finalReport = agentResult.finalReport;
      interview.status = 'completed';
      interview.completedAt = new Date().toISOString();
      if (finalReport) {
        interview.overallScore = finalReport.overallScore;
        interview.summary = finalReport.summary;
        interview.strengths = finalReport.strengths;
        interview.areasToImprove = finalReport.areasToImprove;
        interview.recommendations = finalReport.recommendations;
        interview.reportStatus = 'ready';
        interview.reportSource = finalReport.source || 'llm';
      } else {
        interview.reportStatus = 'pending';
      }

      await saveSessionRecord(interview);
      await redis.del(`session:interview:${sessionIdStr}`);

      if (!finalReport && reportQueue) {
        try {
          await reportQueue.add('generate-report', { interviewId: sessionIdStr });
        } catch (queueErr) {
          logger.warn(`BullMQ add job notice: ${queueErr.message}`);
        }
      }

      return res.json({
        success: true,
        data: {
          finished: true,
          feedback: evaluation.feedback,
          evaluation: {
            score: evaluation.score,
            feedback: evaluation.feedback,
            suggestedImprovements: evaluation.suggestedImprovements,
            source: evaluation.source
          },
          overallScore: interview.overallScore,
          message: 'All questions completed! Your comprehensive performance report is ready.'
        }
      });
    }
  } catch (err) {
    next(err);
  }
});

// GET /api/interviews/:id/report: Fetch completed report (scoped to candidate)
app.get('/api/interviews/:id/report', async (req, res, next) => {
  try {
    const user = await getUserIdFromHeader(req);
    const interview = await getSessionRecord(req.params.id);

    if (!interview) {
      return next(new AppError('Interview report not found', 404, ErrorCodes.NOT_FOUND));
    }

    assertSessionOwnership(interview, user);

    res.json({
      success: true,
      data: interview
    });
  } catch (err) {
    next(err);
  }
});

app.use(errorHandler);

app.listen(PORT, () => {
  const llm = getLLMConfig();
  logger.info(`Interview Service running on port ${PORT} (LLM: ${llm.provider}/${llm.model}, configured=${llm.isConfigured})`);
});
