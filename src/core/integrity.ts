import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AGENTPROOF_DIR, MANIFEST_FILE, loadManifest } from './init.js';
import { hashEntry, type RunEntry } from './record.js';
import type { ProofManifest } from './index.js';

export interface ChainCheck {
  index: number;
  id: string;
  ok: boolean;
  reason?: string;
}

export interface IntegrityResult {
  ok: boolean;
  entriesChecked: number;
  checks: ChainCheck[];
  chainHead: string | null;
  manifestHash: string;
}

export function chainHash(prev: string | null, entry: RunEntry): string {
  return createHash('sha256').update(`${prev ?? 'GENESIS'}:${entry.hash}`).digest('hex');
}

export function computeChain(entries: RunEntry[]): string[] {
  const hashes: string[] = [];
  let prev: string | null = null;
  for (const e of entries) {
    const h = chainHash(prev, e);
    hashes.push(h);
    prev = h;
  }
  return hashes;
}

export async function ensureChain(cwd: string = process.cwd()): Promise<ProofManifest> {
  const manifest = await loadManifest(cwd);
  const hashes = computeChain(manifest.entries);
  manifest.entries = manifest.entries.map((e, i) => ({ ...e, chainHash: hashes[i] }));
  const manifestPath = path.join(cwd, AGENTPROOF_DIR, MANIFEST_FILE);
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return manifest;
}

export async function checkIntegrity(cwd: string = process.cwd()): Promise<IntegrityResult> {
  const manifest = await loadManifest(cwd);
  const checks: ChainCheck[] = [];
  let prev: string | null = null;
  let ok = true;
  for (let i = 0; i < manifest.entries.length; i++) {
    const e = manifest.entries[i];
    const { hash, chainHash: storedChain, ...rest } = e;
    delete (rest as { chainHash?: string }).chainHash;
    const recomputed = hashEntry(rest as Omit<RunEntry, 'hash'>);
    if (recomputed !== hash) {
      checks.push({ index: i, id: e.id, ok: false, reason: 'entry hash mismatch' });
      ok = false;
    } else {
      const expected = chainHash(prev, e);
      if (storedChain && storedChain !== expected) {
        checks.push({ index: i, id: e.id, ok: false, reason: 'chain hash mismatch' });
        ok = false;
      } else {
        checks.push({ index: i, id: e.id, ok: true });
      }
    }
    prev = chainHash(prev, e);
  }
  const manifestHash = createHash('sha256').update(JSON.stringify(manifest.entries)).digest('hex');
  return { ok, entriesChecked: manifest.entries.length, checks, chainHead: prev, manifestHash };
}

export async function writeIntegrity(cwd: string = process.cwd()): Promise<IntegrityResult> {
  const manifest = await ensureChain(cwd);
  const result = await checkIntegrity(cwd);
  const outPath = path.join(cwd, AGENTPROOF_DIR, 'integrity.json');
  await writeFile(outPath, JSON.stringify(result, null, 2) + '\n', 'utf8');
  return result;
}
