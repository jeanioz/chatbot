import { tool, type UIMessageStreamWriter } from "ai";
import type { Session } from "next-auth";
import { z } from "zod";
import { getDocumentHandlerByKind } from "@/lib/artifacts/server";
import type { ChatMessage } from "@/lib/types";
import { loadOwnedDocument } from "./documents";

type UpdateDocumentProps = {
  session: Session;
  dataStream: UIMessageStreamWriter<ChatMessage>;
  modelId: string;
};

export const updateDocument = ({
  session,
  dataStream,
  modelId,
}: UpdateDocumentProps) =>
  tool({
    description:
      "Full rewrite of an existing artifact. Only use for major changes where most content needs replacing. Prefer editDocument for targeted changes.",
    execute: async ({ id, description }) => {
      const result = await loadOwnedDocument({ id, session });

      if (!result.ok) {
        return { error: result.error };
      }

      const { document } = result;

      dataStream.write({
        data: null,
        transient: true,
        type: "data-clear",
      });

      await getDocumentHandlerByKind(document.kind).onUpdateDocument({
        dataStream,
        description,
        document,
        modelId,
        session,
      });

      dataStream.write({ data: null, transient: true, type: "data-finish" });

      return {
        content:
          document.kind === "code"
            ? "The script has been updated successfully."
            : "The document has been updated successfully.",
        id,
        kind: document.kind,
        title: document.title,
      };
    },
    inputSchema: z.object({
      description: z
        .string()
        .default("Improve the content")
        .describe("The description of changes that need to be made"),
      id: z.string().describe("The ID of the artifact to rewrite"),
    }),
  });
