import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { AGENTPROOF_DIR, loadManifest } from './init.js';
import type { ProofManifest } from './index.js';

export const ROLLBACK_FILE = 'rollback.json';

export interface RollbackPlan {
  id: string;
  createdAt: string;
  isRepo: boolean;
  branch: string | null;
  head: string | null;
  changedFiles: string[];
  untrackedFiles: string[];
  commands: string[];
  revertCommand: string | null;
  checkoutCommand: string | null;
  summary: string;
}

function run(cmd: string, args: string[], cwd: string): Promise<{ stdout: string; code: number | null }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, shell: false });
    let stdout = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.on('error', () => resolve({ stdout, code: null }));
    child.on('close', (code) => resolve({ stdout, code }));
  });
}

export function buildRollbackCommands(files: string[], branch: string | null, untrackedFiles: string[] = []): { revert: string | null; checkout: string | null; commands: string[] } {
  const q = (f: string) => `'${f.replace(/'/g, `'\\''`)}'`;
  const checkout = files.length ? `git checkout -- ${files.map(q).join(' ')}` : null;
  // git revert works on commits; for uncommitted changes suggest checkout.
  const revert = files.length && branch ? `git revert --no-edit HEAD` : null;
  const commands: string[] = [];
  if (checkout) commands.push(checkout);
  if (revert) commands.push(revert);
  if (untrackedFiles.length) {
    commands.push(`git clean -fd -- ${untrackedFiles.map(q).join(' ')}`);
  }
  return { revert, checkout, commands };
}

export interface RollbackOptions { cwd?: string; }

export async function buildRollback(opts: RollbackOptions = {}): Promise<RollbackPlan> {
  const cwd = opts.cwd ?? process.cwd();
  const inside = await run('git', ['rev-parse', '--is-inside-work-tree'], cwd);
  const isRepo = inside.code === 0 && inside.stdout.trim() === 'true';
  let branch: string | null = null;
  let head: string | null = null;
  let changedFiles: string[] = [];
  let untrackedFiles: string[] = [];

  if (isRepo) {
    const [branchOut, headOut, statusOut, diffOut] = await Promise.all([
      run('git', ['branch', '--show-current'], cwd),
      run('git', ['rev-parse', 'HEAD'], cwd),
      run('git', ['status', '--porcelain'], cwd),
      run('git', ['diff', '--name-only', 'HEAD'], cwd),
    ]);
    branch = branchOut.stdout.trim() || null;
    head = headOut.stdout.trim() || null;
    changedFiles = diffOut.stdout.split('\n').map((s) => s.trim()).filter(Boolean);
    untrackedFiles = statusOut.stdout.split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('??'))
      .map((l) => l.slice(2).trim())
      .filter(Boolean);
    // merge untracked into changedFiles for checkout purposes? keep separate; checkout only tracked
  }

  const { revert, checkout, commands } = buildRollbackCommands(changedFiles, branch, untrackedFiles);
  const summary = !isRepo
    ? 'Not a git repository — no rollback commands available.'
    : changedFiles.length === 0 && untrackedFiles.length === 0
      ? 'No changes detected — nothing to roll back.'
      : `${changedFiles.length} tracked file(s) changed, ${untrackedFiles.length} untracked file(s).`;

  const plan: RollbackPlan = {
    id: `rollback-${Date.now()}`,
    createdAt: new Date().toISOString(),
    isRepo,
    branch,
    head,
    changedFiles,
    untrackedFiles,
    commands,
    revertCommand: revert,
    checkoutCommand: checkout,
    summary,
  };

  const outPath = path.join(cwd, AGENTPROOF_DIR, ROLLBACK_FILE);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, JSON.stringify(plan, null, 2) + '\n', 'utf8');

  let manifest: ProofManifest;
  try { manifest = await loadManifest(cwd); } catch { manifest = { version: 1, entries: [] }; }
  (manifest as any).rollback = plan;
  await writeFile(path.join(cwd, AGENTPROOF_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  return plan;
}
