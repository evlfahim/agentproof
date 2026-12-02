import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { AGENTPROOF_DIR, MANIFEST_FILE, loadManifest } from './init.js';
import type { ProofManifest } from './index.js';

export interface GitSnapshot {
  status: string;
  diff: string;
  branch: string | null;
  head: string | null;
  isRepo: boolean;
}

export interface RunEntry {
  id: string;
  objective: string;
  agent: string;
  command: string[];
  startedAt: string;
  endedAt: string;
  durationMs: number;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  gitStart: GitSnapshot;
  gitEnd: GitSnapshot;
  hash: string;
  chainHash?: string;
}

function run(cmd: string, args: string[], cwd: string): Promise<{ stdout: string; stderr: string; code: number | null }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, shell: false });
    let stdout = '', stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (err) => resolve({ stdout, stderr: stderr + String(err), code: null }));
    child.on('close', (code) => resolve({ stdout, stderr, code }));
  });
}

async function gitSnapshot(cwd: string): Promise<GitSnapshot> {
  const inside = await run('git', ['rev-parse', '--is-inside-work-tree'], cwd);
  if (inside.code !== 0 || inside.stdout.trim() !== 'true') {
    return { status: '', diff: '', branch: null, head: null, isRepo: false };
  }
  const [status, diff, branch, head] = await Promise.all([
    run('git', ['status', '--porcelain'], cwd),
    run('git', ['diff', 'HEAD'], cwd),
    run('git', ['branch', '--show-current'], cwd),
    run('git', ['rev-parse', 'HEAD'], cwd),
  ]);
  return {
    status: status.stdout,
    diff: diff.stdout,
    branch: branch.stdout.trim() || null,
    head: head.stdout.trim() || null,
    isRepo: true,
  };
}

export function hashEntry(e: Omit<RunEntry, 'hash'>): string {
  return createHash('sha256').update(JSON.stringify(e)).digest('hex');
}

export interface RecordOptions {
  objective: string;
  agent: string;
  command: string[];
  cwd?: string;
}

export async function recordRun(opts: RecordOptions): Promise<RunEntry> {
  const cwd = opts.cwd ?? process.cwd();
  if (!opts.command.length) throw new Error('record: no command provided after --');
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const gitStart = await gitSnapshot(cwd);

  const child = spawn(opts.command[0], opts.command.slice(1), { cwd, shell: false });
  let stdout = '', stderr = '';
  child.stdout.on('data', (d) => { stdout += d.toString(); });
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  const exitCode = await new Promise<number | null>((resolve) => {
    child.on('error', () => resolve(null));
    child.on('close', (code) => resolve(code));
  });

  const endedAt = new Date().toISOString();
  const gitEnd = await gitSnapshot(cwd);

  const base: Omit<RunEntry, 'hash'> = {
    id: randomUUID(),
    objective: opts.objective,
    agent: opts.agent,
    command: opts.command,
    startedAt,
    endedAt,
    durationMs: Date.now() - t0,
    exitCode,
    stdout,
    stderr,
    gitStart,
    gitEnd,
  };
  const entry: RunEntry = { ...base, hash: hashEntry(base) };

  const manifestPath = path.join(cwd, AGENTPROOF_DIR, MANIFEST_FILE);
  let manifest: ProofManifest;
  try {
    manifest = await loadManifest(cwd);
  } catch {
    manifest = { version: 1, entries: [] };
  }
  manifest.objective = opts.objective;
  manifest.agent = opts.agent;
  manifest.entries = [...manifest.entries, entry];
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return entry;
}
