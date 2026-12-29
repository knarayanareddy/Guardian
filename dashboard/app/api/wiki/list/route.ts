import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';

const WIKI_DIR = path.resolve(process.cwd(), '../wiki');

interface WikiEntry {
  name: string;
  path: string;
  type: 'directory' | 'file';
  children?: WikiEntry[];
}

function getFiles(dir: string, baseDir: string, depth = 0): WikiEntry[] {
  if (depth > 10) return [];
  const results: WikiEntry[] = [];
  let realDir: string;
  try {
    realDir = fs.realpathSync(dir);
  } catch {
    return results;
  }
  const rootReal = fs.realpathSync(baseDir);
  const relDir = path.relative(rootReal, realDir);
  if (relDir.startsWith('..') || path.isAbsolute(relDir)) return results;

  for (const file of fs.readdirSync(dir)) {
    if (file.startsWith('.')) continue;
    const filePath = path.join(dir, file);
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(filePath);
    } catch {
      continue;
    }
    if (stat.isSymbolicLink()) continue;
    const relPath = path.relative(baseDir, filePath);

    if (stat.isDirectory()) {
      results.push({
        name: file,
        path: relPath,
        type: 'directory',
        children: getFiles(filePath, baseDir, depth + 1),
      });
    } else if (stat.isFile() && file.endsWith('.md')) {
      results.push({ name: file, path: relPath, type: 'file' });
    }
  }
  return results;
}

export async function GET() {
  try {
    if (!fs.existsSync(WIKI_DIR)) {
      return NextResponse.json({ error: 'Wiki directory not found' }, { status: 404 });
    }
    const files = getFiles(WIKI_DIR, WIKI_DIR);
    return NextResponse.json(files);
  } catch {
    return NextResponse.json({ error: 'Failed to list wiki files' }, { status: 500 });
  }
}
