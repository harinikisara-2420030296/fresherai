import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { ChatOpenAI } from '@langchain/openai';
import { logger } from './logger.js';
import { AppError, ErrorCodes } from './errorCodes.js';

// Ensure root monorepo .env is always loaded even when services start from subdirectories
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_ENV_PATH = path.resolve(__dirname, '../../.env');
dotenv.config({ path: ROOT_ENV_PATH });
dotenv.config();

const PLACEHOLDER_KEYS = new Set([
  '',
  'your_gemini_api_key_here',
  'your_openai_api_key_here',
  'demo',
  'test',
  'none',
  'null',
  'undefined'
]);

function isValidApiKey(key) {
  if (!key || typeof key !== 'string') return false;
  const trimmed = key.trim();
  if (trimmed.length < 12) return false;
  if (PLACEHOLDER_KEYS.has(trimmed.toLowerCase())) return false;
  if (/^your_.*_here$/i.test(trimmed)) return false;
  return true;
}

/**
 * Inspects current LLM configuration and validates provider & API key.
 */
export function getLLMConfig() {
  const rawProvider = (process.env.LLM_PROVIDER || 'gemini').trim().toLowerCase();
  const provider = rawProvider === 'openai' ? 'openai' : 'gemini';

  if (rawProvider !== 'gemini' && rawProvider !== 'openai') {
    return {
      provider: rawProvider,
      model: '',
      isConfigured: false,
      reason: `Unsupported LLM_PROVIDER "${rawProvider}". Supported providers are "gemini" and "openai".`
    };
  }

  if (provider === 'openai') {
    const apiKey = process.env.OPENAI_API_KEY;
    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
    if (!isValidApiKey(apiKey)) {
      return {
        provider: 'openai',
        model,
        isConfigured: false,
        reason: 'OPENAI_API_KEY is missing or contains a placeholder value in .env.'
      };
    }
    return { provider: 'openai', model, isConfigured: true, reason: null };
  }

  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  const model = process.env.GEMINI_MODEL || 'gemini-1.5-flash';
  if (!isValidApiKey(apiKey)) {
    return {
      provider: 'gemini',
      model,
      isConfigured: false,
      reason: 'GEMINI_API_KEY is missing or contains a placeholder value in .env.'
    };
  }

  return { provider: 'gemini', model, isConfigured: true, reason: null };
}

/**
 * Creates an LLM instance based on environment configuration.
 * Supports: 'gemini' (default) or 'openai'.
 * Pass { strict: true } to throw an explicit AppError when unconfigured.
 */
export function createLLM(options = {}) {
  const { strict = false, temperature = 0.4, maxOutputTokens = 2048, ...rest } = options;
  const config = getLLMConfig();

  if (!config.isConfigured) {
    logger.warn(`[LLM Config] ${config.reason}`);
    if (strict) {
      throw new AppError(config.reason, 503, ErrorCodes.LLM_ERROR, {
        provider: config.provider,
        model: config.model
      });
    }
    return null;
  }

  if (config.provider === 'openai') {
    logger.info(`Initializing ChatOpenAI model (${config.model})`);
    return new ChatOpenAI({
      apiKey: process.env.OPENAI_API_KEY.trim(),
      openAIApiKey: process.env.OPENAI_API_KEY.trim(),
      model: config.model,
      modelName: config.model,
      temperature,
      maxTokens: maxOutputTokens,
      maxRetries: 1,
      ...rest
    });
  }

  const geminiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY).trim();
  logger.info(`Initializing ChatGoogleGenerativeAI model (${config.model})`);
  return new ChatGoogleGenerativeAI({
    apiKey: geminiKey,
    model: config.model,
    modelName: config.model,
    temperature,
    maxOutputTokens,
    maxRetries: 1,
    ...rest
  });
}

function isTransientLLMError(err) {
  const msg = String(err?.message || '').toLowerCase();
  const status = err?.status || err?.response?.status || err?.code;

  // Permanent auth/config errors should fail immediately without pointless retries
  if (
    status === 401 ||
    status === 403 ||
    /api_key_invalid|invalid_api_key|incorrect api key|permission_denied|unauthenticated/i.test(msg)
  ) {
    return false;
  }

  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    /rate limit|quota|429|503|502|500|overloaded|timeout|timed out|econnreset|etimedout|fetch failed|network/i.test(msg)
  );
}

/**
 * Invokes an async LLM operation with exponential backoff retry on transient failures.
 */
export async function invokeWithRetry(fn, { maxRetries = 3, baseDelayMs = 500 } = {}) {
  let lastError = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastError = err;
      const transient = isTransientLLMError(err);
      logger.warn(`[LLM Invocation] Attempt ${attempt}/${maxRetries} failed (${transient ? 'transient' : 'permanent'}): ${err.message}`);

      if (!transient || attempt === maxRetries) {
        break;
      }

      const delay = baseDelayMs * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

function extractJsonText(rawContent) {
  let text = '';
  if (typeof rawContent === 'string') {
    text = rawContent;
  } else if (Array.isArray(rawContent)) {
    text = rawContent.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('\n');
  } else if (rawContent && typeof rawContent === 'object') {
    return JSON.stringify(rawContent);
  }

  text = text.replace(/```json/gi, '').replace(/```/g, '').trim();

  // Extract outermost JSON object if wrapped in conversational text
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    text = text.slice(firstBrace, lastBrace + 1);
  }
  return text;
}

/**
 * Executes an LLM prompt expecting structured JSON matching a Zod schema.
 * Returns both validated data and explicit provenance metadata ({ data, meta }).
 * Never silently hides LLM errors: records exact failure reason when fallback is used.
 */
export async function executeStructuredPromptWithMeta({
  prompt,
  schema,
  systemMessage = 'You are an expert AI interview and career mentor. Output ONLY valid JSON matching the schema.',
  fallbackGenerator,
  temperature = 0.3,
  allowFallback = true,
  maxRetries = 3
}) {
  const config = getLLMConfig();
  const llm = createLLM({ temperature, strict: false });
  let failureReason = config.reason;

  if (llm) {
    let lastError = null;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const fullPrompt = `${systemMessage}\n\nStrict Requirement: Return ONLY raw JSON without markdown code fences, explanations, or extra text.\n\n${prompt}`;
        const response = await invokeWithRetry(() => llm.invoke(fullPrompt), { maxRetries: 2, baseDelayMs: 400 });
        const rawJson = extractJsonText(response?.content ?? response);
        const parsedJson = JSON.parse(rawJson);
        const validated = schema.parse(parsedJson);

        return {
          data: validated,
          meta: {
            source: 'llm',
            provider: config.provider,
            model: config.model,
            attempts: attempt,
            fallbackReason: null
          }
        };
      } catch (err) {
        lastError = err;
        logger.warn(`[LLM Structured Output] Attempt ${attempt}/${maxRetries} failed (${config.provider}/${config.model}): ${err.message}`);
        if (!isTransientLLMError(err) && !(err instanceof SyntaxError) && err?.name !== 'ZodError') {
          break;
        }
      }
    }
    failureReason = lastError?.message || 'LLM failed structured output validation.';
    logger.error(`[LLM FAILURE] ${config.provider}/${config.model} failed: ${failureReason}`);
  }

  if (!allowFallback || typeof fallbackGenerator !== 'function') {
    throw new AppError(
      `LLM invocation failed (${config.provider}): ${failureReason || 'No fallback available'}`,
      502,
      ErrorCodes.LLM_ERROR,
      { provider: config.provider, model: config.model, reason: failureReason }
    );
  }

  logger.warn(`[LLM FALLBACK ACTIVE] Using explicit deterministic fallback (${failureReason})`);
  const fallbackResult = fallbackGenerator(failureReason);
  const validatedFallback = schema.parse(fallbackResult);

  return {
    data: validatedFallback,
    meta: {
      source: 'fallback',
      provider: config.provider,
      model: config.model,
      attempts: 0,
      fallbackReason: failureReason
    }
  };
}

/**
 * Backward-compatible wrapper returning validated schema object directly,
 * with non-enumerable __llmMeta attached for callers that inspect provenance.
 */
export async function executeStructuredPrompt(params) {
  const { data, meta } = await executeStructuredPromptWithMeta(params);
  if (data && typeof data === 'object') {
    Object.defineProperty(data, '__llmMeta', {
      value: meta,
      enumerable: false,
      configurable: true
    });
  }
  return data;
}
