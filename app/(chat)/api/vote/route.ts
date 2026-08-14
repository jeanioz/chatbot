import { z } from "zod";
import {
  parseJsonBody,
  requireOwnership,
  requireSearchParam,
  requireSession,
  withErrorHandling,
} from "@/lib/api/route-helpers";
import { getChatById, getVotesByChatId, voteMessage } from "@/lib/db/queries";
import { ChatbotError } from "@/lib/errors";

const voteSchema = z.object({
  chatId: z.string(),
  messageId: z.string(),
  type: z.enum(["up", "down"]),
});

export const GET = withErrorHandling(async (request: Request) => {
  const chatId = requireSearchParam(request, "chatId");
  const session = await requireSession("vote");

  const chat = await getChatById({ id: chatId });

  if (!chat) {
    return new ChatbotError("not_found:chat").toResponse();
  }

  requireOwnership({ ownerId: chat.userId, session, surface: "vote" });

  const votes = await getVotesByChatId({ id: chatId });

  return Response.json(votes, { status: 200 });
});

export const PATCH = withErrorHandling(async (request: Request) => {
  const { chatId, messageId, type } = await parseJsonBody(
    request,
    voteSchema,
    "Parameters chatId, messageId, and type are required."
  );
  const session = await requireSession("vote");

  const chat = await getChatById({ id: chatId });

  if (!chat) {
    return new ChatbotError("not_found:vote").toResponse();
  }

  requireOwnership({ ownerId: chat.userId, session, surface: "vote" });

  await voteMessage({
    chatId,
    messageId,
    type,
  });

  return new Response("Message voted", { status: 200 });
});
