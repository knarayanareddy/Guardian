import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';

const WIKI_DIR = path.resolve(process.cwd(), '../wiki');
const MAX_WIKI_BYTES = 512 * 1024;

function isInside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const relPath = searchParams.get('path');

    if (!relPath) {
      return NextResponse.json({ error: 'Path is required' }, { status: 400 });
    }
    if (relPath.includes('\0') || path.isAbsolute(relPath)) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }
    if (!relPath.endsWith('.md')) {
      return NextResponse.json({ error: 'Only Markdown wiki entries can be read' }, { status: 403 });
    }
    if (!fs.existsSync(WIKI_DIR)) {
      return NextResponse.json({ error: 'File not found' }, { status: 404 });
    }

    const wikiRoot = fs.realpathSync(WIKI_DIR);
    const candidate = path.resolve(wikiRoot, relPath);
    if (!isInside(wikiRoot, candidate)) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }
    if (!fs.existsSync(candidate)) {
      return NextResponse.json({ error: 'File not found' }, { status: 404 });
    }

    const realPath = fs.realpathSync(candidate);
    if (!isInside(wikiRoot, realPath)) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }
    const stat = fs.statSync(realPath);
    if (!stat.isFile()) {
      return NextResponse.json({ error: 'File not found' }, { status: 404 });
    }
    if (stat.size > MAX_WIKI_BYTES) {
      return NextResponse.json({ error: 'File is too large' }, { status: 413 });
    }

    const content = fs.readFileSync(realPath, 'utf8');
    return NextResponse.json({ content });
  } catch {
    return NextResponse.json({ error: 'Failed to read wiki content' }, { status: 500 });
  }
}
