import { afterEach, describe, expect, it, vi } from "vitest";
import {
  allowedModelIds,
  chatModels,
  DEFAULT_CHAT_MODEL,
  getActiveModels,
  getAllGatewayModels,
  getCapabilities,
  getModelAvailability,
  modelsByProvider,
} from "@/lib/ai/models";

function jsonResponse(body: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(body), init);
}

function endpointsResponse(endpoints: unknown[], architecture?: unknown) {
  return jsonResponse({ data: { architecture, endpoints } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("model catalog", () => {
  it("exposes the default chat model", () => {
    expect(allowedModelIds.has(DEFAULT_CHAT_MODEL)).toBe(true);
  });

  it("has unique model ids", () => {
    expect(allowedModelIds.size).toBe(chatModels.length);
  });

  it("groups every model under its provider", () => {
    const grouped = Object.values(modelsByProvider).flat();

    expect(grouped).toHaveLength(chatModels.length);
    for (const [provider, models] of Object.entries(modelsByProvider)) {
      expect(models.every((model) => model.provider === provider)).toBe(true);
    }
  });

  it("returns the chat models as the active models", () => {
    expect(getActiveModels()).toEqual(chatModels);
  });
});

describe("getCapabilities", () => {
  it("derives capabilities from gateway endpoints and modalities", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          endpointsResponse(
            [
              { supported_parameters: ["tools"] },
              { supported_parameters: ["reasoning"] },
            ],
            { input_modalities: ["text", "image"] }
          )
        )
      )
    );

    const capabilities = await getCapabilities();

    expect(Object.keys(capabilities)).toEqual(
      chatModels.map((model) => model.id)
    );
    expect(capabilities[DEFAULT_CHAT_MODEL]).toEqual({
      reasoning: true,
      tools: true,
      vision: true,
    });
  });

  it("reports no capabilities when the gateway responds with an error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse({}, { status: 500 })))
    );

    const capabilities = await getCapabilities();

    expect(capabilities[DEFAULT_CHAT_MODEL]).toEqual({
      reasoning: false,
      tools: false,
      vision: false,
    });
  });

  it("reports no capabilities when the request throws", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    const capabilities = await getCapabilities();

    expect(capabilities[DEFAULT_CHAT_MODEL]).toEqual({
      reasoning: false,
      tools: false,
      vision: false,
    });
  });
});

describe("getAllGatewayModels", () => {
  it("keeps only language models and maps tags to capabilities", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          data: [
            {
              id: "acme/model-a",
              name: "Model A",
              tags: ["reasoning", "tool-use", "vision"],
              type: "language",
            },
            { id: "acme/embed", name: "Embed", type: "embedding" },
            { id: "other/model-b", name: "Model B", type: "language" },
          ],
        })
      )
    );

    const models = await getAllGatewayModels();

    expect(models).toEqual([
      {
        capabilities: { reasoning: true, tools: true, vision: true },
        description: "",
        id: "acme/model-a",
        name: "Model A",
        provider: "acme",
      },
      {
        capabilities: { reasoning: false, tools: false, vision: false },
        description: "",
        id: "other/model-b",
        name: "Model B",
        provider: "other",
      },
    ]);
  });

  it("returns an empty list on an error response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({}, { status: 401 }))
    );

    await expect(getAllGatewayModels()).resolves.toEqual([]);
  });

  it("returns an empty list when the request throws", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await expect(getAllGatewayModels()).resolves.toEqual([]);
  });
});

describe("getModelAvailability", () => {
  it("is unknown for an unknown model without calling the gateway", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(getModelAvailability("nope/nope")).resolves.toBe("unknown");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is healthy when every endpoint is within thresholds", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        endpointsResponse([
          {
            latency_last_1h: { p50: 500, p95: 1200 },
            status: 0,
            uptime_last_1h: 99.9,
            uptime_last_15m: 100,
          },
        ])
      )
    );

    await expect(getModelAvailability(DEFAULT_CHAT_MODEL)).resolves.toBe(
      "healthy"
    );
  });

  it.each([
    ["a non-zero status", { status: 2 }],
    ["low 15m uptime", { uptime_last_15m: 90 }],
    ["low 1h uptime", { uptime_last_1h: 98.5 }],
    ["a slow p50", { latency_last_1h: { p50: 20_000 } }],
    ["a slow p95", { latency_last_1h: { p95: 40_000 } }],
  ])("is impacted for %s", async (_label, endpoint) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(endpointsResponse([endpoint]))
    );

    await expect(getModelAvailability(DEFAULT_CHAT_MODEL)).resolves.toBe(
      "impacted"
    );
  });

  it("is unknown when there are no endpoints", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(endpointsResponse([])));

    await expect(getModelAvailability(DEFAULT_CHAT_MODEL)).resolves.toBe(
      "unknown"
    );
  });

  it("is unknown on an error response or a thrown request", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({}, { status: 503 }))
    );
    await expect(getModelAvailability(DEFAULT_CHAT_MODEL)).resolves.toBe(
      "unknown"
    );

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(getModelAvailability(DEFAULT_CHAT_MODEL)).resolves.toBe(
      "unknown"
    );
  });
});
