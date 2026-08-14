"use server";

import { auth } from "@/app/(auth)/auth";
import { getSuggestionsByDocumentId } from "@/lib/db/queries";

export async function getSuggestions({ documentId }: { documentId: string }) {
  const session = await auth();

  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }

  const suggestions = await getSuggestionsByDocumentId({ documentId });

  return (suggestions ?? []).filter(
    (suggestion) => suggestion.userId === session.user.id
  );
}
