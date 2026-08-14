import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock("redis", () => ({ createClient }));
vi.mock("@/lib/constants", () => ({ isProductionEnvironment: true }));

type MultiResult = { exec: () => Promise<unknown[]> };

function createRedisMock({
  count,
  isReady = true,
  failing = false,
}: {
  count?: number;
  isReady?: boolean;
  failing?: boolean;
}) {
  const multi: MultiResult & { expire: unknown; incr: unknown } = {
    exec: () =>
      failing
        ? Promise.reject(new Error("redis down"))
        : Promise.resolve([count]),
    expire: () => multi,
    incr: () => multi,
  };

  return {
    connect: () => Promise.resolve(),
    isReady,
    multi: () => multi,
    on: () => undefined,
  };
}

async function importCheckIpRateLimit() {
  const { checkIpRateLimit } = await import("@/lib/ratelimit");
  return checkIpRateLimit;
}

beforeEach(() => {
  vi.resetModules();
  createClient.mockReset();
  process.env.REDIS_URL = "redis://localhost:6379";
});

describe("checkIpRateLimit", () => {
  it("does nothing without an ip", async () => {
    const checkIpRateLimit = await importCheckIpRateLimit();

    await expect(checkIpRateLimit(undefined)).resolves.toBeUndefined();
    expect(createClient).not.toHaveBeenCalled();
  });

  it("does nothing when redis is not configured", async () => {
    process.env.REDIS_URL = "";
    const checkIpRateLimit = await importCheckIpRateLimit();

    await expect(checkIpRateLimit("1.2.3.4")).resolves.toBeUndefined();
    expect(createClient).not.toHaveBeenCalled();
  });

  it("does nothing when the redis client is not ready", async () => {
    createClient.mockReturnValue(createRedisMock({ isReady: false }));
    const checkIpRateLimit = await importCheckIpRateLimit();

    await expect(checkIpRateLimit("1.2.3.4")).resolves.toBeUndefined();
  });

  it("allows requests below the limit", async () => {
    createClient.mockReturnValue(createRedisMock({ count: 10 }));
    const checkIpRateLimit = await importCheckIpRateLimit();

    await expect(checkIpRateLimit("1.2.3.4")).resolves.toBeUndefined();
  });

  it("throws a rate limit error above the limit", async () => {
    createClient.mockReturnValue(createRedisMock({ count: 11 }));
    const checkIpRateLimit = await importCheckIpRateLimit();

    await expect(checkIpRateLimit("1.2.3.4")).rejects.toMatchObject({
      statusCode: 429,
      surface: "chat",
      type: "rate_limit",
    });
  });

  it("reuses a single redis client across calls", async () => {
    createClient.mockReturnValue(createRedisMock({ count: 1 }));
    const checkIpRateLimit = await importCheckIpRateLimit();

    await checkIpRateLimit("1.2.3.4");
    await checkIpRateLimit("1.2.3.4");

    expect(createClient).toHaveBeenCalledTimes(1);
  });

  it("swallows redis failures so chatting is not blocked", async () => {
    createClient.mockReturnValue(createRedisMock({ failing: true }));
    const checkIpRateLimit = await importCheckIpRateLimit();

    await expect(checkIpRateLimit("1.2.3.4")).resolves.toBeUndefined();
  });
});

describe("checkIpRateLimit outside production", () => {
  it("skips the rate limit entirely", async () => {
    vi.doMock("@/lib/constants", () => ({ isProductionEnvironment: false }));
    vi.resetModules();
    const checkIpRateLimit = await importCheckIpRateLimit();

    await expect(checkIpRateLimit("1.2.3.4")).resolves.toBeUndefined();
    expect(createClient).not.toHaveBeenCalled();
    vi.doUnmock("@/lib/constants");
  });
});
