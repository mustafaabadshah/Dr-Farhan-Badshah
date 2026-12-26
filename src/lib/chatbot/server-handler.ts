import { z } from "zod";
import {
  analyzeChatContext,
  buildSystemPrompt,
  generateGroundedReply,
  redactSensitiveOutput,
  type ChatMessage,
} from "./knowledge";

export const ChatRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(1200),
      }),
    )
    .min(1)
    .max(16),
});

interface RateEntry {
  count: number;
  resetAt: number;
}

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 20;
const rateBuckets = new Map<string, RateEntry>();

function checkRateLimit(clientKey: string): {
  allowed: boolean;
  retryAfterSec: number;
} {
  const now = Date.now();
  // Lightweight pruning so the map never grows unbounded
  if (rateBuckets.size > 500) {
    for (const [k, v] of rateBuckets) {
      if (v.resetAt <= now) rateBuckets.delete(k);
    }
  }

  const existing = rateBuckets.get(clientKey);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(clientKey, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (existing.count >= RATE_MAX_REQUESTS) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

interface LLMTarget {
  baseUrl: string;
  apiKey?: string;
  model: string;
  timeoutMs: number;
  provider: "groq" | "openai" | "omniroute" | "custom";
}

function getServerEnv(
  envOverride?: Record<string, string | undefined>,
): Record<string, string | undefined> {
  const proc = (
    globalThis as { process?: { env?: Record<string, string | undefined> } }
  ).process;
  return { ...(proc?.env ?? {}), ...(envOverride ?? {}) };
}

function resolveLLMTarget(
  isDev: boolean,
  envOverride?: Record<string, string | undefined>,
): LLMTarget | null {
  const env = getServerEnv(envOverride);
  const explicitBaseUrl = env.LLM_BASE_URL?.trim();
  const groqKey = env.GROQ_API_KEY?.trim();
  const omniRouteKey = env.OMNIROUTE_API_KEY?.trim();
  const llmApiKey = env.LLM_API_KEY?.trim();
  const openAiKey = env.OPENAI_API_KEY?.trim();
  const configuredModel = env.LLM_MODEL?.trim();
  const groqModel = env.GROQ_MODEL?.trim();

  if (explicitBaseUrl) {
    const clean = explicitBaseUrl.replace(/\/+$/, "");
    const isLocal = /localhost|127\.0\.0\.1/.test(clean);
    const isGroq = /api\.groq\.com/i.test(clean);
    return {
      baseUrl: clean,
      apiKey: llmApiKey || groqKey || omniRouteKey || openAiKey,
      model:
        configuredModel ||
        (isGroq
          ? groqModel || "openai/gpt-oss-20b"
          : isLocal
            ? "auto"
            : "gpt-4o-mini"),
      timeoutMs: isLocal ? 4500 : 12000,
      provider: isGroq ? "groq" : isLocal ? "omniroute" : "custom",
    };
  }

  if (groqKey) {
    return {
      baseUrl: "https://api.groq.com/openai/v1",
      apiKey: groqKey,
      model: configuredModel || groqModel || "openai/gpt-oss-20b",
      timeoutMs: 12000,
      provider: "groq",
    };
  }

  if (openAiKey) {
    return {
      baseUrl: "https://api.openai.com/v1",
      apiKey: openAiKey,
      model: configuredModel || "gpt-4o-mini",
      timeoutMs: 12000,
      provider: "openai",
    };
  }

  if (omniRouteKey && isDev) {
    return {
      baseUrl: "http://localhost:20128/v1",
      apiKey: omniRouteKey,
      model: configuredModel || "auto",
      timeoutMs: 3000,
      provider: "omniroute",
    };
  }

  if (isDev) {
    // Opportunistically use local OmniRoute gateway when running on localhost
    return {
      baseUrl: "http://localhost:20128/v1",
      apiKey: omniRouteKey || llmApiKey,
      model: configuredModel || "auto",
      timeoutMs: 2200,
      provider: "omniroute",
    };
  }

  return null;
}

function sendSseEvent(
  write: (chunk: string) => void,
  event: string,
  payload: unknown,
): void {
  write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

export interface NodeLikeRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  socket?: { remoteAddress?: string };
}

export interface NodeLikeResponse {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  write: (chunk: string) => void;
  end: (chunk?: string) => void;
}

function getClientIp(req: NodeLikeRequest): string {
  const fwd = req.headers["x-forwarded-for"];
  const raw = Array.isArray(fwd) ? fwd[0] : fwd;
  if (raw) return raw.split(",")[0].trim();
  return req.socket?.remoteAddress ?? "unknown";
}

function parseJsonBody(rawBody: unknown): unknown {
  if (rawBody && typeof rawBody === "object") return rawBody;
  if (typeof rawBody === "string" && rawBody.trim().length > 0) {
    return JSON.parse(rawBody);
  }
  return null;
}

function streamChunksFromText(
  write: (chunk: string) => void,
  text: string,
): void {
  const safe = redactSensitiveOutput(text);
  const words = safe.split(/(\s+)/);
  let buffer = "";
  for (const part of words) {
    buffer += part;
    if (buffer.length >= 24) {
      sendSseEvent(write, "delta", { content: buffer });
      buffer = "";
    }
  }
  if (buffer) {
    sendSseEvent(write, "delta", { content: buffer });
  }
}

export async function handleChatRequest(
  req: NodeLikeRequest,
  res: NodeLikeResponse,
  rawBody: unknown,
  opts?: { isDev?: boolean; env?: Record<string, string | undefined> },
): Promise<void> {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.end();
    return;
  }

  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Method Not Allowed" }));
    return;
  }

  const clientIp = getClientIp(req);
  const limit = checkRateLimit(clientIp);
  if (!limit.allowed) {
    res.statusCode = 429;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Retry-After", String(limit.retryAfterSec));
    res.end(
      JSON.stringify({
        error:
          "Too many messages. Please wait a moment or continue on WhatsApp.",
        retryAfterSec: limit.retryAfterSec,
      }),
    );
    return;
  }

  let parsedJson: unknown;
  try {
    parsedJson = parseJsonBody(rawBody);
  } catch {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Invalid JSON body" }));
    return;
  }

  const validated = ChatRequestSchema.safeParse(parsedJson);
  if (!validated.success) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        error: "Invalid chat payload",
        details: validated.error.flatten().fieldErrors,
      }),
    );
    return;
  }

  const messages: ChatMessage[] = validated.data.messages.map((m) => ({
    role: m.role === "assistant" ? "assistant" : "user",
    content: String(m.content ?? ""),
  }));
  const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");
  if (!lastUserMsg) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "At least one user message is required" }));
    return;
  }

  const isDev =
    opts?.isDev ?? getServerEnv(opts?.env).NODE_ENV !== "production";
  const baseMeta = analyzeChatContext(messages);

  // Never let an LLM override emergency red-flag safety guidance OR fabricate off-topic live data
  const llmTarget =
    baseMeta.isRedFlag || baseMeta.isOffTopic
      ? null
      : resolveLLMTarget(isDev, opts?.env);

  const write = (chunk: string) => res.write(chunk);

  const beginSse = (mode: "llm" | "knowledge") => {
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Chatbot-Mode", mode);
  };

  if (llmTarget) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), llmTarget.timeoutMs);

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (llmTarget.apiKey) {
        headers.Authorization = `Bearer ${llmTarget.apiKey}`;
      }

      const requestBody: Record<string, unknown> = {
        model: llmTarget.model,
        stream: true,
        temperature: 0.15,
        max_tokens: 900,
        messages: [
          { role: "system", content: buildSystemPrompt() },
          ...messages.slice(-10),
        ],
      };
      if (llmTarget.provider === "groq" && /gpt-oss/i.test(llmTarget.model)) {
        requestBody.reasoning_effort = "low";
      }

      const upstream = await fetch(`${llmTarget.baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify(requestBody),
      });

      clearTimeout(timer);

      if (upstream.ok && upstream.body) {
        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let emittedAny = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith("data:")) continue;
            const dataStr = line.slice(5).trim();
            if (!dataStr || dataStr === "[DONE]") continue;
            try {
              const parsed = JSON.parse(dataStr) as {
                choices?: Array<{ delta?: { content?: string } }>;
              };
              const deltaText = parsed.choices?.[0]?.delta?.content;
              if (typeof deltaText === "string" && deltaText.length > 0) {
                if (!emittedAny) {
                  beginSse("llm");
                  sendSseEvent(write, "meta", { ...baseMeta, mode: "llm" });
                  emittedAny = true;
                }
                sendSseEvent(write, "delta", {
                  content: redactSensitiveOutput(deltaText),
                });
              }
            } catch {
              // Ignore malformed upstream SSE chunks
            }
          }
        }

        if (emittedAny) {
          sendSseEvent(write, "done", { mode: "llm" });
          res.end();
          return;
        }
      } else if (!upstream.ok) {
        const retryAfter = upstream.headers.get("retry-after");
        console.warn(
          `[chatbot] ${llmTarget.provider} upstream HTTP ${upstream.status}${
            retryAfter ? ` (retry-after: ${retryAfter}s)` : ""
          }; falling back to knowledge base.`,
        );
      }
    } catch (err) {
      clearTimeout(timer);
      if (llmTarget.provider !== "omniroute") {
        console.warn(
          `[chatbot] ${llmTarget.provider} request failed (${
            err instanceof Error ? err.name : "unknown"
          }); falling back to knowledge base.`,
        );
      }
      // Fall through cleanly to grounded knowledge engine
    }
  }

  // Grounded local fallback using Dr. Farhan's existing CMS & clinic SEO data
  const fallback = generateGroundedReply(messages);
  beginSse("knowledge");
  sendSseEvent(write, "meta", { ...fallback.meta, mode: "knowledge" });
  streamChunksFromText(write, fallback.reply);
  sendSseEvent(write, "done", { mode: "knowledge" });
  res.end();
}
