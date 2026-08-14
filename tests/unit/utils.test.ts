import { formatISO } from "date-fns";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DBMessage, Document } from "@/lib/db/schema";
import { ChatbotError } from "@/lib/errors";
import type { ChatMessage } from "@/lib/types";
import {
  cn,
  convertToUIMessages,
  fetcher,
  fetchWithErrorHandlers,
  generateUUID,
  getDocumentTimestampByIndex,
  getTextFromMessage,
  sanitizeText,
} from "@/lib/utils";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function jsonResponse(body: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(body), init);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("cn", () => {
  it("merges conditional class names", () => {
    const isHidden = false;

    expect(cn("px-2", isHidden && "hidden", ["font-bold"])).toBe(
      "px-2 font-bold"
    );
  });

  it("lets later tailwind classes win over conflicting earlier ones", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });
});

describe("generateUUID", () => {
  it("generates a v4 uuid", () => {
    expect(generateUUID()).toMatch(UUID_PATTERN);
  });

  it("generates distinct values", () => {
    const ids = new Set(Array.from({ length: 50 }, () => generateUUID()));

    expect(ids.size).toBe(50);
  });
});

describe("sanitizeText", () => {
  it("strips the function call marker", () => {
    expect(sanitizeText("hi <has_function_call>there")).toBe("hi there");
  });

  it("leaves unrelated text untouched", () => {
    expect(sanitizeText("plain text")).toBe("plain text");
  });
});

describe("getDocumentTimestampByIndex", () => {
  const documents = [
    { createdAt: new Date("2024-01-01T00:00:00.000Z") },
    { createdAt: new Date("2024-02-01T00:00:00.000Z") },
  ] as Document[];

  it("returns the timestamp at the given index", () => {
    expect(getDocumentTimestampByIndex(documents, 1)).toEqual(
      new Date("2024-02-01T00:00:00.000Z")
    );
  });

  it("falls back to the current date when the documents are missing", () => {
    expect(
      getDocumentTimestampByIndex(undefined as unknown as Document[], 0)
    ).toBeInstanceOf(Date);
  });

  it("falls back to the current date when the index is out of range", () => {
    expect(getDocumentTimestampByIndex(documents, 5)).toBeInstanceOf(Date);
  });
});

describe("convertToUIMessages", () => {
  it("maps db messages to ui messages with an ISO createdAt", () => {
    const parts = [{ text: "hello", type: "text" }];
    const messages = [
      {
        attachments: [],
        chatId: "chat-1",
        createdAt: new Date("2024-03-04T05:06:07.000Z"),
        id: "message-1",
        parts,
        role: "user",
      },
    ] as unknown as DBMessage[];

    const [message] = convertToUIMessages(messages);

    expect(message.id).toBe("message-1");
    expect(message.role).toBe("user");
    expect(message.parts).toBe(parts);
    expect(message.metadata?.createdAt).toBe(
      formatISO(new Date("2024-03-04T05:06:07.000Z"))
    );
  });

  it("returns an empty list for no messages", () => {
    expect(convertToUIMessages([])).toEqual([]);
  });
});

describe("getTextFromMessage", () => {
  it("concatenates only the text parts", () => {
    const message = {
      id: "1",
      parts: [
        { text: "Hello ", type: "text" },
        { type: "reasoning" },
        { text: "world", type: "text" },
      ],
      role: "assistant",
    } as unknown as ChatMessage;

    expect(getTextFromMessage(message)).toBe("Hello world");
  });

  it("returns an empty string when there is no text part", () => {
    const message = {
      id: "1",
      parts: [{ type: "file" }],
      role: "assistant",
    } as unknown as ChatMessage;

    expect(getTextFromMessage(message)).toBe("");
  });
});

describe("fetcher", () => {
  it("returns the parsed body on success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ chats: [] }))
    );

    await expect(fetcher("/api/history")).resolves.toEqual({ chats: [] });
  });

  it("throws a ChatbotError built from the error body", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(
            { cause: "missing chat", code: "not_found:chat" },
            { status: 404 }
          )
        )
    );

    await expect(fetcher("/api/chat")).rejects.toMatchObject({
      cause: "missing chat",
      statusCode: 404,
      type: "not_found",
    });
  });
});

describe("fetchWithErrorHandlers", () => {
  it("returns the response on success", async () => {
    const response = jsonResponse({ ok: true });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));

    await expect(fetchWithErrorHandlers("/api/chat")).resolves.toBe(response);
  });

  it("throws a ChatbotError for error responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({ code: "rate_limit:chat" }, { status: 429 })
        )
    );

    await expect(fetchWithErrorHandlers("/api/chat")).rejects.toMatchObject({
      statusCode: 429,
      type: "rate_limit",
    });
  });

  it("throws an offline error when the browser is offline", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("failed")));
    vi.stubGlobal("navigator", { onLine: false });

    await expect(fetchWithErrorHandlers("/api/chat")).rejects.toMatchObject({
      surface: "chat",
      type: "offline",
    });
  });

  it("rethrows the original error when online", async () => {
    const original = new Error("network down");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(original));
    vi.stubGlobal("navigator", { onLine: true });

    await expect(fetchWithErrorHandlers("/api/chat")).rejects.toBe(original);
    await expect(
      fetchWithErrorHandlers("/api/chat")
    ).rejects.not.toBeInstanceOf(ChatbotError);
  });
});
