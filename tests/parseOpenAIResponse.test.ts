import { describe, it, expect } from "vitest";
import { parseOpenAIResponse, NoMessageError } from "../src/parseOpenAIResponse";
import type { OpenAIResponse } from "../src/types";
import sample from "./fixtures/sample-response.json" with { type: "json" };

describe("parseOpenAIResponse", () => {
  it("extrae el texto del message conservando markdown y links de citas", () => {
    const result = parseOpenAIResponse(sample as unknown as OpenAIResponse);

    expect(result.content).toContain("Listo: ya generé la imagen");
    expect(result.content).toContain("**Primera Revolución Industrial**");
    expect(result.content).toContain("https://www.nber.org/papers/w23547?utm_source=openai");
    expect(result.content).toContain("[nber.org](https://www.nber.org/papers/w23547?utm_source=openai)");
  });

  it("extrae la primera image_generation_call completada", () => {
    const result = parseOpenAIResponse(sample as unknown as OpenAIResponse);

    expect(result.image).toBeDefined();
    expect(result.image!.ext).toBe("png");
    expect(result.image!.base64).toBe("iVBORw0KGgoAAAANSUhEUg==");
  });

  it("ignora web_search_call y otros tipos", () => {
    const result = parseOpenAIResponse(sample as unknown as OpenAIResponse);
    expect(result.content).not.toContain("web_search");
    expect(result.content).not.toContain("image_generation_call");
  });

  it("falla con NoMessageError si no hay message con texto ni imagen", () => {
    const noMessage = {
      id: "resp_123",
      output: [
        {
          id: "ws_1",
          type: "web_search_call",
          status: "completed",
        },
      ],
    } as unknown as OpenAIResponse;

    expect(() => parseOpenAIResponse(noMessage)).toThrow(NoMessageError);
  });

  it("acepta respuesta con solo imagen y sin texto", () => {
    const onlyImage = {
      id: "resp_img",
      output: [
        {
          id: "ig_1",
          type: "image_generation_call",
          status: "completed",
          output_format: "png",
          result: "ONLY_IMG_BASE64",
        },
      ],
    } as unknown as OpenAIResponse;

    const result = parseOpenAIResponse(onlyImage);
    expect(result.content).toBe("");
    expect(result.image).toBeDefined();
    expect(result.image!.base64).toBe("ONLY_IMG_BASE64");
    expect(result.image!.ext).toBe("png");
  });

  it("lanza NoMessageError si output es null", () => {
    const nullOutput = {
      id: "resp_null",
      output: null,
    } as unknown as OpenAIResponse;

    expect(() => parseOpenAIResponse(nullOutput)).toThrow(NoMessageError);
  });

  it("funciona sin imagen (solo message)", () => {
    const onlyMessage = {
      id: "resp_456",
      output: [
        {
          id: "msg_1",
          type: "message",
          status: "completed",
          content: [{ type: "output_text", annotations: [], logprobs: [], text: "Hola" }],
        },
      ],
    } as unknown as OpenAIResponse;

    const result = parseOpenAIResponse(onlyMessage);
    expect(result.content).toBe("Hola");
    expect(result.image).toBeUndefined();
  });

  it("se queda solo con la primera imagen si hay varias", () => {
    const twoImages = {
      id: "resp_789",
      output: [
        {
          id: "ig_1",
          type: "image_generation_call",
          status: "completed",
          output_format: "png",
          result: "FIRST_BASE64",
        },
        {
          id: "ig_2",
          type: "image_generation_call",
          status: "completed",
          output_format: "webp",
          result: "SECOND_BASE64",
        },
        {
          id: "msg_1",
          type: "message",
          status: "completed",
          content: [{ type: "output_text", annotations: [], logprobs: [], text: "Texto" }],
        },
      ],
    } as unknown as OpenAIResponse;

    const result = parseOpenAIResponse(twoImages);
    expect(result.image!.base64).toBe("FIRST_BASE64");
    expect(result.image!.ext).toBe("png");
  });

  it("ignora items con status distinto a completed", () => {
    const incomplete = {
      id: "resp_000",
      output: [
        {
          id: "ig_1",
          type: "image_generation_call",
          status: "in_progress",
          output_format: "png",
          result: "shouldBeIgnored",
        },
        {
          id: "msg_1",
          type: "message",
          status: "in_progress",
          content: [{ type: "output_text", annotations: [], logprobs: [], text: "shouldBeIgnored" }],
        },
      ],
    } as unknown as OpenAIResponse;

    expect(() => parseOpenAIResponse(incomplete)).toThrow(NoMessageError);
  });

  it("concatena múltiples message items con \\n\\n", () => {
    const multiMessage = {
      id: "resp_multi",
      output: [
        {
          id: "msg_1",
          type: "message",
          status: "completed",
          content: [{ type: "output_text", annotations: [], logprobs: [], text: "Parte 1" }],
        },
        {
          id: "msg_2",
          type: "message",
          status: "completed",
          content: [{ type: "output_text", annotations: [], logprobs: [], text: "Parte 2" }],
        },
      ],
    } as unknown as OpenAIResponse;

    const result = parseOpenAIResponse(multiMessage);
    expect(result.content).toBe("Parte 1\n\nParte 2");
  });
});