import type { IncomingMessage, ServerResponse } from "node:http";
import { handleChatRequest } from "../src/lib/chatbot/server-handler";

function readRawBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk: Buffer | string) => {
      data += typeof chunk === "string" ? chunk : chunk.toString("utf8");
      if (data.length > 32_000) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
): Promise<void> {
  try {
    const rawBody =
      req.body !== undefined
        ? req.body
        : req.method === "POST"
          ? await readRawBody(req)
          : undefined;

    await handleChatRequest(req, res, rawBody, { isDev: false });
  } catch (err) {
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: "Chat handler failed",
          detail: err instanceof Error ? err.message : "Unknown error",
        }),
      );
    } else {
      res.end();
    }
  }
}
