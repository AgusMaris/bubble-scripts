import type {
  ImageGenerationCall,
  MessageOutputItem,
  OpenAIResponse,
  OutputItem,
  ParsedMessage,
} from "./types";

function isMessage(item: OutputItem): item is MessageOutputItem {
  return item.type === "message";
}

function isImageGeneration(item: OutputItem): item is ImageGenerationCall {
  return item.type === "image_generation_call";
}

export class NoMessageError extends Error {
  constructor() {
    super("No se encontró ningún item de tipo 'message' con texto en la respuesta de OpenAI");
    this.name = "NoMessageError";
  }
}

export function parseOpenAIResponse(response: OpenAIResponse): ParsedMessage {
  let image: ParsedMessage["image"] | undefined;
  const texts: string[] = [];

  for (const item of response.output ?? []) {
    if (isImageGeneration(item) && !image && item.status === "completed" && item.result) {
      image = {
        base64: item.result,
        ext: item.output_format || "png",
      };
    }

    if (isMessage(item) && item.status === "completed") {
      for (const part of item.content ?? []) {
        if (part.type === "output_text" && part.text) {
          texts.push(part.text);
        }
      }
    }
  }

  const content = texts.join("\n\n").trim();

  if (!content && !image) {
    throw new NoMessageError();
  }

  return { content, image };
}