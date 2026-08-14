import { z } from "zod";
import {
  parseJsonBody,
  requireOwnership,
  requireSearchParam,
  requireSession,
  withErrorHandling,
} from "@/lib/api/route-helpers";
import {
  deleteDocumentsByIdAfterTimestamp,
  getDocumentsById,
  saveDocument,
  updateDocumentContent,
} from "@/lib/db/queries";
import { ChatbotError } from "@/lib/errors";

const documentSchema = z.object({
  content: z.string(),
  isManualEdit: z.boolean().optional(),
  kind: z.enum(["text", "code", "image", "sheet"]),
  title: z.string(),
});

export const GET = withErrorHandling(async (request: Request) => {
  const id = requireSearchParam(request, "id");
  const session = await requireSession("document");

  const documents = await getDocumentsById({ id });

  const [document] = documents;

  if (!document) {
    return new ChatbotError("not_found:document").toResponse();
  }

  requireOwnership({
    ownerId: document.userId,
    session,
    surface: "document",
  });

  return Response.json(documents, { status: 200 });
});

export const POST = withErrorHandling(async (request: Request) => {
  const id = requireSearchParam(request, "id");
  const session = await requireSession("document");

  const { content, isManualEdit, kind, title } = await parseJsonBody(
    request,
    documentSchema
  );

  const documents = await getDocumentsById({ id });

  if (documents.length > 0) {
    const [doc] = documents;

    requireOwnership({ ownerId: doc.userId, session, surface: "document" });
  }

  if (isManualEdit && documents.length > 0) {
    const result = await updateDocumentContent({ content, id });
    return Response.json(result, { status: 200 });
  }

  const document = await saveDocument({
    content,
    id,
    kind,
    title,
    userId: session.user.id,
  });

  return Response.json(document, { status: 200 });
});

export const DELETE = withErrorHandling(async (request: Request) => {
  const id = requireSearchParam(request, "id");
  const timestamp = requireSearchParam(request, "timestamp");
  const session = await requireSession("document");

  const documents = await getDocumentsById({ id });

  const [document] = documents;

  requireOwnership({
    ownerId: document?.userId,
    session,
    surface: "document",
  });

  const parsedTimestamp = new Date(timestamp);

  if (Number.isNaN(parsedTimestamp.getTime())) {
    return new ChatbotError(
      "bad_request:api",
      "Invalid timestamp."
    ).toResponse();
  }

  const documentsDeleted = await deleteDocumentsByIdAfterTimestamp({
    id,
    timestamp: parsedTimestamp,
  });

  return Response.json(documentsDeleted, { status: 200 });
});
