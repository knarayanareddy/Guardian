import * as fs from "fs";
import * as path from "path";
import { loadConfig } from "../config/loadConfig";
import type { ReceiptRecord } from "../receipts/receipt.schema";
import { hashMarkdown } from "./wiki.hash";
import { logger } from "../utils/logger";

export interface WikiWriteResult {
  receiptWikiPath: string;
  runWikiPath?: string;
  receiptWikiHash: string;
}

function ensureDir(p: string): void {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

/** Escape text inserted into generated Markdown (prevents HTML/link injection). */
export function escapeMarkdown(value: unknown): string {
  return String(value ?? "")
    .replace(/\r?\n/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/([`*_{}\[\]|])/g, "\\$1");
}

/** Safe inline-code span: no backticks or newlines can break out. */
function inlineCode(value: unknown): string {
  const cleaned = String(value ?? "")
    .replace(/\r?\n/g, " ")
    .replace(/`/g, "'")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `\`${cleaned}\``;
}

/** Reject traversal/control characters in IDs used as file names. */
function safeFileId(id: string, label: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(id) || id.includes("..")) {
    throw new Error(`Unsafe ${label} for wiki path: ${id}`);
  }
  return id;
}

function receiptWikiPath(receiptHash: string): string {
  const config = loadConfig();
  return path.join(config.wikiDir, "receipts", `${safeFileId(receiptHash, "receiptHash")}.md`);
}

function runWikiPath(runId: string): string {
  const config = loadConfig();
  return path.join(config.wikiDir, "runs", `${safeFileId(runId, "runId")}.md`);
}

function indexPath(): string {
  const config = loadConfig();
  return path.join(config.wikiDir, "INDEX.md");
}

function policyLinkPath(): string {
  const config = loadConfig();
  return path.join(config.wikiDir, "policies", "current.md");
}

/**
 * Render a receipt into a human-readable markdown page.
 */
export function renderReceiptMarkdown(params: {
  receiptHash: string;
  record: ReceiptRecord;
  runId?: string;
}): string {
  const { receiptHash, record, runId } = params;
  const p = record.payload;
  const a = record.anchor;

  const lines: string[] = [];

  lines.push(`# Receipt ${escapeMarkdown(receiptHash)}`);
  lines.push("");
  lines.push(`- **Created:** ${escapeMarkdown(p.createdAt)}`);
  lines.push(`- **Network:** ${escapeMarkdown(p.network)}`);
  lines.push(`- **Agent wallet:** ${inlineCode(p.agentWallet)}`);
  if (runId) lines.push(`- **Run ID:** ${inlineCode(runId)}`);
  lines.push(`- **Policy hash:** ${inlineCode(p.policyHash)}`);
  lines.push(`- **Policy status at plan:** **${escapeMarkdown(p.policyDecisionStatus)}**`);
  lines.push(`- **Spent today at plan time:** ${(p.todaySpentLamportsAtPlan / 1e9).toFixed(6)} SOL`);
  lines.push("");

  lines.push(`## Plan`);
  lines.push(`- **Plan ID:** ${inlineCode(p.plan.planId)}`);
  lines.push(`- **Label:** ${escapeMarkdown(p.plan.label)}`);
  lines.push(`- **Action type:** **${escapeMarkdown(p.plan.actionType)}**`);
  lines.push(`- **Confidence:** ${(p.plan.confidence * 100).toFixed(0)}%`);
  lines.push(`- **Trigger reason:** ${inlineCode(p.plan.triggerReason)}`);
  if (p.plan.receiptTags?.length) {
    lines.push(`- **Tags:** ${p.plan.receiptTags.map((t) => inlineCode(`#${t}`)).join(" ")}`);
  }
  lines.push("");

  if (p.plan.actionType === "swap" && p.plan.swapParams) {
    lines.push(`### Swap params`);
    lines.push(`- fromMint: ${inlineCode(p.plan.swapParams.fromMint)}`);
    lines.push(`- toMint: ${inlineCode(p.plan.swapParams.toMint)}`);
    lines.push(`- inputAmount: ${(p.plan.swapParams.inputAmountLamports / 1e9).toFixed(6)} SOL (${p.plan.swapParams.inputAmountLamports} lamports)`);
    lines.push(`- slippage: ${p.plan.swapParams.slippageBps} bps (${(p.plan.swapParams.slippageBps / 100).toFixed(2)}%)`);
    lines.push("");
  }

  if (p.plan.actionType === "transfer" && p.plan.transferParams) {
    lines.push(`### Transfer params`);
    lines.push(`- mint: ${inlineCode(p.plan.transferParams.mint)}`);
    lines.push(`- destination: ${inlineCode(p.plan.transferParams.destinationAddress)}`);
    lines.push(`- amount: ${(p.plan.transferParams.amountLamports / 1e9).toFixed(6)} SOL (${p.plan.transferParams.amountLamports} lamports)`);
    lines.push("");
  }

  lines.push(`## Approval`);
  lines.push(`- **Approval request ID:** ${inlineCode(p.approval.approvalRequestId)}`);
  lines.push(`- **Approved by:** ${inlineCode(p.approval.approvedBy)}`);
  lines.push(`- **Decided at:** ${escapeMarkdown(p.approval.decidedAt)}`);
  lines.push(`- **Reason:** ${escapeMarkdown(p.approval.reason)}`);
  lines.push("");

  lines.push(`## Execution`);
  lines.push(`- **Action tx:** ${inlineCode(p.execution.actionTxSignature)}`);
  lines.push(`- **Confirmed at:** ${escapeMarkdown(p.execution.confirmedAt)}`);
  lines.push(`- **Lamports spent:** ${(p.execution.lamportsSpent / 1e9).toFixed(6)} SOL (${p.execution.lamportsSpent} lamports)`);
  lines.push(`- **Explorer:** ${escapeMarkdown(p.execution.explorerUrl)}`);
  lines.push(`- **Solscan:** ${escapeMarkdown(p.execution.solscanUrl)}`);
  lines.push("");

  lines.push(`## On-chain receipt anchor (SPL Memo)`);
  if (!a) {
    lines.push(`- **Anchor:** (missing)`);
  } else {
    lines.push(`- **Memo tx:** ${inlineCode(a.anchorTxSignature)}`);
    lines.push(`- **Memo:** ${inlineCode(a.memo)}`);
    lines.push(`- **Explorer:** ${escapeMarkdown(a.explorerUrl)}`);
    lines.push(`- **Solscan:** ${escapeMarkdown(a.solscanUrl)}`);
  }
  lines.push("");

  lines.push(`## Snapshots`);
  lines.push(`### Pre-snapshot`);
  lines.push(`- snapshotId: ${inlineCode(p.preSnapshot.snapshotId)}`);
  lines.push(`- timestamp: ${escapeMarkdown(p.preSnapshot.timestamp)}`);
  lines.push(`- SOL: ${(p.preSnapshot.solBalance).toFixed(6)} (${p.preSnapshot.solLamports} lamports)`);
  lines.push(`- est. USD: $${p.preSnapshot.estimatedPortfolioUsd.toFixed(2)}`);
  lines.push("");

  if (p.postSnapshot) {
    lines.push(`### Post-snapshot`);
    lines.push(`- snapshotId: ${inlineCode(p.postSnapshot.snapshotId)}`);
    lines.push(`- timestamp: ${escapeMarkdown(p.postSnapshot.timestamp)}`);
    lines.push(`- SOL: ${(p.postSnapshot.solBalance).toFixed(6)} (${p.postSnapshot.solLamports} lamports)`);
    lines.push(`- est. USD: $${p.postSnapshot.estimatedPortfolioUsd.toFixed(2)}`);
    lines.push("");
  } else {
    lines.push(`### Post-snapshot`);
    lines.push(`- (not recorded)`);
    lines.push("");
  }

  // Include payload for forensic auditing (still human-readable)
  lines.push(`## Receipt payload (verifiable)`);
  lines.push(`This exact JSON payload is what was hashed into ${inlineCode(receiptHash)} and anchored on-chain.`);
  lines.push("");
  const payloadJson = JSON.stringify(record.payload, null, 2);
  const longestRun = Math.max(0, ...(payloadJson.match(/`+/g) ?? []).map((m) => m.length));
  const fence = "`".repeat(Math.max(3, longestRun + 1));
  lines.push(`${fence}json`);
  lines.push(payloadJson);
  lines.push(fence);
  lines.push("");

  lines.push(`---`);
  lines.push(`- Wiki page hash (sha256 of markdown) will be computed locally at write time.`);
  lines.push(`- Policy page: ${path.relative(path.dirname(receiptWikiPath(receiptHash)), policyLinkPath()).replace(/\\/g, "/")}`);

  return lines.join("\n");
}

/**
 * Ensure wiki INDEX.md contains a link to this receipt.
 * Idempotent: will not add duplicates.
 */
function upsertIndexReceiptLink(receiptHash: string): void {
  const p = indexPath();
  ensureDir(path.dirname(p));

  const linkLine = `- [receipt ${receiptHash}](receipts/${receiptHash}.md)`;
  if (!fs.existsSync(p)) {
    fs.writeFileSync(p, `# Guardian Wiki\n\n## Receipts\n\n${linkLine}\n`, "utf8");
    return;
  }

  const raw = fs.readFileSync(p, "utf8");
  if (raw.includes(`(receipts/${receiptHash}.md)`) || raw.includes(linkLine)) return;

  // Add a Receipts section if missing
  let updated = raw;
  if (!updated.includes("## Receipts")) {
    updated += `\n\n## Receipts\n`;
  }
  updated += `\n${linkLine}\n`;

  fs.writeFileSync(p, updated, "utf8");
}

/**
 * Write or update a run rollup file.
 * Appends a receipt link (idempotent per receiptHash).
 */
function upsertRunRollup(runId: string, receiptHash: string, createdAt: string): string {
  const p = runWikiPath(runId);
  ensureDir(path.dirname(p));

  const linkLine = `- [receipt ${receiptHash}](../receipts/${receiptHash}.md)`;
  const header = `# Run ${runId}\n\n- **Created:** ${createdAt}\n\n## Receipts\n`;

  if (!fs.existsSync(p)) {
    fs.writeFileSync(p, header + `${linkLine}\n`, "utf8");
    return p;
  }

  const raw = fs.readFileSync(p, "utf8");
  if (raw.includes(linkLine)) return p;

  let updated = raw;
  if (!updated.includes("## Receipts")) {
    updated += `\n\n## Receipts\n`;
  }
  updated += `\n${linkLine}\n`;

  fs.writeFileSync(p, updated, "utf8");
  return p;
}

/**
 * Main entry point: write receipt wiki page, update INDEX, optionally update run rollup.
 */
export function writeWikiForReceipt(params: {
  receiptHash: string;
  record: ReceiptRecord;
  runId?: string;
}): WikiWriteResult {
  const config = loadConfig();
  ensureDir(config.wikiDir);
  ensureDir(path.join(config.wikiDir, "receipts"));
  ensureDir(path.join(config.wikiDir, "runs"));
  ensureDir(path.join(config.wikiDir, "policies"));

  const md = renderReceiptMarkdown(params);
  const mdHash = hashMarkdown(md);

  const receiptPath = receiptWikiPath(params.receiptHash);
  fs.writeFileSync(receiptPath, md, "utf8");
  logger.success(`Wiki receipt written: ${receiptPath}`);
  logger.info(`Wiki receipt hash: ${mdHash}`);

  upsertIndexReceiptLink(params.receiptHash);

  let runPath: string | undefined;
  if (params.runId) {
    runPath = upsertRunRollup(params.runId, params.receiptHash, params.record.payload.createdAt);
    logger.success(`Wiki run rollup updated: ${runPath}`);
  }

  return {
    receiptWikiPath: receiptPath,
    runWikiPath: runPath,
    receiptWikiHash: mdHash,
  };
}
