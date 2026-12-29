import { NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const POLICY_PATH = path.resolve(process.cwd(), '../data/policy.json');
const MAX_BODY_BYTES = 64 * 1024;

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function isStringArray(value: unknown, maxItems: number): value is string[] {
  return Array.isArray(value) && value.length <= maxItems && value.every((v) => typeof v === 'string');
}

function isValidMintArray(value: unknown): value is string[] {
  return isStringArray(value, 100) && value.every((v) => BASE58_RE.test(v));
}

function isValidDestinationArray(value: unknown): value is string[] {
  return isStringArray(value, 100) && value.every((v) => BASE58_RE.test(v));
}

function validatePolicy(input: unknown): { ok: true; policy: Record<string, unknown> } | { ok: false; error: string } {
  if (!isRecord(input)) return { ok: false, error: 'Policy must be a JSON object' };

  const allowedKeys = new Set([
    'version',
    'allowedMints',
    'denyMints',
    'maxSingleActionLamports',
    'dailySpendCapLamports',
    'maxSlippageBps',
    'allowedDestinations',
    'allowedActions',
    'drawdownTrigger',
    'requireApprovalIf',
  ]);
  const unknown = Object.keys(input).filter((k) => !allowedKeys.has(k));
  if (unknown.length > 0) return { ok: false, error: `Unknown policy fields: ${unknown.join(', ')}` };

  if (input.version !== undefined && input.version !== 1) {
    return { ok: false, error: 'Unsupported policy version' };
  }

  if (input.allowedMints !== undefined && !isValidMintArray(input.allowedMints)) {
    return { ok: false, error: 'allowedMints must be an array of valid Solana addresses' };
  }
  if (input.denyMints !== undefined && !isValidMintArray(input.denyMints)) {
    return { ok: false, error: 'denyMints must be an array of valid Solana addresses' };
  }
  if (input.allowedDestinations !== undefined && !isValidDestinationArray(input.allowedDestinations)) {
    return { ok: false, error: 'allowedDestinations must be an array of valid Solana addresses' };
  }
  if (input.allowedActions !== undefined) {
    if (
      !Array.isArray(input.allowedActions) ||
      input.allowedActions.length > 2 ||
      !input.allowedActions.every((a) => a === 'swap' || a === 'transfer')
    ) {
      return { ok: false, error: 'allowedActions may only contain swap and transfer' };
    }
  }

  if (!isIntInRange(input.maxSingleActionLamports, 1, 1_000_000_000_000_000)) {
    return { ok: false, error: 'maxSingleActionLamports must be a positive integer within bounds' };
  }
  if (!isIntInRange(input.dailySpendCapLamports, 1, 1_000_000_000_000_000)) {
    return { ok: false, error: 'dailySpendCapLamports must be a positive integer within bounds' };
  }
  if (input.maxSingleActionLamports > input.dailySpendCapLamports) {
    return { ok: false, error: 'maxSingleActionLamports cannot exceed dailySpendCapLamports' };
  }
  if (input.maxSlippageBps !== undefined && !isIntInRange(input.maxSlippageBps, 1, 10_000)) {
    return { ok: false, error: 'maxSlippageBps must be an integer between 1 and 10000' };
  }

  if (!isRecord(input.drawdownTrigger)) {
    return { ok: false, error: 'drawdownTrigger must be an object' };
  }
  const dd = input.drawdownTrigger;
  if (dd.enabled !== undefined && typeof dd.enabled !== 'boolean') {
    return { ok: false, error: 'drawdownTrigger.enabled must be a boolean' };
  }
  if (dd.windowMinutes !== undefined && !isIntInRange(dd.windowMinutes, 1, 1440)) {
    return { ok: false, error: 'drawdownTrigger.windowMinutes must be between 1 and 1440' };
  }
  if (dd.thresholdPct !== undefined && (typeof dd.thresholdPct !== 'number' || !Number.isFinite(dd.thresholdPct) || dd.thresholdPct < 0.1 || dd.thresholdPct > 99)) {
    return { ok: false, error: 'drawdownTrigger.thresholdPct must be between 0.1 and 99' };
  }
  if (dd.deRiskAction !== undefined && !['swap_to_usdc', 'transfer_to_safe', 'none'].includes(String(dd.deRiskAction))) {
    return { ok: false, error: 'drawdownTrigger.deRiskAction is invalid' };
  }
  if (dd.safeWalletAddress !== undefined && (typeof dd.safeWalletAddress !== 'string' || !BASE58_RE.test(dd.safeWalletAddress))) {
    return { ok: false, error: 'drawdownTrigger.safeWalletAddress must be a valid Solana address' };
  }

  if (input.requireApprovalIf !== undefined) {
    if (!isRecord(input.requireApprovalIf)) {
      return { ok: false, error: 'requireApprovalIf must be an object' };
    }
    const req = input.requireApprovalIf;
    if (req.overLamports !== undefined && !isIntInRange(req.overLamports, 1, 1_000_000_000_000_000)) {
      return { ok: false, error: 'requireApprovalIf.overLamports must be a positive integer within bounds' };
    }
    if (req.newMint !== undefined && typeof req.newMint !== 'boolean') {
      return { ok: false, error: 'requireApprovalIf.newMint must be a boolean' };
    }
    if (req.riskScoreAbove !== undefined && (typeof req.riskScoreAbove !== 'number' || !Number.isFinite(req.riskScoreAbove) || req.riskScoreAbove < 0 || req.riskScoreAbove > 1)) {
      return { ok: false, error: 'requireApprovalIf.riskScoreAbove must be between 0 and 1' };
    }
  }

  // Rebuild a clean object from known, validated fields only.
  const policy: Record<string, unknown> = {
    version: 1,
    allowedMints: input.allowedMints ?? [],
    denyMints: input.denyMints ?? [],
    maxSingleActionLamports: input.maxSingleActionLamports,
    dailySpendCapLamports: input.dailySpendCapLamports,
    maxSlippageBps: input.maxSlippageBps ?? 50,
    allowedDestinations: input.allowedDestinations ?? [],
    allowedActions: input.allowedActions ?? ['swap', 'transfer'],
    drawdownTrigger: {
      enabled: dd.enabled ?? true,
      windowMinutes: dd.windowMinutes ?? 30,
      thresholdPct: dd.thresholdPct ?? 7,
      deRiskAction: dd.deRiskAction ?? 'swap_to_usdc',
      ...(dd.safeWalletAddress !== undefined ? { safeWalletAddress: dd.safeWalletAddress } : {}),
    },
    requireApprovalIf: {
      ...(isRecord(input.requireApprovalIf) && input.requireApprovalIf.overLamports !== undefined
        ? { overLamports: input.requireApprovalIf.overLamports }
        : { overLamports: 100_000_000 }),
      ...(isRecord(input.requireApprovalIf) && input.requireApprovalIf.newMint !== undefined
        ? { newMint: input.requireApprovalIf.newMint }
        : { newMint: true }),
      ...(isRecord(input.requireApprovalIf) && input.requireApprovalIf.riskScoreAbove !== undefined
        ? { riskScoreAbove: input.requireApprovalIf.riskScoreAbove }
        : { riskScoreAbove: 0.7 }),
    },
  };
  return { ok: true, policy };
}

function constantTimeEquals(a: string, b: string): boolean {
  const left = createHash('sha256').update(a, 'utf8').digest();
  const right = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(left, right);
}

function authorizeMutation(request: Request): NextResponse | null {
  // Browser cross-site protection: require a same-origin Origin when present,
  // and a custom header that simple cross-site forms cannot set.
  const origin = request.headers.get('origin');
  if (origin) {
    let originHost = '';
    try {
      originHost = new URL(origin).host;
    } catch {
      return NextResponse.json({ error: 'Invalid Origin header' }, { status: 403 });
    }
    const host = request.headers.get('host');
    if (!host || originHost !== host) {
      return NextResponse.json({ error: 'Cross-origin request rejected' }, { status: 403 });
    }
  }
  if (request.headers.get('x-guardian-request') !== 'dashboard') {
    return NextResponse.json({ error: 'Missing request marker' }, { status: 403 });
  }

  const configuredToken = process.env.GUARDIAN_DASHBOARD_TOKEN || '';
  if (configuredToken) {
    const auth = request.headers.get('authorization') || '';
    const presented = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!presented || !constantTimeEquals(presented, configuredToken)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
  }
  return null;
}

export async function GET() {
  try {
    if (!fs.existsSync(POLICY_PATH)) {
      return NextResponse.json({ error: 'Policy file not found' }, { status: 404 });
    }
    const data = fs.readFileSync(POLICY_PATH, 'utf8');
    return NextResponse.json(JSON.parse(data));
  } catch {
    return NextResponse.json({ error: 'Failed to read policy' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const rejected = authorizeMutation(request);
    if (rejected) return rejected;

    const contentLength = Number(request.headers.get('content-length') || '0');
    if (contentLength > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Policy payload too large' }, { status: 413 });
    }
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Policy payload too large' }, { status: 413 });
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const validation = validatePolicy(parsed);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const dir = path.dirname(POLICY_PATH);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${POLICY_PATH}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(tmpPath, JSON.stringify(validation.policy, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, POLICY_PATH);
    } catch (error) {
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch { /* ignore */ }
      throw error;
    }
    return NextResponse.json({ success: true, policy: validation.policy });
  } catch {
    return NextResponse.json({ error: 'Failed to update policy' }, { status: 500 });
  }
}
