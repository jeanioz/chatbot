import type { Session } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { z } from "zod";
import { editDocument } from "@/lib/ai/tools/edit-document";
import type { Document } from "@/lib/db/schema";

const { getDocumentById, saveDocument } = vi.hoisted(() => ({
  getDocumentById: vi.fn(),
  saveDocument: vi.fn(),
}));

vi.mock("@/lib/db/queries", () => ({ getDocumentById, saveDocument }));

const session = { user: { id: "user-1" } } as Session;

type EditInput = {
  id: string;
  new_string: string;
  old_string: string;
  replace_all?: boolean;
};

function createDocument(overrides: Partial<Document> = {}) {
  return {
    content: "const a = 1;\nconst b = 1;",
    createdAt: new Date(),
    id: "doc-1",
    kind: "code",
    title: "Snippet",
    userId: "user-1",
    ...overrides,
  } as Document;
}

function createTool() {
  const write = vi.fn();
  const tool = editDocument({
    dataStream: { write } as never,
    session,
  });

  const run = tool.execute as unknown as (
    input: EditInput
  ) => Promise<Record<string, unknown>>;

  return { execute: run, write };
}

beforeEach(() => {
  getDocumentById.mockReset();
  saveDocument.mockReset();
});

describe("editDocument", () => {
  it("replaces the first occurrence and saves the document", async () => {
    getDocumentById.mockResolvedValue(createDocument());
    const { execute, write } = createTool();

    const result = await execute({
      id: "doc-1",
      new_string: "const a = 2;",
      old_string: "const a = 1;",
    });

    expect(saveDocument).toHaveBeenCalledWith({
      content: "const a = 2;\nconst b = 1;",
      id: "doc-1",
      kind: "code",
      title: "Snippet",
      userId: "user-1",
    });
    expect(result).toEqual({
      content: "The script has been edited successfully.",
      id: "doc-1",
      kind: "code",
      title: "Snippet",
    });
    expect(write.mock.calls.map(([event]) => event.type)).toEqual([
      "data-clear",
      "data-codeDelta",
      "data-finish",
    ]);
  });

  it("replaces every occurrence when replace_all is set", async () => {
    getDocumentById.mockResolvedValue(createDocument());
    const { execute } = createTool();

    await execute({
      id: "doc-1",
      new_string: "= 2;",
      old_string: "= 1;",
      replace_all: true,
    });

    expect(saveDocument).toHaveBeenCalledWith(
      expect.objectContaining({ content: "const a = 2;\nconst b = 2;" })
    );
  });

  it.each([
    ["sheet", "data-sheetDelta", "The document has been edited successfully."],
    ["text", "data-textDelta", "The document has been edited successfully."],
  ])("streams %s updates as %s", async (kind, deltaType, content) => {
    getDocumentById.mockResolvedValue(
      createDocument({ content: "a,b", kind: kind as Document["kind"] })
    );
    const { execute, write } = createTool();

    const result = await execute({
      id: "doc-1",
      new_string: "c",
      old_string: "b",
    });

    expect(write.mock.calls.map(([event]) => event.type)).toEqual([
      "data-clear",
      deltaType,
      "data-finish",
    ]);
    expect(result).toMatchObject({ content });
  });

  it.each([
    ["the document is missing", undefined, "Document not found"],
    ["the document belongs to someone else", { userId: "user-2" }, "Forbidden"],
    ["the document is empty", { content: null }, "Document has no content"],
  ])("returns an error when %s", async (_label, overrides, error) => {
    getDocumentById.mockResolvedValue(
      overrides === undefined ? null : createDocument(overrides as never)
    );
    const { execute, write } = createTool();

    await expect(
      execute({ id: "doc-1", new_string: "b", old_string: "a" })
    ).resolves.toEqual({ error });
    expect(saveDocument).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it("returns an error when old_string is absent from the content", async () => {
    getDocumentById.mockResolvedValue(createDocument());
    const { execute } = createTool();

    await expect(
      execute({ id: "doc-1", new_string: "x", old_string: "missing" })
    ).resolves.toEqual({ error: "old_string not found in document" });
    expect(saveDocument).not.toHaveBeenCalled();
  });

  it("requires the id, old_string and new_string inputs", () => {
    const tool = editDocument({
      dataStream: { write: vi.fn() } as never,
      session,
    });

    const inputSchema = tool.inputSchema as unknown as z.ZodType<
      EditInput,
      unknown
    >;

    expect(inputSchema.safeParse({ id: "doc-1" }).success).toBe(false);
    expect(
      inputSchema.safeParse({
        id: "doc-1",
        new_string: "b",
        old_string: "a",
      }).success
    ).toBe(true);
  });
});
