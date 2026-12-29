import { describe, expect, it } from "vitest";
import { PolicySchema } from "../src/policy/policy.schema";
import { isDestinationAllowed, isMintAllowed } from "../src/policy/policy.engine";
import { WSOL_MINT } from "../src/solana/addresses";

function policy(overrides: Record<string, unknown> = {}) {
  return PolicySchema.parse({ version: 1, ...overrides });
}

describe("policy deny-by-default allowlists", () => {
  const wsol = WSOL_MINT.toBase58();

  it("denies empty allowedMints by default and allows with explicit allowAnyMint", () => {
    expect(isMintAllowed(wsol, policy()).allowed).toBe(false);
    expect(isMintAllowed(wsol, policy({ allowAnyMint: true })).allowed).toBe(true);
  });

  it("requires membership when allowedMints is non-empty and normalizes SOL/WSOL", () => {
    const p = policy({ allowedMints: [wsol] });
    expect(isMintAllowed("SOL", p).allowed).toBe(true);
    expect(isMintAllowed(wsol, p).allowed).toBe(true);
    expect(isMintAllowed("11111111111111111111111111111111", p).allowed).toBe(false);
  });

  it("denyMints overrides allowlists and empty mints are always denied", () => {
    const p = policy({ allowAnyMint: true, denyMints: [wsol] });
    expect(isMintAllowed(wsol, p).allowed).toBe(false);
    expect(isMintAllowed("", p).allowed).toBe(false);
  });

  it("denies empty allowedDestinations by default and allows with explicit allowAnyDestination", () => {
    expect(isDestinationAllowed("dest-1", policy()).allowed).toBe(false);
    expect(isDestinationAllowed("dest-1", policy({ allowAnyDestination: true })).allowed).toBe(true);
    expect(isDestinationAllowed("", policy({ allowAnyDestination: true })).allowed).toBe(false);
  });

  it("requires membership when allowedDestinations is non-empty", () => {
    const p = policy({ allowedDestinations: ["dest-ok"] });
    expect(isDestinationAllowed("dest-ok", p).allowed).toBe(true);
    expect(isDestinationAllowed("dest-other", p).allowed).toBe(false);
  });
});
