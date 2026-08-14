import { sheetPrompt, updateDocumentPrompt } from "@/lib/ai/prompts";
import {
  createDocumentHandler,
  streamArtifactContent,
} from "@/lib/artifacts/server";

const CSV_ONLY =
  "Output ONLY the raw CSV data. No explanations, no markdown fences.";

export const sheetDocumentHandler = createDocumentHandler<"sheet">({
  kind: "sheet",
  onCreateDocument: ({ title, dataStream, modelId }) =>
    streamArtifactContent({
      dataStream,
      instructions: `${sheetPrompt}\n\n${CSV_ONLY}`,
      modelId,
      prompt: title,
      type: "data-sheetDelta",
      write: "draft",
    }),
  onUpdateDocument: ({ document, description, dataStream, modelId }) =>
    streamArtifactContent({
      dataStream,
      instructions: `${updateDocumentPrompt(document.content, "sheet")}\n\n${CSV_ONLY}`,
      modelId,
      prompt: description,
      type: "data-sheetDelta",
      write: "draft",
    }),
});
