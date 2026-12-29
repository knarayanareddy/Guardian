import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';

const LEDGER_PATH = path.resolve(process.cwd(), '../data/spend-ledger.json');
const RUNS_DIR = path.resolve(process.cwd(), '../data/runs');

interface ActivityItem {
  type: 'transaction' | 'plan';
  id: string;
  timestamp: string | number;
  title: string;
  desc: string;
  status: string;
  metadata: Record<string, unknown>;
}

export async function GET() {
  try {
    const activity: ActivityItem[] = [];

    try {
      if (fs.existsSync(LEDGER_PATH)) {
        const ledger = JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8'));
        if (Array.isArray(ledger)) {
          for (const item of ledger) {
            if (!item || typeof item !== 'object') continue;
            activity.push({
              type: 'transaction',
              id: String(item.txSignature || `tx-${item.timestamp}`),
              timestamp: item.timestamp,
              title: `Executed ${item.actionType}`,
              desc: String(item.note || `Transaction of ${(Number(item.lamports) || 0) / 1e9} SOL`),
              status: 'success',
              metadata: item as Record<string, unknown>,
            });
          }
        }
      }
    } catch {
      // Ignore a malformed or unreadable ledger; the feed still renders runs.
    }

    try {
      if (fs.existsSync(RUNS_DIR)) {
        const runFiles = fs.readdirSync(RUNS_DIR).filter((f) => f.endsWith('.json')).slice(0, 200);
        for (const file of runFiles) {
          try {
            const run = JSON.parse(fs.readFileSync(path.join(RUNS_DIR, file), 'utf8'));
            if (!run || typeof run !== 'object') continue;
            activity.push({
              type: 'plan',
              id: `run-${run.timestamp || file}`,
              timestamp: run.timestamp || new Date().toISOString(),
              title: `AI Plan: ${run.label || 'Autonomous Run'}`,
              desc: String(run.outcome || 'Strategic planning cycle complete'),
              status: run.success ? 'success' : 'info',
              metadata: run as Record<string, unknown>,
            });
          } catch {
            // Skip malformed run files.
          }
        }
      }
    } catch {
      // Ignore unreadable runs directory.
    }

    activity.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return NextResponse.json(activity.slice(0, 50));
  } catch {
    return NextResponse.json({ error: 'Failed to fetch activity feed' }, { status: 500 });
  }
}
