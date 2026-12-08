import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import axios from 'axios';
import { Worker } from 'bullmq';
import IORedis from 'ioredis';
import dotenv from 'dotenv';
import {
  logger,
  AppError,
  ErrorCodes,
  errorHandler,
  llmEvaluateAnswerExtendedSchema,
  llmGenerateReportSchema,
  executeStructuredPromptWithMeta
} from '@fresher-ai/shared';

dotenv.config();

const app = express();
const PORT = process.env.PORT || process.env.FEEDBACK_SERVICE_PORT || 5004;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/fresher_ai';
const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
const USER_SERVICE_URL = process.env.USER_SERVICE_URL || 'http://localhost:5001';

app.use(helmet());
app.use(cors());
app.use(express.json());

// Connect to MongoDB with 2s timeout
mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 2000 })
  .then(() => logger.info(`Feedback Service connected to MongoDB: ${MONGO_URI}`))
  .catch((err) => logger.warn(`MongoDB not detected (${err.message}). In-memory feedback evaluation active.`));

// Health Check
app.get('/health', (req, res) => {
  res.json({
    success: true,
    service: 'feedback-service',
    status: 'healthy',
    db: mongoose.connection.readyState === 1 ? 'mongodb' : 'in-memory-ready',
    timestamp: new Date().toISOString()
  });
});

// ==========================================
// Evaluation Chain Logic
// ==========================================
export async function evaluateAnswerLogic({ question, answer, code, role, type, timedOut }) {
  if (timedOut || !answer || !answer.trim() || answer.toLowerCase().includes('no answer provided')) {
    return {
      score: 0,
      clarity: 0,
      relevance: 0,
      communication: 0,
      correctness: 0,
      detail: 0,
      efficiency: 0,
      creativity: 0,
      problemSolving: 0,
      feedback: "No answer was provided within the time limit, so it's impossible to assess your knowledge on this question.",
      suggestedImprovements: ["Provide a concise explanation even if you are unsure of every detail."],
      detectedStrengths: [],
      detectedGaps: ["Timed out / empty response"],
      followUpCandidate: false,
      followUpAngle: '',
      source: 'system_timeout',
      provider: null,
      model: null,
      fallbackReason: null
    };
  }

  const prompt = `You are an expert technical interviewer evaluating a candidate's answer for the role: "${role}" (${type}).
Question: "${question}"
Candidate Answer: "${answer}"
${code ? `Submitted Code: "${code}"` : ''}

Strictly evaluate the candidate's answer on the following 0-100 metrics:
- score (overall answer quality)
- clarity (structure and articulateness)
- relevance (directness in answering the core question)
- communication (professional vocabulary and presentation)
- correctness (technical accuracy or behavioral validity)
- detail (depth, examples, edge cases considered)
- efficiency (algorithmic optimality or concise reasoning)
- creativity (novel approaches or insightful connections)
- problemSolving (structured analytical methodology)
- feedback (1-2 friendly, specific sentences referencing what the candidate actually said)
- suggestedImprovements (2-3 short, actionable improvement bullet points)
- detectedStrengths (1-3 specific concepts the candidate explained well)
- detectedGaps (1-3 missing concepts or areas where depth was lacking)
- followUpCandidate (boolean: true if the answer mentioned an interesting technology/decision worth probing deeper OR left an important gap to follow up on)
- followUpAngle (if followUpCandidate is true, a short phrase describing what to probe next, e.g. "why JWT over session cookies and refresh token rotation")

Output format: JSON matching the schema.`;

  const fallbackGenerator = () => {
    const trimmed = answer.trim();
    const words = trimmed.split(/\s+/).filter(Boolean).length;
    const hasCode = Boolean(code && code.trim().length > 15);
    const hasTechnicalDepth = /jwt|session|redis|cache|index|b-tree|complexity|o\(n\)|async|promise|thread|mutex|sql|acid|docker|microservice|react|hook|state|api|http|security|xss|csrf/i.test(trimmed);

    let baseScore = Math.min(88, Math.max(42, Math.floor(38 + words * 1.1)));
    if (hasCode) baseScore = Math.min(94, baseScore + 10);
    if (hasTechnicalDepth) baseScore = Math.min(92, baseScore + 6);

    return {
      score: baseScore,
      clarity: Math.min(96, baseScore + 2),
      relevance: Math.min(96, baseScore + 3),
      communication: Math.min(95, baseScore + 1),
      correctness: baseScore,
      detail: Math.max(30, baseScore - 4),
      efficiency: Math.min(96, baseScore + 2),
      creativity: Math.max(35, baseScore - 4),
      problemSolving: Math.min(96, baseScore + 3),
      feedback: `[Fallback Evaluation] Evaluated based on response length (${words} words)${hasCode ? ' and submitted code' : ''}. Configure a valid LLM API key for deep semantic grading.`,
      suggestedImprovements: [
        "Include concrete implementation details, edge cases, and trade-offs.",
        "Mention time/space complexity or scalability implications.",
        "Support claims with a specific project example."
      ],
      detectedStrengths: hasTechnicalDepth ? ['Used relevant technical terminology'] : ['Attempted structured response'],
      detectedGaps: ['Deep semantic LLM grading unavailable (fallback mode)'],
      followUpCandidate: words >= 6,
      followUpAngle: words >= 6 ? 'trade-offs and edge cases of your chosen approach' : ''
    };
  };

  const { data, meta } = await executeStructuredPromptWithMeta({
    prompt,
    schema: llmEvaluateAnswerExtendedSchema,
    systemMessage: 'You are an exacting Engineering Hiring Director. Output ONLY valid JSON.',
    fallbackGenerator,
    temperature: 0.1
  });

  return {
    ...data,
    source: meta.source,
    provider: meta.provider,
    model: meta.model,
    fallbackReason: meta.fallbackReason
  };
}

// POST /internal/evaluate: Evaluate single answer
app.post('/internal/evaluate', async (req, res, next) => {
  try {
    const { question, answer, code, role, type, timedOut } = req.body;
    const result = await evaluateAnswerLogic({ question, answer, code, role, type, timedOut });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// Comprehensive Final Report Chain
// ==========================================
export async function generateFinalReportForInterview(interviewId, inlineInterview = null) {
  logger.info(`Starting report synthesis for interview: ${interviewId}`);
  let interview = inlineInterview;
  const mongoConnected = mongoose.connection.readyState === 1;

  if (!interview && mongoConnected) {
    const interviewsCollection = mongoose.connection.collection('interviews');
    const query = mongoose.Types.ObjectId.isValid(interviewId)
      ? { _id: new mongoose.Types.ObjectId(interviewId) }
      : { _id: interviewId };
    interview = await interviewsCollection.findOne(query);
  }

  if (!interview) {
    logger.error(`Interview not found for report generation: ${interviewId}`);
    return null;
  }

  // Calculate overall score: rounded mean of valid question scores
  const questions = interview.questions || [];
  const scores = questions.map(q => q.scores?.score ?? 0);
  const total = scores.reduce((acc, curr) => acc + curr, 0);
  const overallScore = scores.length > 0 ? Math.round(total / scores.length) : 0;

  const prompt = `Synthesize a comprehensive final performance evaluation for a ${questions.length}-question mock interview:
Role: "${interview.role}"
Interview Type: "${interview.type}"
Computed Overall Score: ${overallScore}/100
Strong Areas Observed: ${JSON.stringify(interview.strongAreas || [])}
Weak Areas Observed: ${JSON.stringify(interview.weakAreas || [])}

Detailed Questions and Answers:
${questions.map((q, i) => `Q${i + 1} (${q.difficulty}, Topic: ${q.topic || 'General'}, Follow-up: ${Boolean(q.isFollowUp)}): ${q.text}\nAnswer: ${q.answer}\nScore: ${q.scores?.score}/100\nFeedback: ${q.feedback}\n`).join('\n')}

Generate:
1. overallScore (set to ${overallScore})
2. summary (a comprehensive 3-4 sentence paragraph highlighting overall competence, specific strengths, and gaps based on the candidate's actual answers)
3. strengths (3-5 concrete strengths demonstrated during the interview)
4. areasToImprove (3-5 critical development areas or gaps identified)
5. recommendations (3-5 high-leverage preparation steps for upcoming live interviews)

Output format: JSON matching the schema.`;

  const fallbackGenerator = () => ({
    overallScore,
    summary: `[Fallback Report] The candidate completed ${questions.length} interview stages for the ${interview.role} role with an average score of ${overallScore}/100.`,
    strengths: (interview.strongAreas && interview.strongAreas.length >= 2)
      ? interview.strongAreas.slice(0, 4)
      : [
          'Completed all interview stages within time limits',
          'Demonstrated foundational awareness across core topics'
        ],
    areasToImprove: (interview.weakAreas && interview.weakAreas.length >= 2)
      ? interview.weakAreas.slice(0, 4)
      : [
          'Deepen understanding of edge cases and production trade-offs',
          'Expand answers with concrete examples and complexity analysis'
        ],
    recommendations: [
      'Practice articulating architectural trade-offs and edge cases.',
      'Review core CS fundamentals and practice timed coding problems.'
    ]
  });

  const { data: reportData, meta } = await executeStructuredPromptWithMeta({
    prompt,
    schema: llmGenerateReportSchema,
    systemMessage: 'You are a Principal Engineering Director producing a final hiring panel summary. Output ONLY valid JSON.',
    fallbackGenerator,
    temperature: 0.2
  });

  const fullReport = {
    ...reportData,
    overallScore,
    source: meta.source,
    provider: meta.provider,
    model: meta.model,
    fallbackReason: meta.fallbackReason
  };

  // Update interview document in MongoDB if connected
  if (mongoConnected) {
    try {
      const interviewsCollection = mongoose.connection.collection('interviews');
      const query = mongoose.Types.ObjectId.isValid(interviewId)
        ? { _id: new mongoose.Types.ObjectId(interviewId) }
        : { _id: interviewId };
      await interviewsCollection.updateOne(
        query,
        {
          $set: {
            overallScore,
            summary: reportData.summary,
            strengths: reportData.strengths,
            areasToImprove: reportData.areasToImprove,
            recommendations: reportData.recommendations,
            reportStatus: 'ready',
            status: 'completed',
            completedAt: new Date()
          }
        }
      );
    } catch (dbErr) {
      logger.warn(`MongoDB report persistence notice: ${dbErr.message}`);
    }
  }

  logger.info(`Final report generated (${meta.source}) for interview: ${interviewId}`);

  // Invalidate Redis dashboard cache
  if (interview.userId) {
    try {
      await axios.post(`${USER_SERVICE_URL}/internal/invalidate-cache`, {
        userId: interview.userId.toString()
      });
    } catch (e) {
      // non-blocking
    }
  }

  return fullReport;
}

// POST /internal/generate-report: Direct endpoint (supports inlineInterview when MongoDB is offline)
app.post('/internal/generate-report', async (req, res, next) => {
  try {
    const { interviewId, interviewData = null } = req.body;
    const report = await generateFinalReportForInterview(interviewId, interviewData);
    if (!report) {
      return next(new AppError('Interview not found for report generation', 404, ErrorCodes.NOT_FOUND));
    }
    res.json({ success: true, data: report });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// BullMQ Consumer Worker
// ==========================================
try {
  const workerConnection = new IORedis(REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    retryStrategy: () => null
  });
  workerConnection.on('error', (err) => {
    logger.warn(`BullMQ worker Redis connection notice: ${err.message}. Direct HTTP report fallback active.`);
  });

  const reportWorker = new Worker('report-generation', async (job) => {
    logger.info(`BullMQ Worker processing job: ${job.name} (id: ${job.id})`);
    const { interviewId } = job.data;
    if (interviewId) {
      await generateFinalReportForInterview(interviewId);
    }
  }, {
    connection: workerConnection,
    concurrency: 2
  });

  reportWorker.on('error', (err) => {
    logger.warn(`BullMQ worker notice: ${err.message}`);
  });

  reportWorker.on('completed', (job) => {
    logger.info(`BullMQ report job ${job.id} completed successfully`);
  });

  reportWorker.on('failed', (job, err) => {
    logger.error(`BullMQ report job ${job?.id} failed:`, err);
  });
} catch (workerErr) {
  logger.warn(`BullMQ worker initialization note: ${workerErr.message}`);
}

app.use(errorHandler);

app.listen(PORT, () => {
  logger.info(`Feedback Service running on port ${PORT}`);
});
