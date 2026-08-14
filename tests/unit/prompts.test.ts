import { describe, expect, it } from "vitest";
import type { ArtifactKind } from "@/components/chat/artifact";
import {
  artifactsPrompt,
  getRequestPromptFromHints,
  type RequestHints,
  regularPrompt,
  systemPrompt,
  updateDocumentPrompt,
} from "@/lib/ai/prompts";

const requestHints: RequestHints = {
  city: "San Francisco",
  country: "US",
  latitude: "37.77",
  longitude: "-122.41",
};

describe("getRequestPromptFromHints", () => {
  it("includes every hint", () => {
    const prompt = getRequestPromptFromHints(requestHints);

    expect(prompt).toContain("lat: 37.77");
    expect(prompt).toContain("lon: -122.41");
    expect(prompt).toContain("city: San Francisco");
    expect(prompt).toContain("country: US");
  });

  it("renders missing hints as undefined instead of throwing", () => {
    const prompt = getRequestPromptFromHints({
      city: undefined,
      country: undefined,
      latitude: undefined,
      longitude: undefined,
    });

    expect(prompt).toContain("city: undefined");
  });
});

describe("systemPrompt", () => {
  it("omits the artifacts prompt when tools are unsupported", () => {
    const prompt = systemPrompt({ requestHints, supportsTools: false });

    expect(prompt).toContain(regularPrompt);
    expect(prompt).toContain("city: San Francisco");
    expect(prompt).not.toContain(artifactsPrompt);
  });

  it("appends the artifacts prompt when tools are supported", () => {
    const prompt = systemPrompt({ requestHints, supportsTools: true });

    expect(prompt).toContain(regularPrompt);
    expect(prompt).toContain(artifactsPrompt);
    expect(prompt.indexOf(artifactsPrompt)).toBeGreaterThan(
      prompt.indexOf(regularPrompt)
    );
  });
});

describe("updateDocumentPrompt", () => {
  it.each([
    ["code", "script"],
    ["sheet", "spreadsheet"],
    ["text", "document"],
  ])("describes %s artifacts as a %s", (kind, mediaType) => {
    const prompt = updateDocumentPrompt("content", kind as ArtifactKind);

    expect(prompt).toContain(`Rewrite the following ${mediaType}`);
    expect(prompt).toContain("content");
  });

  it("handles missing content", () => {
    expect(updateDocumentPrompt(null, "text")).toContain("null");
  });
});
