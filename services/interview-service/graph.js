import {
  Annotation,
  StateGraph,
  START,
  END,
  MemorySaver,
  ToolNode,
  messagesStateReducer,
  HumanMessage,
  SystemMessage,
  ToolMessage,
  createLLM,
  getLLMConfig,
  invokeWithRetry,
  logger
} from '@fresher-ai/shared';
import { createInterviewTools } from './tools.js';

export const InterviewAgentState = Annotation.Root({
  sessionId: Annotation({ reducer: (_, y) => y, default: () => '' }),
  candidateId: Annotation({ reducer: (_, y) => y, default: () => '' }),
  role: Annotation({ reducer: (_, y) => y, default: () => 'Software Engineer' }),
  interviewType: Annotation({ reducer: (_, y) => y, default: () => 'technical' }),
  useResume: Annotation({ reducer: (_, y) => y, default: () => false }),
  resumeText: Annotation({ reducer: (_, y) => y, default: () => '' }),
  resumeAnalysis: Annotation({ reducer: (_, y) => y, default: () => null }),

  questionNumber: Annotation({ reducer: (_, y) => y, default: () => 1 }),
  totalQuestions: Annotation({ reducer: (_, y) => y, default: () => 6 }),

  latestQuestionText: Annotation({ reducer: (_, y) => y, default: () => '' }),
  latestAnswer: Annotation({ reducer: (_, y) => y, default: () => null }),
  latestCode: Annotation({ reducer: (_, y) => y, default: () => '' }),
  latestTimedOut: Annotation({ reducer: (_, y) => y, default: () => false }),

  questionsAsked: Annotation({ reducer: (_, y) => y, default: () => [] }),
  answersReceived: Annotation({ reducer: (_, y) => y, default: () => [] }),
  evaluationScores: Annotation({ reducer: (_, y) => y, default: () => [] }),
  latestEvaluation: Annotation({ reducer: (_, y) => y, default: () => null }),

  currentTopic: Annotation({ reducer: (_, y) => y, default: () => 'Introduction & Core Concepts' }),
  coveredTopics: Annotation({ reducer: (_, y) => y, default: () => [] }),
  difficulty: Annotation({ reducer: (_, y) => y, default: () => 'easy' }),
  strongAreas: Annotation({ reducer: (_, y) => y, default: () => [] }),
  weakAreas: Annotation({ reducer: (_, y) => y, default: () => [] }),

  nextAction: Annotation({ reducer: (_, y) => y, default: () => 'generate_question' }),
  agentDecisionReason: Annotation({ reducer: (_, y) => y, default: () => '' }),
  generatedQuestion: Annotation({ reducer: (_, y) => y, default: () => null }),
  finalReport: Annotation({ reducer: (_, y) => y, default: () => null }),
  llmFailureReason: Annotation({ reducer: (_, y) => y, default: () => null }),

  toolHistory: Annotation({
    reducer: (prev = [], next = []) => [...prev, ...(Array.isArray(next) ? next : [next])],
    default: () => []
  }),
  messages: Annotation({
    reducer: messagesStateReducer,
    default: () => []
  })
});

function pickNextUnexploredTopic({ interviewType, resumeAnalysis, coveredTopics = [], questionNumber = 1, TOPIC_CATALOG }) {
  const resumeTopics = (resumeAnalysis?.suggestedTopics || []).filter(Boolean);
  const catalog = TOPIC_CATALOG[interviewType] || TOPIC_CATALOG.technical;
  const combined = [...resumeTopics, ...catalog];
  const coveredSet = new Set(coveredTopics.map((t) => String(t).toLowerCase()));

  for (const topic of combined) {
    if (!coveredSet.has(String(topic).toLowerCase())) {
      return topic;
    }
  }
  return catalog[(questionNumber - 1) % catalog.length];
}

/**
 * Builds and compiles the LangGraph Interview Agent StateGraph with persistent checkpointing & real ToolNode.
 */
export function createInterviewAgentGraph(dependencies) {
  const { tools, toolMap, TOPIC_CATALOG } = createInterviewTools(dependencies);
  const checkpointer = new MemorySaver();

  // Node 1: Load session history + analyze resume if needed
  const loadContextNode = async (state) => {
    const toolLogs = [];
    let nextState = { ...state };

    if (state.sessionId && state.latestAnswer !== null) {
      const historyRaw = await toolMap.retrieve_interview_history.invoke({
        sessionId: state.sessionId,
        candidateId: state.candidateId
      });
      const history = JSON.parse(historyRaw);
      toolLogs.push({
        toolName: 'retrieve_interview_history',
        summary: history.authorized ? `Loaded ${history.questionsAsked?.length || 0} turns` : history.error,
        timestamp: new Date().toISOString()
      });

      if (!history.authorized) {
        throw new Error(history.error || 'Unauthorized access to interview session history');
      }

      nextState.resumeAnalysis = history.resumeAnalysis || state.resumeAnalysis;
      nextState.questionsAsked = history.questionsAsked || [];
      nextState.answersReceived = history.answersReceived || [];
      nextState.evaluationScores = history.evaluationScores || [];
      nextState.currentTopic = history.currentTopic || state.currentTopic;
      nextState.coveredTopics = history.coveredTopics || [];
      nextState.difficulty = history.difficulty || state.difficulty;
      nextState.strongAreas = history.strongAreas || [];
      nextState.weakAreas = history.weakAreas || [];
    }

    // Analyze resume via tool if enabled and not yet analyzed
    if (nextState.useResume && nextState.resumeText && !nextState.resumeAnalysis) {
      const analysisRaw = await toolMap.analyze_resume.invoke({
        resumeText: nextState.resumeText,
        role: nextState.role
      });
      const analysis = JSON.parse(analysisRaw);
      nextState.resumeAnalysis = analysis;
      toolLogs.push({
        toolName: 'analyze_resume',
        summary: `Extracted ${analysis.skills?.length || 0} skills (${analysis.source})`,
        timestamp: new Date().toISOString()
      });
    }

    return {
      resumeAnalysis: nextState.resumeAnalysis,
      questionsAsked: nextState.questionsAsked,
      answersReceived: nextState.answersReceived,
      evaluationScores: nextState.evaluationScores,
      currentTopic: nextState.currentTopic,
      coveredTopics: nextState.coveredTopics,
      difficulty: nextState.difficulty,
      strongAreas: nextState.strongAreas,
      weakAreas: nextState.weakAreas,
      generatedQuestion: null,
      finalReport: null,
      llmFailureReason: null,
      toolHistory: toolLogs
    };
  };

  // Node 2: Evaluate latest candidate answer & adjust difficulty dynamically
  const evaluateTurnNode = async (state) => {
    const toolLogs = [];

    const evalRaw = await toolMap.evaluate_candidate_answer.invoke({
      question: state.latestQuestionText,
      answer: state.latestAnswer,
      code: state.latestCode || '',
      role: state.role,
      type: state.interviewType,
      timedOut: Boolean(state.latestTimedOut)
    });
    const evaluation = JSON.parse(evalRaw);
    toolLogs.push({
      toolName: 'evaluate_candidate_answer',
      summary: `Score ${evaluation.score}/100 (${evaluation.source})`,
      timestamp: new Date().toISOString()
    });

    const updatedScores = [...(state.evaluationScores || []), evaluation];
    const recentScoreNums = updatedScores.map((s) => s.score ?? 0);

    // Update strong/weak areas
    const strongAreas = Array.from(new Set([
      ...(state.strongAreas || []),
      ...(evaluation.score >= 78 ? [state.currentTopic] : []),
      ...(evaluation.detectedStrengths || [])
    ])).slice(0, 8);

    const weakAreas = Array.from(new Set([
      ...(state.weakAreas || []),
      ...(evaluation.score < 62 ? [state.currentTopic] : []),
      ...(evaluation.detectedGaps || [])
    ])).slice(0, 8);

    // Adjust difficulty dynamically via tool
    const diffRaw = await toolMap.adjust_question_difficulty.invoke({
      currentDifficulty: state.difficulty || 'easy',
      recentScores: recentScoreNums,
      questionNumber: state.questionNumber,
      timedOut: Boolean(state.latestTimedOut)
    });
    const diffResult = JSON.parse(diffRaw);
    toolLogs.push({
      toolName: 'adjust_question_difficulty',
      summary: `${diffResult.previousDifficulty} -> ${diffResult.newDifficulty}`,
      timestamp: new Date().toISOString()
    });

    const isComplete = state.questionNumber >= state.totalQuestions;

    return {
      latestEvaluation: evaluation,
      evaluationScores: updatedScores,
      strongAreas,
      weakAreas,
      difficulty: diffResult.newDifficulty,
      nextAction: isComplete ? 'complete' : 'decide_next_question',
      agentDecisionReason: diffResult.reason,
      toolHistory: toolLogs
    };
  };

  // Node 3: LangGraph LLM Agent Orchestrator with bindTools -> ToolNode
  const agentOrchestratorNode = async (state) => {
    const config = getLLMConfig();
    const llm = createLLM({ temperature: 0.45, strict: false });

    if (!llm) {
      return {
        nextAction: 'fallback_generate',
        llmFailureReason: config.reason
      };
    }

    const nextQNum = state.latestAnswer !== null ? state.questionNumber + 1 : state.questionNumber;
    const askedTexts = (state.questionsAsked || []).map((q) => (typeof q === 'string' ? q : q.text));
    const consecutiveFollowUps = (() => {
      let count = 0;
      const list = state.questionsAsked || [];
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i]?.isFollowUp) count++;
        else break;
      }
      return count;
    })();

    const targetTopic = pickNextUnexploredTopic({
      interviewType: state.interviewType,
      resumeAnalysis: state.resumeAnalysis,
      coveredTopics: state.coveredTopics,
      questionNumber: nextQNum,
      TOPIC_CATALOG
    });

    const historyText = (state.answersReceived || [])
      .map((a) => `Q${a.index}: ${a.question}\nCandidate Answer: ${a.answer}\nScore: ${a.score}/100\nFeedback: ${a.feedback}`)
      .join('\n\n');

    const agentTools = [toolMap.generate_follow_up, toolMap.generate_interview_question];
    const llmWithTools = llm.bindTools(agentTools);

    const systemMsg = new SystemMessage(
      `You are the Fresher.AI Autonomous Interview Agent orchestrating Question ${nextQNum} of ${state.totalQuestions} for a "${state.role}" (${state.interviewType}) interview.
You have two tools:
1. "generate_follow_up": Call this when the candidate just answered a question and a multi-turn follow-up probing their exact answer (e.g. why they chose JWT vs sessions, trade-offs, edge cases, complexity, or clarifying a weak point) will create a realistic adaptive conversation. Do NOT call this if there have already been 2 consecutive follow-ups (${consecutiveFollowUps} so far) or if no answer has been submitted yet.
2. "generate_interview_question": Call this to introduce a fresh, non-duplicate question on a new topic (suggested next topic: "${targetTopic}").

You MUST invoke exactly ONE tool call (` + '`generate_follow_up`' + ` or ` + '`generate_interview_question`' + `) now.`
    );

    const humanMsg = new HumanMessage(
      JSON.stringify({
        role: state.role,
        interviewType: state.interviewType,
        nextQuestionNumber: nextQNum,
        totalQuestions: state.totalQuestions,
        adjustedDifficulty: state.difficulty,
        useResume: state.useResume,
        resumeAnalysis: state.resumeAnalysis,
        coveredTopics: state.coveredTopics,
        strongAreas: state.strongAreas,
        weakAreas: state.weakAreas,
        suggestedNextTopic: targetTopic,
        previousQuestion: state.latestQuestionText || null,
        latestCandidateAnswer: state.latestAnswer || null,
        latestCandidateCode: state.latestCode || '',
        latestEvaluation: state.latestEvaluation ? {
          score: state.latestEvaluation.score,
          followUpCandidate: state.latestEvaluation.followUpCandidate,
          followUpAngle: state.latestEvaluation.followUpAngle,
          detectedGaps: state.latestEvaluation.detectedGaps
        } : null,
        conversationHistory: historyText || 'No answers yet (opening question).',
        askedQuestions
      })
    );

    try {
      const aiMsg = await invokeWithRetry(
        () => llmWithTools.invoke([systemMsg, humanMsg]),
        { maxRetries: 2, baseDelayMs: 500 }
      );

      if (!aiMsg?.tool_calls || aiMsg.tool_calls.length === 0) {
        logger.warn('[LangGraph Agent] LLM returned no tool_calls; routing to fallback orchestrator.');
        return {
          messages: [humanMsg, aiMsg],
          nextAction: 'fallback_generate',
          llmFailureReason: 'LLM did not emit a structured tool call.'
        };
      }

      const chosenTool = aiMsg.tool_calls[0].name;
      return {
        messages: [humanMsg, aiMsg],
        nextAction: 'execute_tool',
        toolHistory: [{
          toolName: `agent_selected:${chosenTool}`,
          summary: `Agent routed turn Q${nextQNum} to ${chosenTool}`,
          timestamp: new Date().toISOString()
        }]
      };
    } catch (err) {
      logger.error(`[LangGraph Agent] LLM tool-calling error: ${err.message}`);
      return {
        nextAction: 'fallback_generate',
        llmFailureReason: err.message
      };
    }
  };

  // Node 4: Extract generated question from ToolNode's ToolMessage
  const extractToolResultNode = async (state) => {
    const messages = state.messages || [];
    const lastToolMsg = messages[messages.length - 1];
    const isTool = lastToolMsg && (lastToolMsg instanceof ToolMessage || lastToolMsg?._getType?.() === 'tool');

    if (!isTool) {
      return {
        nextAction: 'fallback_generate',
        llmFailureReason: 'ToolNode produced no ToolMessage output for current turn.'
      };
    }

    try {
      const parsed = JSON.parse(typeof lastToolMsg.content === 'string' ? lastToolMsg.content : JSON.stringify(lastToolMsg.content));
      const nextCovered = Array.from(new Set([...(state.coveredTopics || []), parsed.topic || state.currentTopic]));

      return {
        generatedQuestion: {
          text: parsed.question,
          topic: parsed.topic || state.currentTopic,
          difficulty: parsed.difficulty || state.difficulty,
          isFollowUp: Boolean(parsed.isFollowUp),
          followUpReason: parsed.followUpReason || '',
          requiresCode: Boolean(parsed.requiresCode),
          expectedConcepts: parsed.expectedConcepts || [],
          source: parsed.source || 'llm',
          provider: parsed.provider || null,
          model: parsed.model || null,
          fallbackReason: parsed.fallbackReason || null
        },
        currentTopic: parsed.topic || state.currentTopic,
        coveredTopics: nextCovered,
        toolHistory: [{
          toolName: lastToolMsg.name || 'question_tool',
          summary: `Generated (${parsed.source}, followUp=${Boolean(parsed.isFollowUp)}, topic=${parsed.topic})`,
          timestamp: new Date().toISOString()
        }]
      };
    } catch (err) {
      return {
        nextAction: 'fallback_generate',
        llmFailureReason: `Failed to parse tool output: ${err.message}`
      };
    }
  };

  // Node 5: Explicit Fallback Orchestrator (only runs when LLM is unconfigured or errored)
  const fallbackOrchestratorNode = async (state) => {
    const nextQNum = state.latestAnswer !== null ? state.questionNumber + 1 : state.questionNumber;
    const askedTexts = (state.questionsAsked || []).map((q) => (typeof q === 'string' ? q : q.text));
    const targetTopic = pickNextUnexploredTopic({
      interviewType: state.interviewType,
      resumeAnalysis: state.resumeAnalysis,
      coveredTopics: state.coveredTopics,
      questionNumber: nextQNum,
      TOPIC_CATALOG
    });

    const consecutiveFollowUps = (() => {
      let count = 0;
      const list = state.questionsAsked || [];
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i]?.isFollowUp) count++;
        else break;
      }
      return count;
    })();

    const shouldFollowUp =
      state.latestAnswer !== null &&
      !state.latestTimedOut &&
      consecutiveFollowUps < 1 &&
      Boolean(state.latestEvaluation?.followUpCandidate);

    let toolName = 'generate_interview_question';
    let rawResult;

    if (shouldFollowUp) {
      toolName = 'generate_follow_up';
      rawResult = await toolMap.generate_follow_up.invoke({
        role: state.role,
        type: state.interviewType,
        previousQuestion: state.latestQuestionText,
        candidateAnswer: state.latestAnswer,
        candidateCode: state.latestCode || '',
        previousScore: state.latestEvaluation?.score ?? 70,
        topic: state.currentTopic || targetTopic,
        difficulty: state.difficulty || 'medium',
        resumeSummary: state.resumeText ? state.resumeText.slice(0, 500) : '',
        askedQuestions: askedTexts
      });
    } else {
      const historySummary = (state.answersReceived || [])
        .map((a) => `Q${a.index} (${a.score}/100): ${a.question} -> ${a.answer.slice(0, 120)}`)
        .join('\n');

      rawResult = await toolMap.generate_interview_question.invoke({
        role: state.role,
        type: state.interviewType,
        difficulty: state.difficulty || 'easy',
        targetTopic,
        resumeAnalysis: state.resumeAnalysis,
        interviewHistorySummary: historySummary,
        askedQuestions: askedTexts,
        questionNumber: nextQNum,
        totalQuestions: state.totalQuestions
      });
    }

    const parsed = JSON.parse(rawResult);
    const nextCovered = Array.from(new Set([...(state.coveredTopics || []), parsed.topic || targetTopic]));
    const explicitReason = state.llmFailureReason || parsed.fallbackReason;

    return {
      generatedQuestion: {
        text: parsed.question,
        topic: parsed.topic || targetTopic,
        difficulty: parsed.difficulty || state.difficulty,
        isFollowUp: Boolean(parsed.isFollowUp),
        followUpReason: parsed.followUpReason || '',
        requiresCode: Boolean(parsed.requiresCode),
        expectedConcepts: parsed.expectedConcepts || [],
        source: parsed.source || 'fallback',
        provider: parsed.provider || null,
        model: parsed.model || null,
        fallbackReason: parsed.source === 'llm' ? null : explicitReason
      },
      currentTopic: parsed.topic || targetTopic,
      coveredTopics: nextCovered,
      toolHistory: [{
        toolName,
        summary: `Explicit fallback (${parsed.source}, reason=${explicitReason || 'none'})`,
        timestamp: new Date().toISOString()
      }]
    };
  };

  // Node 6: Complete Interview & Generate Final Report via tool
  const completeInterviewNode = async (state) => {
    const reportRaw = await toolMap.generate_final_interview_report.invoke({
      sessionId: state.sessionId,
      candidateId: state.candidateId
    });
    const report = JSON.parse(reportRaw);

    return {
      finalReport: report,
      toolHistory: [{
        toolName: 'generate_final_interview_report',
        summary: `Report ready (${report.source || 'llm'}, overall=${report.overallScore}/100)`,
        timestamp: new Date().toISOString()
      }]
    };
  };

  // Build LangGraph StateGraph
  const toolNode = new ToolNode(tools);

  const graph = new StateGraph(InterviewAgentState)
    .addNode('load_context', loadContextNode)
    .addNode('evaluate_turn', evaluateTurnNode)
    .addNode('agent_orchestrator', agentOrchestratorNode)
    .addNode('tools', toolNode)
    .addNode('extract_tool_result', extractToolResultNode)
    .addNode('fallback_orchestrator', fallbackOrchestratorNode)
    .addNode('complete_interview', completeInterviewNode)

    .addEdge(START, 'load_context')
    .addConditionalEdges('load_context', (state) => {
      return state.latestAnswer !== null && state.latestAnswer !== undefined
        ? 'evaluate_turn'
        : 'agent_orchestrator';
    })
    .addConditionalEdges('evaluate_turn', (state) => {
      return state.nextAction === 'complete' ? 'complete_interview' : 'agent_orchestrator';
    })
    .addConditionalEdges('agent_orchestrator', (state) => {
      if (state.nextAction === 'execute_tool') return 'tools';
      return 'fallback_orchestrator';
    })
    .addEdge('tools', 'extract_tool_result')
    .addConditionalEdges('extract_tool_result', (state) => {
      return state.generatedQuestion ? END : 'fallback_orchestrator';
    })
    .addEdge('fallback_orchestrator', END)
    .addEdge('complete_interview', END);

  return graph.compile({ checkpointer });
}
