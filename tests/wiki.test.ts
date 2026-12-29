import { describe, expect, it } from "vitest";
import { escapeMarkdown, renderReceiptMarkdown } from "../src/wiki/wiki.write";
import type { ReceiptRecord } from "../src/receipts/receipt.schema";

function recordWith(overrides: Record<string, unknown> = {}): ReceiptRecord {
  return {
    payload: {
      createdAt: "2026-12-29T00:00:00.000Z",
      network: "devnet",
      agentWallet: "wallet-`<script>alert(1)</script>",
      policyHash: "abc123",
      policyDecisionStatus: "ALLOWED",
      todaySpentLamportsAtPlan: 0,
      plan: {
        planId: "plan-1",
        label: "Safe <img src=x onerror=alert(1)> [click](javascript:alert(1))",
        actionType: "transfer",
        confidence: 0.9,
        triggerReason: "drawdown\n# Fake heading `code`",
        receiptTags: ["tag<script>"],
        swapParams: null,
        transferParams: {
          mint: "SOL",
          destinationAddress: "dest-`tick`",
          amountLamports: 1_000_000,
        },
      },
      approval: {
        approvalRequestId: "appr-1",
        approvedBy: "human_cli",
        decidedAt: "2026-12-29T00:00:00.000Z",
        reason: "Approved <b>yes</b> [link](https://evil.example)",
      },
      execution: {
        actionTxSignature: "sig-1",
        confirmedAt: "2026-12-29T00:00:01.000Z",
        lamportsSpent: 1_000_000,
        explorerUrl: "https://explorer.solana.com/tx/sig-1",
        solscanUrl: "https://solscan.io/tx/sig-1",
      },
      preSnapshot: {
        snapshotId: "snap-1",
        timestamp: "2026-12-29T00:00:00.000Z",
        solLamports: 1_000_000_000,
        solBalance: 1,
        estimatedPortfolioUsd: 100,
      },
      postSnapshot: null,
      ...overrides,
    },
    anchor: {
      anchorTxSignature: "anchor-sig",
      memo: "guardian:receipt:abc123",
      explorerUrl: "https://explorer.solana.com/tx/anchor-sig",
      solscanUrl: "https://solscan.io/tx/anchor-sig",
    },
  } as unknown as ReceiptRecord;
}

describe("wiki markdown safety", () => {
  it("escapes raw HTML and Markdown metacharacters", () => {
    const escaped = escapeMarkdown("<script>alert(1)</script> **[x](javascript:alert(1))**");
    expect(escaped).not.toContain("<script>");
    expect(escaped).not.toContain("**");
    expect(escaped).toContain("&lt;script&gt;");
  });

  it("does not emit injected HTML or break out of inline code", () => {
    const md = renderReceiptMarkdown({
      receiptHash: "sha256-receipt",
      record: recordWith(),
      runId: "run-1",
    });
    const head = md.split("## Receipt payload")[0];
    expect(head).not.toContain("<script>");
    expect(head).not.toContain("<img");
    expect(head).not.toContain("<b>");
    expect(head).not.toContain("[click](javascript:"); // link syntax is escaped
    expect(head).not.toMatch(/^# Fake heading/m);
    expect(head).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(head).toContain("&lt;b&gt;yes&lt;/b&gt;");
    // The exact JSON payload is fenced, so raw payload text cannot inject HTML.
    expect(md).toContain("## Receipt payload (verifiable)");
  });
});
