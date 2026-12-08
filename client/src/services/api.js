import axios from 'axios';
import {
  DEFAULT_USER,
  getFallbackRoadmap,
  getFallbackResumeScore,
  getFallbackInterviewQuestions,
  getFallbackInterviewReport,
  getFallbackDashboardStats,
  getFallbackBullets,
  evaluateAnswerQuality
} from './mockData';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

const api = axios.create({
  baseURL: API_BASE,
  timeout: 45000,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Request interceptor to attach Firebase or demo token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('fresher_ai_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
}, (error) => {
  return Promise.reject(error);
});

// Response interceptor to unwrap data and handle auth errors
api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const customMessage = error?.response?.data?.message || error.message || 'An error occurred';
    const err = new Error(customMessage);
    err.status = error?.response?.status;
    err.code = error?.response?.data?.code || error?.code;
    err.details = error?.response?.data?.details;
    return Promise.reject(err);
  }
);

// Helper to determine if an error is due to an unreachable backend (e.g. on Vercel)
const isRemoteDemo = () => {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host !== 'localhost' && host !== '127.0.0.1' && API_BASE.includes('localhost');
};

const isNetworkFailure = (err) => {
  if (!err) return true;
  // Never swallow real HTTP errors returned by the backend (400/401/403/404/500/502/503)
  if (err.status) return false;
  if (err.code && /err_network/i.test(err.code)) return true;
  if (err.message && /network error|failed to fetch|econnrefused|blocked/i.test(err.message)) return true;
  return false;
};

// Safe wrapper that tries backend first, and falls back ONLY when backend is unreachable
const withFallback = async (apiCall, fallbackGenerator) => {
  if (isRemoteDemo()) {
    try {
      const fallbackData = await fallbackGenerator();
      return {
        success: true,
        data: fallbackData,
        isOfflineDemo: true
      };
    } catch (e) {
      console.warn('Fallback execution warning:', e);
      return { success: true, data: null, isOfflineDemo: true };
    }
  }

  try {
    return await apiCall();
  } catch (err) {
    if (isNetworkFailure(err)) {
      console.warn('Fresher.AI: Backend unreachable, falling back to explicit client offline demo mode.');
      const fallbackData = await fallbackGenerator();
      return {
        success: true,
        data: fallbackData,
        isOfflineDemo: true
      };
    }
    throw err;
  }
};

// Local storage helper for persistent client state
const getStoredUser = () => {
  try {
    const cached = localStorage.getItem('fresher_ai_cached_user') || localStorage.getItem('fresher_ai_user');
    return cached ? JSON.parse(cached) : DEFAULT_USER;
  } catch (e) {
    return DEFAULT_USER;
  }
};

const saveStoredUser = (user) => {
  try {
    localStorage.setItem('fresher_ai_cached_user', JSON.stringify(user));
    localStorage.setItem('fresher_ai_user', JSON.stringify(user));
  } catch (e) {}
};

// ==========================================
// Auth & User API
// ==========================================
export const syncUserWithBackend = (userData) => {
  return withFallback(
    () => api.post('/auth/sync', userData),
    () => {
      const current = getStoredUser();
      const updated = { ...current, ...userData };
      saveStoredUser(updated);
      return updated;
    }
  );
};

export const fetchCurrentUser = () => {
  return withFallback(
    () => api.get('/me'),
    () => getStoredUser()
  );
};

export const addInterviewCoins = (amount) => {
  return withFallback(
    () => api.post('/me/coins/add', { amount }),
    () => {
      const user = getStoredUser();
      const newBalance = (user.coins || 1000) + amount;
      const updated = { ...user, coins: newBalance };
      saveStoredUser(updated);
      return { newBalance, transactionId: 'tx_' + Date.now() };
    }
  );
};

// ==========================================
// Dashboard API
// ==========================================
export const fetchDashboardStats = () => {
  return withFallback(
    () => api.get('/dashboard/stats'),
    () => getFallbackDashboardStats()
  );
};

// ==========================================
// Resume API
// ==========================================
export const uploadResumePdf = (formData) => {
  return withFallback(
    () => api.post('/resume/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    }),
    () => {
      let fileName = 'Uploaded_Resume.pdf';
      try {
        const file = formData.get('resume');
        if (file?.name) fileName = file.name;
      } catch (e) {}

      const user = getStoredUser();
      const updated = {
        ...user,
        resume: {
          fileName,
          text: `Resume of ${user.name || 'Kisara Harini'}. Experienced in Full-Stack development, React, Node.js, Express, and MongoDB.`,
          uploadedAt: new Date().toISOString()
        }
      };
      saveStoredUser(updated);
      return {
        fileName,
        textLength: 1450,
        message: 'Resume uploaded and processed successfully'
      };
    }
  );
};

export const analyzeResumeScore = (payload) => {
  return withFallback(
    () => {
      if (payload instanceof FormData) {
        return api.post('/resume/score', payload, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
      }
      return api.post('/resume/score', payload);
    },
    () => {
      let fileName = 'Harini_Kisara_Resume.pdf';
      try {
        if (payload instanceof FormData) {
          const file = payload.get('resume');
          if (file?.name) fileName = file.name;
        }
      } catch (e) {}

      const user = getStoredUser();
      const analysis = getFallbackResumeScore(fileName, user.name || 'Kisara Harini');
      try {
        localStorage.setItem('fresher_ai_resume_analysis', JSON.stringify(analysis));
      } catch (e) {}
      return analysis;
    }
  );
};

export const fetchUserResume = () => {
  return withFallback(
    () => api.get('/resume/me'),
    () => {
      const user = getStoredUser();
      return user.resume || {
        fileName: 'Harini_Kisara_Resume.pdf',
        text: 'Kisara Harini - Computer Science and Engineering',
        uploadedAt: new Date().toISOString()
      };
    }
  );
};

export const generateAIBullets = (payload) => {
  return withFallback(
    () => api.post('/resume/builder/generate', payload),
    () => ({
      bullets: getFallbackBullets(payload?.role || 'Software Engineer')
    })
  );
};

export const fetchResumeDraft = () => {
  return withFallback(
    () => api.get('/resume/builder/draft'),
    () => {
      try {
        const saved = localStorage.getItem('fresher_ai_resume_draft');
        return saved ? JSON.parse(saved) : null;
      } catch (e) {
        return null;
      }
    }
  );
};

export const saveResumeDraft = (data) => {
  return withFallback(
    () => api.put('/resume/builder/draft', { data }),
    () => {
      try {
        localStorage.setItem('fresher_ai_resume_draft', JSON.stringify(data));
      } catch (e) {}
      return data;
    }
  );
};

// ==========================================
// Interview API
// ==========================================
export const startNewInterview = (payload) => {
  return withFallback(
    () => api.post('/interviews', payload),
    () => {
      // Deduct coins
      const user = getStoredUser();
      const newCoins = Math.max(0, (user.coins || 1000) - 50);
      saveStoredUser({ ...user, coins: newCoins });

      const sessionId = 'interview_' + Date.now();
      const questions = getFallbackInterviewQuestions(payload.role || 'Backend Developer', payload.type || 'technical');

      const session = {
        _id: sessionId,
        userId: user._id || 'demo_user_harini_123',
        role: payload.role || 'Backend Developer',
        type: payload.type || 'technical',
        status: 'in_progress',
        currentQuestionIndex: 0,
        currentQuestion: questions[0],
        totalQuestions: questions.length,
        secondsRemaining: 60,
        questions,
        answers: [],
        createdAt: new Date().toISOString()
      };

      try {
        localStorage.setItem(`interview_${sessionId}`, JSON.stringify(session));
        const list = JSON.parse(localStorage.getItem('fresher_ai_all_interviews') || '[]');
        list.unshift(session);
        localStorage.setItem('fresher_ai_all_interviews', JSON.stringify(list));
      } catch (e) {}

      return session;
    }
  );
};

export const fetchAllInterviews = () => {
  return withFallback(
    () => api.get('/interviews'),
    () => {
      try {
        const list = JSON.parse(localStorage.getItem('fresher_ai_all_interviews') || '[]');
        if (list.length > 0) return list;
      } catch (e) {}

      return [
        {
          _id: 'session_demo_1',
          role: 'Full Stack Engineer',
          type: 'technical',
          score: 88,
          status: 'completed',
          createdAt: new Date(Date.now() - 3600000 * 4).toISOString()
        },
        {
          _id: 'session_demo_2',
          role: 'Frontend Developer',
          type: 'technical',
          score: 91,
          status: 'completed',
          createdAt: new Date(Date.now() - 86400000).toISOString()
        }
      ];
    }
  );
};

export const fetchInterviewSession = (id) => {
  return withFallback(
    () => api.get(`/interviews/${id}`),
    () => {
      try {
        const saved = localStorage.getItem(`interview_${id}`);
        if (saved) return JSON.parse(saved);
      } catch (e) {}

      // Default active session fallback
      const questions = getFallbackInterviewQuestions('Backend Developer', 'technical');
      return {
        _id: id,
        role: 'Backend Developer',
        type: 'technical',
        status: 'in_progress',
        currentQuestionIndex: 0,
        currentQuestion: questions[0],
        totalQuestions: questions.length,
        secondsRemaining: 60,
        questions,
        answers: []
      };
    }
  );
};

export const submitAnswer = (id, payload) => {
  return withFallback(
    () => api.post(`/interviews/${id}/answer`, payload),
    () => {
      let session = null;
      try {
        const saved = localStorage.getItem(`interview_${id}`);
        if (saved) session = JSON.parse(saved);
      } catch (e) {}

      if (!session) {
        const questions = getFallbackInterviewQuestions('Backend Developer', 'technical');
        session = {
          _id: id,
          role: 'Backend Developer',
          type: 'technical',
          status: 'in_progress',
          currentQuestionIndex: 0,
          currentQuestion: questions[0],
          totalQuestions: questions.length,
          questions,
          answers: [],
          scores: []
        };
      }

      if (!session.answers) session.answers = [];
      if (!session.scores) session.scores = [];

      const currentQ = session.questions[session.currentQuestionIndex];
      const evaluation = evaluateAnswerQuality(payload.answer, payload.codeSnippet, currentQ?.text);

      session.answers.push(payload.answer || 'Voice / text response submitted.');
      session.scores.push(evaluation);
      session.currentQuestionIndex += 1;

      if (session.currentQuestionIndex >= session.questions.length) {
        session.status = 'completed';
        session.currentQuestion = null;
        session.reportStatus = 'ready';
        const total = session.scores.reduce((sum, s) => sum + (s.score || 80), 0);
        session.overallScore = Math.round(total / session.scores.length);
      } else {
        session.currentQuestion = {
          ...session.questions[session.currentQuestionIndex],
          difficulty: session.questions[session.currentQuestionIndex].difficulty || 'medium',
          source: 'fallback',
          fallbackReason: 'Backend server unreachable — running client offline demo mode.'
        };
        session.secondsRemaining = 60;
        session.previousFeedback = evaluation.feedback;
      }

      try {
        localStorage.setItem(`interview_${id}`, JSON.stringify(session));
      } catch (e) {}

      return {
        finished: session.status === 'completed',
        status: session.status,
        feedback: evaluation.feedback,
        evaluation: {
          score: evaluation.score,
          feedback: evaluation.feedback,
          suggestedImprovements: evaluation.suggestions || [],
          source: 'fallback'
        },
        currentQuestion: session.currentQuestion,
        nextQuestion: session.currentQuestion,
        previousFeedback: evaluation.feedback,
        overallScore: session.overallScore,
        llmStatus: {
          source: 'fallback',
          fallbackReason: 'Backend server unreachable — running client offline demo mode.'
        }
      };
    }
  );
};

export const fetchInterviewReport = (id) => {
  return withFallback(
    () => api.get(`/interviews/${id}/report`),
    () => {
      let role = 'Full Stack Engineer';
      let type = 'technical';
      let sessionData = null;
      try {
        const saved = localStorage.getItem(`interview_${id}`);
        if (saved) {
          sessionData = JSON.parse(saved);
          role = sessionData.role || role;
          type = sessionData.type || type;
        }
      } catch (e) {}

      return getFallbackInterviewReport(id, role, type, sessionData);
    }
  );
};

// ==========================================
// Roadmap API
// ==========================================
export const generateRoadmap = (payload) => {
  return withFallback(
    () => api.post('/roadmaps', payload),
    () => {
      const roadmap = getFallbackRoadmap(payload.role || 'Frontend Dev', payload.salaryLPA || '10 LPA');
      try {
        const roadmaps = JSON.parse(localStorage.getItem('fresher_ai_roadmaps') || '[]');
        roadmaps.unshift(roadmap);
        localStorage.setItem('fresher_ai_roadmaps', JSON.stringify(roadmaps));
      } catch (e) {}
      return roadmap;
    }
  );
};

export const fetchAllRoadmaps = () => {
  return withFallback(
    () => api.get('/roadmaps'),
    () => {
      try {
        const roadmaps = JSON.parse(localStorage.getItem('fresher_ai_roadmaps') || '[]');
        if (roadmaps.length > 0) return roadmaps;
      } catch (e) {}
      return [getFallbackRoadmap('Frontend Dev', '10 LPA')];
    }
  );
};

export const fetchRoadmapById = (id) => {
  return withFallback(
    () => api.get(`/roadmaps/${id}`),
    () => {
      try {
        const roadmaps = JSON.parse(localStorage.getItem('fresher_ai_roadmaps') || '[]');
        const found = roadmaps.find((r) => r._id === id);
        if (found) return found;
      } catch (e) {}
      return getFallbackRoadmap('Frontend Dev', '10 LPA');
    }
  );
};

export default api;
