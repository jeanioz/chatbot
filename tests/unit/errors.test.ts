import { describe, expect, it, vi } from "vitest";
import {
  ChatbotError,
  type ErrorCode,
  getMessageByErrorCode,
  visibilityBySurface,
} from "@/lib/errors";

describe("getMessageByErrorCode", () => {
  it("returns the database message for any database surface", () => {
    expect(getMessageByErrorCode("bad_request:database")).toBe(
      "An error occurred while executing a database query."
    );
    expect(getMessageByErrorCode("not_found:database")).toBe(
      "An error occurred while executing a database query."
    );
  });

  it.each([
    ["bad_request:api", "check your input"],
    ["bad_request:activate_gateway", "AI Gateway requires a valid credit card"],
    ["unauthorized:auth", "sign in before continuing"],
    ["forbidden:auth", "does not have access"],
    ["rate_limit:chat", "message limit"],
    ["not_found:chat", "chat was not found"],
    ["forbidden:chat", "belongs to another user"],
    ["unauthorized:chat", "sign in to view this chat"],
    ["offline:chat", "internet connection"],
    ["not_found:document", "document was not found"],
    ["forbidden:document", "belongs to another user"],
    ["unauthorized:document", "sign in to view this document"],
    ["bad_request:document", "create or update the document was invalid"],
  ])("returns a specific message for %s", (code, expected) => {
    expect(getMessageByErrorCode(code as ErrorCode)).toContain(expected);
  });

  it("falls back to a generic message for unmapped codes", () => {
    expect(getMessageByErrorCode("rate_limit:vote")).toBe(
      "Something went wrong. Please try again later."
    );
  });
});

describe("ChatbotError", () => {
  it("parses the type and surface out of the error code", () => {
    const error = new ChatbotError("forbidden:document");

    expect(error).toBeInstanceOf(Error);
    expect(error.type).toBe("forbidden");
    expect(error.surface).toBe("document");
    expect(error.message).toBe(getMessageByErrorCode("forbidden:document"));
  });

  it.each([
    ["bad_request:api", 400],
    ["unauthorized:auth", 401],
    ["forbidden:auth", 403],
    ["not_found:chat", 404],
    ["rate_limit:chat", 429],
    ["offline:chat", 503],
  ])("maps %s to status %i", (code, statusCode) => {
    expect(new ChatbotError(code as ErrorCode).statusCode).toBe(statusCode);
  });

  it("uses a string cause as the cause and not as error options", () => {
    const error = new ChatbotError("bad_request:api", "invalid id");

    expect(error.cause).toBe("invalid id");
  });

  it("forwards error options when the cause is not a string", () => {
    const original = new Error("boom");
    const error = new ChatbotError("bad_request:api", { cause: original });

    expect(error.cause).toBe(original);
  });

  it("leaves the cause undefined when none is given", () => {
    expect(new ChatbotError("bad_request:api").cause).toBeUndefined();
  });
});

describe("ChatbotError.toResponse", () => {
  it("exposes the code, cause and message for response surfaces", async () => {
    const error = new ChatbotError("not_found:chat", "missing chat");
    const response = error.toResponse();

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      cause: "missing chat",
      code: "not_found:chat",
      message: getMessageByErrorCode("not_found:chat"),
    });
  });

  it("hides details and logs for log-only surfaces", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const error = new ChatbotError("bad_request:database", "connection reset");

    const response = error.toResponse();

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      code: "",
      message: "Something went wrong. Please try again later.",
    });
    expect(consoleError).toHaveBeenCalledWith({
      cause: "connection reset",
      code: "bad_request:database",
      message: getMessageByErrorCode("bad_request:database"),
    });

    consoleError.mockRestore();
  });

  it("only treats the database surface as log-only", () => {
    const logOnly = Object.entries(visibilityBySurface)
      .filter(([, visibility]) => visibility === "log")
      .map(([surface]) => surface);

    expect(logOnly).toEqual(["database"]);
  });
});
