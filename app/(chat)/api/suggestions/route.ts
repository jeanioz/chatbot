import {
  requireOwnership,
  requireSearchParam,
  requireSession,
  withErrorHandling,
} from "@/lib/api/route-helpers";
import { getSuggestionsByDocumentId } from "@/lib/db/queries";

export const GET = withErrorHandling(async (request: Request) => {
  const documentId = requireSearchParam(request, "documentId");
  const session = await requireSession("suggestions");

  const suggestions = await getSuggestionsByDocumentId({
    documentId,
  });

  const [suggestion] = suggestions;

  if (!suggestion) {
    return Response.json([], { status: 200 });
  }

  requireOwnership({ ownerId: suggestion.userId, session, surface: "api" });

  return Response.json(suggestions, { status: 200 });
});
