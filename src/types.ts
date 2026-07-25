export interface UrlCitation {
  type: "url_citation";
  start_index: number;
  end_index: number;
  title: string;
  url: string;
}

export type Annotation = UrlCitation;

export interface OutputText {
  type: "output_text";
  annotations: Annotation[];
  logprobs: unknown[];
  text: string;
}

export interface MessageOutputItem {
  id: string;
  type: "message";
  status: string;
  content: OutputText[];
  phase?: string;
  role: string;
}

export interface ImageGenerationCall {
  id: string;
  type: "image_generation_call";
  status: string;
  action: string;
  background: string;
  output_format: string;
  quality: string;
  result: string;
  revised_prompt?: string;
  size: string;
}

export type OutputItem = MessageOutputItem | ImageGenerationCall | { id: string; type: string };

export interface OpenAIResponse {
  id: string;
  object: string;
  output: OutputItem[];
}

export interface ParsedMessage {
  content: string;
  image?: {
    base64: string;
    ext: string;
  };
}