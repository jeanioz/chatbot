import { codePrompt, updateDocumentPrompt } from "@/lib/ai/prompts";
import {
  createDocumentHandler,
  streamArtifactContent,
} from "@/lib/artifacts/server";

function stripFences(code: string): string {
  return code
    .replace(/^```[\w]*\n?/, "")
    .replace(/\n?```\s*$/, "")
    .trim();
}

export const codeDocumentHandler = createDocumentHandler<"code">({
  kind: "code",
  onCreateDocument: ({ title, dataStream, modelId }) =>
    streamArtifactContent({
      dataStream,
      format: stripFences,
      instructions: `${codePrompt}\n\nOutput ONLY the code. No explanations, no markdown fences, no wrapping.`,
      modelId,
      prompt: title,
      type: "data-codeDelta",
      write: "draft",
    }),
  onUpdateDocument: ({ document, description, dataStream, modelId }) =>
    streamArtifactContent({
      dataStream,
      format: stripFences,
      instructions: `${updateDocumentPrompt(document.content, "code")}\n\nOutput ONLY the complete updated code. No explanations, no markdown fences, no wrapping.`,
      modelId,
      prompt: description,
      type: "data-codeDelta",
      write: "draft",
    }),
});
