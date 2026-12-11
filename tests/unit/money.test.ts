import { describe, expect, it } from "vitest";
import { parseMinor } from "@/lib/money";

describe("parseMinor (no floating point)", () => {
  it.each([["150", 15000], ["150,5", 15050], ["150.50", 15050], ["1 250,75", 125075], ["0,01", 1], ["1.250,75", 125075], ["99 ₼", 9900]])("%s -> %i", (i, o) => {
    expect(parseMinor(i)).toBe(o);
  });
  it.each(["", "abc", "1,234", "-5", "1.2.3", "12,345"])("rejects %s", (i) => expect(parseMinor(i)).toBeNull());
  it("is exact where floats are not (0.1 + 0.2)", () => expect(parseMinor("0,30")).toBe(30));
});
