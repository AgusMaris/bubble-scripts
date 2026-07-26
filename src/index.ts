import "dotenv/config";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { z } from "zod";
import { parseOpenAIResponse, NoMessageError } from "./parseOpenAIResponse";
import {
  createBubbleMessage,
  BubbleApiError,
  type BubbleConfig,
} from "./bubbleClient";

const debug = process.env.DEBUG === "true";

function getConfig(): BubbleConfig {
  return {
    appUrl: (process.env.BUBBLE_APP_URL || "").replace(/\/+$/, ""),
    apiToken: process.env.BUBBLE_API_TOKEN || "",
    branch: process.env.BUBBLE_BRANCH || "",
  };
}

const app = new Hono();

const responseSchema = z.object(
  {
    id: z.string().min(1),
    object: z.string().optional(),
    output: z.array(z.object({}).passthrough()),
  },
  { message: "Body no es una respuesta válida de OpenAI Responses API" },
);

app.get("/health", (c) => c.json({ ok: true }));

app.post("/create-bubble-message", async (c) => {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return c.json({ error: "Body inválido: se esperaba JSON" }, 400);
  }

  const parsedRaw = responseSchema.safeParse(
    typeof raw === "string" ? JSON.parse(raw) : raw,
  );
  if (!parsedRaw.success) {
    return c.json(
      {
        error: "Body no es una respuesta válida de OpenAI Responses API",
        details: parsedRaw.error.issues,
      },
      400,
    );
  }

  let parsed;
  try {
    parsed = parseOpenAIResponse(parsedRaw.data as never);
  } catch (err) {
    if (err instanceof NoMessageError) {
      return c.json({ error: err.message }, 422);
    }
    throw err;
  }

  const cfg = getConfig();
  if (!cfg.appUrl || !cfg.apiToken) {
    return c.json(
      { error: "Falta configurar BUBBLE_APP_URL y/o BUBBLE_API_TOKEN" },
      500,
    );
  }

  if (debug) {
    console.debug("[debug] Parsed content length:", parsed.content.length);
    console.debug("[debug] Has image:", !!parsed.image);
  }

  try {
    const result = await createBubbleMessage(cfg, parsed, parsedRaw.data.id);
    console.log({
      status: "success",
      bubble_id: result.bubbleId,
      image_attached: result.imageAttached,
      used_fallback: result.usedFallback,
      openai_response: JSON.stringify(parsedRaw.data, null, 2),
    });
    return c.json({
      status: "success",
      bubble_id: result.bubbleId,
      image_attached: result.imageAttached,
      used_fallback: result.usedFallback,
    });
  } catch (err) {
    if (err instanceof BubbleApiError) {
      console.error(
        "Bubble API error:",
        err.status,
        err.message,
        err.bubbleResponse,
      );
      return c.json(
        {
          error: err.message,
          bubble_status: err.status,
          bubble_response: err.bubbleResponse,
        },
        502,
      );
    }
    throw err;
  }
});

const port = Number(process.env.PORT) || 3000;

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Servidor escuchando en http://localhost:${info.port}`);
  console.log(`  POST /create-bubble-message`);
  console.log(`  GET  /health`);
});

export { app, getConfig, responseSchema };
