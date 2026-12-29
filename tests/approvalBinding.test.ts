import { describe, expect, it } from "vitest";
import {
  APPROVAL_TTL_MS,
  approvalExpiry,
  validateApprovalBinding,
} from "../src/approvals/approval.binding";
import type { ApprovalDecision } from "../src/approvals/approval.types";

function decision(overrides: Partial<ApprovalDecision> = {}): ApprovalDecision {
  return {
    requestId: "appr-test-1",
    decidedAt: new Date().toISOString(),
    planId: "plan-1",
    policyHash: "policy-hash-1",
    expiresAt: approvalExpiry(),
    routing: "auto_approved",
    approved: true,
    reason: "test",
    approvedBy: "auto_policy",
    ...overrides,
  };
}

describe("approval binding", () => {
  it("accepts a fresh approval bound to the same plan and policy", () => {
    const res = validateApprovalBinding({
      planId: "plan-1",
      policyHash: "policy-hash-1",
      decision: decision(),
    });
    expect(res.ok).toBe(true);
  });

  it("rejects unapproved, mismatched or forged approvals", () => {
    expect(
      validateApprovalBinding({
        planId: "plan-1",
        policyHash: "policy-hash-1",
        decision: decision({ approved: false }),
      }).ok,
    ).toBe(false);
    expect(
      validateApprovalBinding({
        planId: "plan-2",
        policyHash: "policy-hash-1",
        decision: decision(),
      }).ok,
    ).toBe(false);
    expect(
      validateApprovalBinding({
        planId: "plan-1",
        policyHash: "policy-hash-2",
        decision: decision(),
      }).ok,
    ).toBe(false);
    expect(
      validateApprovalBinding({
        planId: "plan-1",
        policyHash: "policy-hash-1",
        decision: decision({ requestId: "" }),
      }).ok,
    ).toBe(false);
  });

  it("rejects expired and already consumed approvals", () => {
    const now = Date.now();
    const expired = decision({ expiresAt: approvalExpiry(now - APPROVAL_TTL_MS * 2) });
    expect(
      validateApprovalBinding({
        planId: "plan-1",
        policyHash: "policy-hash-1",
        decision: expired,
        now,
      }).ok,
    ).toBe(false);

    const consumed = decision({ consumedAt: new Date(now).toISOString() });
    expect(
      validateApprovalBinding({
        planId: "plan-1",
        policyHash: "policy-hash-1",
        decision: consumed,
        now,
      }).ok,
    ).toBe(false);
  });
});
