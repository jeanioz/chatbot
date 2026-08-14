import type { Session } from "next-auth";
import { getDocumentById } from "@/lib/db/queries";
import type { Document } from "@/lib/db/schema";

type LoadOwnedDocumentResult<TDocument> =
  | { ok: true; document: TDocument }
  | { ok: false; error: string };

/**
 * Loads a document and checks it belongs to the session user, returning the
 * tool-facing error string instead of throwing.
 */
export async function loadOwnedDocument({
  id,
  session,
}: {
  id: string;
  session: Session;
}): Promise<LoadOwnedDocumentResult<Document>> {
  const document = await getDocumentById({ id });

  if (!document) {
    return { error: "Document not found", ok: false };
  }

  if (document.userId !== session.user?.id) {
    return { error: "Forbidden", ok: false };
  }

  return { document, ok: true };
}

/**
 * Like `loadOwnedDocument`, but treats a document without content as missing.
 */
export async function loadOwnedDocumentWithContent({
  id,
  session,
}: {
  id: string;
  session: Session;
}): Promise<LoadOwnedDocumentResult<Document & { content: string }>> {
  const result = await loadOwnedDocument({ id, session });

  if (!result.ok) {
    return result;
  }

  const { content } = result.document;

  if (!content) {
    return { error: "Document not found", ok: false };
  }

  return { document: { ...result.document, content }, ok: true };
}
