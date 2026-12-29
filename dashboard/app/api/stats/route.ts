import { NextResponse } from 'next/server';
import { Connection, PublicKey, Keypair } from '@solana/web3.js';
import fs from 'node:fs';
import path from 'node:path';

const LEDGER_PATH = path.resolve(process.cwd(), '../data/spend-ledger.json');
const KEYPAIR_PATH = path.resolve(process.cwd(), '../agent-keypair.json');
const DEFAULT_RPC_URL = 'https://api.devnet.solana.com';

function networkLabel(rpcUrl: string): string {
  const configured = process.env.SOLANA_NETWORK;
  if (configured) return configured;
  if (rpcUrl.includes('devnet')) return 'devnet';
  if (rpcUrl.includes('testnet')) return 'testnet';
  if (rpcUrl.includes('mainnet')) return 'mainnet-beta';
  return 'custom';
}

function readSpendLedger(): { totalSpent: number; recentTxCount: number } {
  try {
    if (!fs.existsSync(LEDGER_PATH)) return { totalSpent: 0, recentTxCount: 0 };
    const ledger = JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8'));
    if (!Array.isArray(ledger)) return { totalSpent: 0, recentTxCount: 0 };
    return {
      totalSpent: ledger.reduce((acc: number, curr: { lamports?: number }) => acc + (Number(curr?.lamports) || 0), 0),
      recentTxCount: ledger.length,
    };
  } catch {
    return { totalSpent: 0, recentTxCount: 0 };
  }
}

export async function GET() {
  const rpcUrl = process.env.SOLANA_RPC_URL || DEFAULT_RPC_URL;
  const network = networkLabel(rpcUrl);
  const { totalSpent, recentTxCount } = readSpendLedger();
  const isShowcase = process.env.GUARDIAN_SHOWCASE_MODE === 'true';

  if (isShowcase) {
    // Showcase mode never touches the keypair file or the network.
    return NextResponse.json({
      address: 'Showcase Mode (simulated wallet)',
      balanceLamports: 125450000000,
      balanceSol: 125.45,
      totalSpentLamports: totalSpent,
      totalSpentSol: totalSpent / 1_000_000_000,
      recentTxCount,
      network,
      isMock: true,
    });
  }

  try {
    if (!fs.existsSync(KEYPAIR_PATH)) {
      return NextResponse.json({ error: 'Agent keypair not found' }, { status: 503 });
    }
    // Only derive the public key; never return or log secret key bytes.
    const secretKeyString = fs.readFileSync(KEYPAIR_PATH, 'utf8');
    const secretKey = Uint8Array.from(JSON.parse(secretKeyString));
    const keypair = Keypair.fromSecretKey(secretKey);
    const pubkey = keypair.publicKey.toBase58();

    let balance = 0;
    let rpcWarning: string | undefined;
    try {
      const connection = new Connection(rpcUrl, 'confirmed');
      balance = await connection.getBalance(new PublicKey(pubkey));
    } catch {
      rpcWarning = 'RPC unavailable; showing zero balance';
    }

    return NextResponse.json({
      address: pubkey,
      balanceLamports: balance,
      balanceSol: balance / 1_000_000_000,
      totalSpentLamports: totalSpent,
      totalSpentSol: totalSpent / 1_000_000_000,
      recentTxCount,
      network,
      isMock: false,
      ...(rpcWarning ? { warning: rpcWarning } : {}),
    });
  } catch {
    return NextResponse.json({ error: 'Failed to read agent wallet' }, { status: 500 });
  }
}
