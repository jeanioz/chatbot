import { afterEach, describe, expect, it, vi } from "vitest";
import type { z } from "zod";
import { getWeather } from "@/lib/ai/tools/get-weather";

type WeatherInput = {
  city?: string;
  latitude?: number;
  longitude?: number;
};

const inputSchema = getWeather.inputSchema as unknown as z.ZodType<
  WeatherInput,
  unknown
>;

function jsonResponse(body: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(body), init);
}

function execute(input: WeatherInput) {
  const run = getWeather.execute as unknown as (
    toolInput: WeatherInput
  ) => Promise<Record<string, unknown>>;

  return run(input);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getWeather input schema", () => {
  it("accepts a city only, coordinates only, and nothing at all", () => {
    expect(inputSchema.safeParse({ city: "Paris" }).success).toBe(true);
    expect(inputSchema.safeParse({ latitude: 1, longitude: 2 }).success).toBe(
      true
    );
    expect(inputSchema.safeParse({}).success).toBe(true);
  });

  it("rejects non-numeric coordinates", () => {
    expect(inputSchema.safeParse({ latitude: "north" }).success).toBe(false);
  });
});

describe("getWeather execute", () => {
  it("errors when neither a city nor full coordinates are given", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(execute({})).resolves.toEqual({
      error:
        "Please provide either a city name or both latitude and longitude coordinates.",
    });
    await expect(execute({ latitude: 10 })).resolves.toMatchObject({
      error: expect.stringContaining("either a city name"),
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetches the forecast for explicit coordinates", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ current: { temperature_2m: 12 } }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await execute({ latitude: 37.77, longitude: -122.41 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain(
      "latitude=37.77&longitude=-122.41"
    );
    expect(result).toEqual({ current: { temperature_2m: 12 } });
  });

  it("geocodes a city, then fetches its forecast and labels it", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ results: [{ latitude: 48.85, longitude: 2.35 }] })
      )
      .mockResolvedValueOnce(jsonResponse({ current: { temperature_2m: 8 } }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await execute({ city: "Paris" });

    expect(fetchMock.mock.calls[0][0]).toContain("name=Paris");
    expect(fetchMock.mock.calls[1][0]).toContain(
      "latitude=48.85&longitude=2.35"
    );
    expect(result).toEqual({
      cityName: "Paris",
      current: { temperature_2m: 8 },
    });
  });

  it("errors when the city cannot be geocoded", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ results: [] }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(execute({ city: "Atlantis" })).resolves.toEqual({
      error:
        'Could not find coordinates for "Atlantis". Please check the city name.',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("errors when geocoding responds with an error status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({}, { status: 500 }))
    );

    await expect(execute({ city: "Paris" })).resolves.toMatchObject({
      error: expect.stringContaining("Could not find coordinates"),
    });
  });

  it("errors when geocoding throws", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await expect(execute({ city: "Paris" })).resolves.toMatchObject({
      error: expect.stringContaining("Could not find coordinates"),
    });
  });
});
