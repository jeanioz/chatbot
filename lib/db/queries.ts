import "server-only";

import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  lt,
  type SQL,
} from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { ArtifactKind } from "@/components/chat/artifact";
import type { VisibilityType } from "@/components/chat/visibility-selector";
import { ChatbotError } from "../errors";
import { generateUUID } from "../utils";
import {
  type Chat,
  chat,
  type DBMessage,
  document,
  message,
  type Suggestion,
  stream,
  suggestion,
  type User,
  user,
  vote,
} from "./schema";
import { generateHashedPassword } from "./utils";

const client = postgres(process.env.POSTGRES_URL ?? "");
const db = drizzle(client);

/**
 * Wraps a database operation so unexpected failures surface as a
 * `bad_request:database` ChatbotError while explicit ChatbotErrors pass through.
 */
function withDbErrors<TArgs extends unknown[], TResult>(
  operation: (...args: TArgs) => Promise<TResult>
): (...args: TArgs) => Promise<TResult> {
  return async (...args: TArgs) => {
    try {
      return await operation(...args);
    } catch (error) {
      if (error instanceof ChatbotError) {
        throw error;
      }

      throw new ChatbotError("bad_request:database", { cause: error });
    }
  };
}

export const getUser = withDbErrors(
  async (email: string): Promise<User[]> =>
    await db.select().from(user).where(eq(user.email, email))
);

export const createUser = withDbErrors(
  async (email: string, password: string) => {
    const hashedPassword = generateHashedPassword(password);

    return await db.insert(user).values({ email, password: hashedPassword });
  }
);

export const createGuestUser = withDbErrors(async () => {
  const email = `guest-${Date.now()}`;
  const password = generateHashedPassword(generateUUID());

  return await db.insert(user).values({ email, password }).returning({
    email: user.email,
    id: user.id,
  });
});

export const saveChat = withDbErrors(
  async ({
    id,
    userId,
    title,
    visibility,
  }: {
    id: string;
    userId: string;
    title: string;
    visibility: VisibilityType;
  }) =>
    await db.insert(chat).values({
      createdAt: new Date(),
      id,
      title,
      userId,
      visibility,
    })
);

export const deleteChatById = withDbErrors(async ({ id }: { id: string }) => {
  await db.delete(vote).where(eq(vote.chatId, id));
  await db.delete(message).where(eq(message.chatId, id));
  await db.delete(stream).where(eq(stream.chatId, id));

  const [chatsDeleted] = await db
    .delete(chat)
    .where(eq(chat.id, id))
    .returning();
  return chatsDeleted;
});

export const deleteAllChatsByUserId = withDbErrors(
  async ({ userId }: { userId: string }) => {
    const userChats = await db
      .select({ id: chat.id })
      .from(chat)
      .where(eq(chat.userId, userId));

    if (userChats.length === 0) {
      return { deletedCount: 0 };
    }

    const chatIds = userChats.map((c) => c.id);

    await db.delete(vote).where(inArray(vote.chatId, chatIds));
    await db.delete(message).where(inArray(message.chatId, chatIds));
    await db.delete(stream).where(inArray(stream.chatId, chatIds));

    const deletedChats = await db
      .delete(chat)
      .where(eq(chat.userId, userId))
      .returning();

    return { deletedCount: deletedChats.length };
  }
);

export const getChatsByUserId = withDbErrors(
  async ({
    id,
    limit,
    startingAfter,
    endingBefore,
  }: {
    id: string;
    limit: number;
    startingAfter: string | null;
    endingBefore: string | null;
  }) => {
    const extendedLimit = limit + 1;

    const query = (whereCondition?: SQL<unknown>) =>
      db
        .select()
        .from(chat)
        .where(
          whereCondition
            ? and(whereCondition, eq(chat.userId, id))
            : eq(chat.userId, id)
        )
        .orderBy(desc(chat.createdAt))
        .limit(extendedLimit);

    let filteredChats: Chat[] = [];

    if (startingAfter) {
      const [selectedChat] = await db
        .select()
        .from(chat)
        .where(eq(chat.id, startingAfter))
        .limit(1);

      if (!selectedChat) {
        throw new ChatbotError(
          "not_found:database",
          `Chat with id ${startingAfter} not found`
        );
      }

      filteredChats = await query(gt(chat.createdAt, selectedChat.createdAt));
    } else if (endingBefore) {
      const [selectedChat] = await db
        .select()
        .from(chat)
        .where(eq(chat.id, endingBefore))
        .limit(1);

      if (!selectedChat) {
        throw new ChatbotError(
          "not_found:database",
          `Chat with id ${endingBefore} not found`
        );
      }

      filteredChats = await query(lt(chat.createdAt, selectedChat.createdAt));
    } else {
      filteredChats = await query();
    }

    const hasMore = filteredChats.length > limit;

    return {
      chats: hasMore ? filteredChats.slice(0, limit) : filteredChats,
      hasMore,
    };
  }
);

export const getChatById = withDbErrors(async ({ id }: { id: string }) => {
  const [selectedChat] = await db.select().from(chat).where(eq(chat.id, id));
  if (!selectedChat) {
    return null;
  }

  return selectedChat;
});

export const saveMessages = withDbErrors(
  async ({ messages }: { messages: DBMessage[] }) =>
    await db.insert(message).values(messages)
);

export const updateMessage = withDbErrors(
  async ({ id, parts }: { id: string; parts: DBMessage["parts"] }) =>
    await db.update(message).set({ parts }).where(eq(message.id, id))
);

export const getMessagesByChatId = withDbErrors(
  async ({ id }: { id: string }) =>
    await db
      .select()
      .from(message)
      .where(eq(message.chatId, id))
      .orderBy(asc(message.createdAt))
);

export const voteMessage = withDbErrors(
  async ({
    chatId,
    messageId,
    type,
  }: {
    chatId: string;
    messageId: string;
    type: "up" | "down";
  }) => {
    const [existingVote] = await db
      .select()
      .from(vote)
      .where(and(eq(vote.messageId, messageId)));

    if (existingVote) {
      return await db
        .update(vote)
        .set({ isUpvoted: type === "up" })
        .where(and(eq(vote.messageId, messageId), eq(vote.chatId, chatId)));
    }
    return await db.insert(vote).values({
      chatId,
      isUpvoted: type === "up",
      messageId,
    });
  }
);

export const getVotesByChatId = withDbErrors(
  async ({ id }: { id: string }) =>
    await db.select().from(vote).where(eq(vote.chatId, id))
);

export const saveDocument = withDbErrors(
  async ({
    id,
    title,
    kind,
    content,
    userId,
  }: {
    id: string;
    title: string;
    kind: ArtifactKind;
    content: string;
    userId: string;
  }) =>
    await db
      .insert(document)
      .values({
        content,
        createdAt: new Date(),
        id,
        kind,
        title,
        userId,
      })
      .returning()
);

export const updateDocumentContent = withDbErrors(
  async ({ id, content }: { id: string; content: string }) => {
    const docs = await db
      .select()
      .from(document)
      .where(eq(document.id, id))
      .orderBy(desc(document.createdAt))
      .limit(1);

    const [latest] = docs;
    if (!latest) {
      throw new ChatbotError("not_found:database", "Document not found");
    }

    return await db
      .update(document)
      .set({ content })
      .where(and(eq(document.id, id), eq(document.createdAt, latest.createdAt)))
      .returning();
  }
);

export const getDocumentsById = withDbErrors(async ({ id }: { id: string }) => {
  const documents = await db
    .select()
    .from(document)
    .where(eq(document.id, id))
    .orderBy(asc(document.createdAt));

  return documents;
});

export const getDocumentById = withDbErrors(async ({ id }: { id: string }) => {
  const [selectedDocument] = await db
    .select()
    .from(document)
    .where(eq(document.id, id))
    .orderBy(desc(document.createdAt));

  return selectedDocument;
});

export const deleteDocumentsByIdAfterTimestamp = withDbErrors(
  async ({ id, timestamp }: { id: string; timestamp: Date }) => {
    await db
      .delete(suggestion)
      .where(
        and(
          eq(suggestion.documentId, id),
          gt(suggestion.documentCreatedAt, timestamp)
        )
      );

    return await db
      .delete(document)
      .where(and(eq(document.id, id), gt(document.createdAt, timestamp)))
      .returning();
  }
);

export const saveSuggestions = withDbErrors(
  async ({ suggestions }: { suggestions: Suggestion[] }) =>
    await db.insert(suggestion).values(suggestions)
);

export const getSuggestionsByDocumentId = withDbErrors(
  async ({ documentId }: { documentId: string }) =>
    await db
      .select()
      .from(suggestion)
      .where(eq(suggestion.documentId, documentId))
);

export const getMessageById = withDbErrors(
  async ({ id }: { id: string }) =>
    await db.select().from(message).where(eq(message.id, id))
);

export const deleteMessagesByChatIdAfterTimestamp = withDbErrors(
  async ({ chatId, timestamp }: { chatId: string; timestamp: Date }) => {
    const messagesToDelete = await db
      .select({ id: message.id })
      .from(message)
      .where(
        and(eq(message.chatId, chatId), gte(message.createdAt, timestamp))
      );

    const messageIds = messagesToDelete.map(
      (currentMessage) => currentMessage.id
    );

    if (messageIds.length > 0) {
      await db
        .delete(vote)
        .where(
          and(eq(vote.chatId, chatId), inArray(vote.messageId, messageIds))
        );

      return await db
        .delete(message)
        .where(
          and(eq(message.chatId, chatId), inArray(message.id, messageIds))
        );
    }
  }
);

export const updateChatVisibilityById = withDbErrors(
  async ({
    chatId,
    visibility,
  }: {
    chatId: string;
    visibility: "private" | "public";
  }) => await db.update(chat).set({ visibility }).where(eq(chat.id, chatId))
);

export async function updateChatTitleById({
  chatId,
  title,
}: {
  chatId: string;
  title: string;
}) {
  try {
    return await db.update(chat).set({ title }).where(eq(chat.id, chatId));
  } catch {
    // Best effort title update.
  }
}

export const getMessageCountByUserId = withDbErrors(
  async ({
    id,
    differenceInHours,
  }: {
    id: string;
    differenceInHours: number;
  }) => {
    const cutoffTime = new Date(
      Date.now() - differenceInHours * 60 * 60 * 1000
    );

    const [stats] = await db
      .select({ count: count(message.id) })
      .from(message)
      .innerJoin(chat, eq(message.chatId, chat.id))
      .where(
        and(
          eq(chat.userId, id),
          gte(message.createdAt, cutoffTime),
          eq(message.role, "user")
        )
      )
      .execute();

    return stats?.count ?? 0;
  }
);

export const createStreamId = withDbErrors(
  async ({ streamId, chatId }: { streamId: string; chatId: string }) => {
    await db
      .insert(stream)
      .values({ chatId, createdAt: new Date(), id: streamId });
  }
);

export const getStreamIdsByChatId = withDbErrors(
  async ({ chatId }: { chatId: string }) => {
    const streamIds = await db
      .select({ id: stream.id })
      .from(stream)
      .where(eq(stream.chatId, chatId))
      .orderBy(asc(stream.createdAt))
      .execute();

    return streamIds.map(({ id }) => id);
  }
);
