import mongoose from 'mongoose';

const questionSchema = new mongoose.Schema({
  index: { type: Number, required: true },
  text: { type: String, required: true },
  topic: { type: String, default: 'General' },
  difficulty: { type: String, enum: ['easy', 'medium', 'hard'], required: true },
  isFollowUp: { type: Boolean, default: false },
  followUpReason: { type: String, default: '' },
  requiresCode: { type: Boolean, default: false },
  source: { type: String, enum: ['llm', 'fallback', 'seed'], default: 'llm' },
  provider: { type: String, default: '' },
  model: { type: String, default: '' },
  fallbackReason: { type: String, default: '' },
  askedAt: { type: Date, default: Date.now },
  answer: { type: String, default: '' },
  code: { type: String, default: '' },
  timedOut: { type: Boolean, default: false },
  scores: {
    score: { type: Number, default: 0 },
    clarity: { type: Number, default: 0 },
    relevance: { type: Number, default: 0 },
    communication: { type: Number, default: 0 },
    correctness: { type: Number, default: 0 },
    detail: { type: Number, default: 0 },
    efficiency: { type: Number, default: 0 },
    creativity: { type: Number, default: 0 },
    problemSolving: { type: Number, default: 0 }
  },
  feedback: { type: String, default: '' },
  suggestedImprovements: [{ type: String }],
  evaluationSource: { type: String, default: '' }
}, { _id: false });

const toolLogSchema = new mongoose.Schema({
  toolName: { type: String, required: true },
  summary: { type: String, default: '' },
  timestamp: { type: Date, default: Date.now }
}, { _id: false });

const interviewSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  candidateId: {
    type: String,
    required: true,
    index: true
  },
  role: {
    type: String,
    required: true,
    trim: true
  },
  type: {
    type: String,
    enum: ['technical', 'hr'],
    required: true
  },
  useResume: {
    type: Boolean,
    default: false
  },
  resumeContext: {
    type: String,
    default: ''
  },
  resumeAnalysis: {
    type: mongoose.Schema.Types.Mixed,
    default: null
  },
  status: {
    type: String,
    enum: ['in_progress', 'completed'],
    default: 'in_progress',
    index: true
  },
  totalQuestions: {
    type: Number,
    default: 6
  },
  currentIndex: {
    type: Number,
    default: 1
  },
  currentTopic: {
    type: String,
    default: 'Introduction & Core Concepts'
  },
  coveredTopics: [{ type: String }],
  difficulty: {
    type: String,
    enum: ['easy', 'medium', 'hard'],
    default: 'easy'
  },
  strongAreas: [{ type: String }],
  weakAreas: [{ type: String }],
  toolHistory: [toolLogSchema],
  questions: [questionSchema],
  overallScore: {
    type: Number,
    default: 0
  },
  summary: {
    type: String,
    default: ''
  },
  strengths: [{ type: String }],
  areasToImprove: [{ type: String }],
  recommendations: [{ type: String }],
  reportStatus: {
    type: String,
    enum: ['pending', 'ready', 'failed'],
    default: 'pending'
  },
  reportSource: {
    type: String,
    default: ''
  },
  startedAt: {
    type: Date,
    default: Date.now
  },
  completedAt: {
    type: Date,
    default: null
  }
}, { timestamps: true });

// Compound indexes
interviewSchema.index({ userId: 1, createdAt: -1 });
interviewSchema.index({ candidateId: 1, createdAt: -1 });
interviewSchema.index({ userId: 1, status: 1, type: 1 });

export const Interview = mongoose.model('Interview', interviewSchema);
