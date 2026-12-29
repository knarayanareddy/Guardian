import { describe, expect, it } from "vitest";
import { checkNetworkSafety } from "../src/execute/execute.guard";

describe("Guardian network safety", () => {
  it("allows devnet with a devnet/default RPC", () => {
    expect(checkNetworkSafety("devnet", "https://api.devnet.solana.com").ok).toBe(true);
  });

  it("rejects testnet and mainnet by default", () => {
    expect(checkNetworkSafety("testnet", "https://api.testnet.solana.com").ok).toBe(false);
    expect(checkNetworkSafety("mainnet-beta", "https://api.mainnet-beta.solana.com").ok).toBe(false);
  });

  it("rejects a mainnet/testnet RPC URL when the configured network says devnet", () => {
    expect(checkNetworkSafety("devnet", "https://api.mainnet-beta.solana.com").ok).toBe(false);
    expect(checkNetworkSafety("devnet", "https://api.testnet.solana.com").ok).toBe(false);
  });

  it("allows non-devnet only with an explicit opt-in", () => {
    expect(checkNetworkSafety("mainnet-beta", "https://api.mainnet-beta.solana.com", true).ok).toBe(true);
    expect(checkNetworkSafety("testnet", "https://api.testnet.solana.com", true).ok).toBe(true);
  });

  it("rejects an invalid RPC URL", () => {
    expect(checkNetworkSafety("devnet", "not-a-url").ok).toBe(false);
  });
});
