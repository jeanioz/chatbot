import { smoothStream } from "ai";
import { updateDocumentPrompt } from "@/lib/ai/prompts";
import {
  createDocumentHandler,
  streamArtifactContent,
} from "@/lib/artifacts/server";

export const textDocumentHandler = createDocumentHandler<"text">({
  kind: "text",
  onCreateDocument: ({ title, dataStream, modelId }) =>
    streamArtifactContent({
      dataStream,
      instructions:
        "Write about the given topic. Markdown is supported. Use headings wherever appropriate.",
      modelId,
      prompt: title,
      transform: smoothStream({ chunking: "word" }),
      type: "data-textDelta",
      write: "chunk",
    }),
  onUpdateDocument: ({ document, description, dataStream, modelId }) =>
    streamArtifactContent({
      dataStream,
      instructions: updateDocumentPrompt(document.content, "text"),
      modelId,
      prompt: description,
      transform: smoothStream({ chunking: "word" }),
      type: "data-textDelta",
      write: "chunk",
    }),
});
