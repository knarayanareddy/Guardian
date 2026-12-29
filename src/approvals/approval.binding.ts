import type { ApprovalDecision } from "./approval.types";

/** Approval decisions are single-use and short-lived. */
export const APPROVAL_TTL_MS = 10 * 60_000;

export interface ApprovalDecisionBinding {
  planId: string;
  policyHash: string;
  expiresAt: string;
}

export function approvalExpiry(now: number = Date.now()): string {
  return new Date(now + APPROVAL_TTL_MS).toISOString();
}

export interface ApprovalBindingCheck {
  ok: boolean;
  reason?: string;
}

/**
 * Verify that an approval decision is actually bound to this exact plan and
 * policy, has not expired, and has not already been consumed.
 */
export function validateApprovalBinding(params: {
  planId: string;
  policyHash: string;
  decision: ApprovalDecision;
  now?: number;
}): ApprovalBindingCheck {
  const { planId, policyHash, decision } = params;
  const now = params.now ?? Date.now();

  if (!decision || decision.approved !== true) {
    return { ok: false, reason: "Approval decision is not approved" };
  }
  if (typeof decision.requestId !== "string" || decision.requestId.trim() === "") {
    return { ok: false, reason: "Approval decision has no requestId" };
  }
  if (decision.planId !== planId) {
    return {
      ok: false,
      reason: `Approval is bound to plan ${decision.planId || "(missing)"}, not ${planId}`,
    };
  }
  if (decision.policyHash !== policyHash) {
    return { ok: false, reason: "Approval was issued for a different policy hash" };
  }
  const expiresAt = Date.parse(decision.expiresAt ?? "");
  if (!Number.isFinite(expiresAt)) {
    return { ok: false, reason: "Approval has no valid expiry timestamp" };
  }
  if (expiresAt <= now) {
    return { ok: false, reason: "Approval has expired" };
  }
  if (decision.consumedAt) {
    return { ok: false, reason: "Approval has already been consumed" };
  }
  return { ok: true };
}
