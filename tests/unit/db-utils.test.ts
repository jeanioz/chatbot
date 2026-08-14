import { compareSync } from "bcrypt-ts";
import { describe, expect, it } from "vitest";
import { generateDummyPassword, generateHashedPassword } from "@/lib/db/utils";

describe("generateHashedPassword", () => {
  it("produces a bcrypt hash that verifies against the password", () => {
    const hash = generateHashedPassword("correct horse battery staple");

    expect(hash).toMatch(/^\$2[aby]\$10\$/);
    expect(compareSync("correct horse battery staple", hash)).toBe(true);
    expect(compareSync("wrong password", hash)).toBe(false);
  });

  it("salts each hash so equal passwords hash differently", () => {
    expect(generateHashedPassword("same")).not.toBe(
      generateHashedPassword("same")
    );
  });
});

describe("generateDummyPassword", () => {
  it("returns a hash of a random password", () => {
    const hash = generateDummyPassword();

    expect(hash).toMatch(/^\$2[aby]\$10\$/);
    expect(hash).not.toBe(generateDummyPassword());
  });
});
