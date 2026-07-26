import type { ParsedMessage } from "./types";

export interface BubbleConfig {
  appUrl: string;
  apiToken: string;
  branch: string;
}

export class BubbleApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly bubbleResponse: unknown,
    message: string,
  ) {
    super(message);
    this.name = "BubbleApiError";
  }
}

function typeName(): string {
  return process.env.BUBBLE_TYPE_NAME ?? "openaiconversationmessage";
}

function baseUrl(cfg: BubbleConfig): string {
  const branchPart = cfg.branch ? `/${cfg.branch}` : "";
  return `${cfg.appUrl}${branchPart}/api/1.1/obj/${typeName()}`;
}

function stripDataUri(base64: string): string {
  const commaIdx = base64.indexOf(",");
  if (commaIdx >= 0 && commaIdx < 100 && base64.slice(0, commaIdx).includes("base64")) {
    return base64.slice(commaIdx + 1);
  }
  return base64;
}

function buildBody(parsed: ParsedMessage, responseId: string, includeImage: boolean) {
  const body: Record<string, unknown> = {
    "Content": parsed.content,
    "role": "assitant",
  };

  if (includeImage && parsed.image) {
    body["image"] = {
      filename: `openai-image-${responseId}.${parsed.image.ext}`,
      contents: stripDataUri(parsed.image.base64),
      private: false,
    };
  }

  return body;
}

async function postJson(url: string, token: string, body: unknown): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

async function patchJson(url: string, token: string, body: unknown): Promise<Response> {
  return fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

export interface CreateResult {
  bubbleId: string;
  imageAttached: boolean;
  usedFallback: boolean;
}

export async function createBubbleMessage(
  cfg: BubbleConfig,
  parsed: ParsedMessage,
  responseId: string,
): Promise<CreateResult> {
  const url = baseUrl(cfg);
  const body = buildBody(parsed, responseId, !!parsed.image);

  const res = await postJson(url, cfg.apiToken, body);

  if (res.status === 413 && parsed.image) {
    return createWithoutImageThenPatch(cfg, parsed, responseId);
  }

  if (res.status === 202 || res.status === 201 || res.status === 200) {
    let bubbleId: string | undefined;
    try {
      const json = (await res.json()) as { status?: string; id?: string };
      if (json.status === "success" && json.id) {
        bubbleId = json.id;
      }
    } catch {
      const text = await res.text();
      throw new BubbleApiError(res.status, text, "Respuesta de Bubble no parseable como JSON");
    }

    if (!bubbleId) {
      throw new BubbleApiError(res.status, null, "Bubble respondió 2xx sin id");
    }

    return { bubbleId, imageAttached: !!parsed.image, usedFallback: false };
  }

  const text = await res.text();
  let detail: unknown = text;
  try {
    detail = JSON.parse(text);
  } catch {}
  throw new BubbleApiError(res.status, detail, `Bubble respondió ${res.status}`);
}

async function createWithoutImageThenPatch(
  cfg: BubbleConfig,
  parsed: ParsedMessage,
  responseId: string,
): Promise<CreateResult> {
  const url = baseUrl(cfg);
  const createBody = buildBody(parsed, responseId, false);

  const createRes = await postJson(url, cfg.apiToken, createBody);
  const createText = await createRes.text();

  if (!(createRes.status === 200 || createRes.status === 201 || createRes.status === 202)) {
    throw new BubbleApiError(
      createRes.status,
      createText,
      `Fallback: creación inicial falló (${createRes.status})`,
    );
  }

  let bubbleId: string | undefined;
  try {
    const json = JSON.parse(createText) as { status?: string; id?: string };
    if (json.id) bubbleId = json.id;
  } catch {}

  if (!bubbleId) {
    throw new BubbleApiError(createRes.status, createText, "Fallback: sin id en creación inicial");
  }

  const patchUrl = `${url}/${bubbleId}`;
  const patchBody = buildBody(parsed, responseId, true);

  const patchRes = await patchJson(patchUrl, cfg.apiToken, patchBody);

  if (patchRes.status !== 204 && patchRes.status !== 200 && patchRes.status !== 201) {
    throw new BubbleApiError(
      patchRes.status,
      await patchRes.text(),
      `Fallback: PATCH con imagen falló (${patchRes.status}). Thing creado sin imagen: ${bubbleId}`,
    );
  }

  return { bubbleId, imageAttached: true, usedFallback: true };
}