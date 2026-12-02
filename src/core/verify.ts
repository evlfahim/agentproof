import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { AGENTPROOF_DIR } from './init.js';

export const VERIFICATION_FILE = 'verification.json';

export interface TestResult {
  name: string;
  status: 'pass' | 'fail' | 'skip' | 'unknown';
  durationMs: number | null;
}

export interface SecretFinding {
  line: number;
  pattern: string;
  excerpt: string;
}

export interface Verification {
  id: string;
  createdAt: string;
  testResultFile: string;
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  unknown: number;
  durationMs: number | null;
  tests: TestResult[];
  secrets: SecretFinding[];
  changedFiles: string[];
  components: string[];
  status: 'pass' | 'fail';
}

const SECRET_PATTERNS: Array<{ name: string; re: RegExp }> = [
  { name: 'private-key', re: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { name: 'openai-key', re: /\bsk-[A-Za-z0-9_-]{16,}\b/ },
  { name: 'github-token', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}\b/ },
  { name: 'aws-access-key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'slack-token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: 'generic-secret', re: /\b(?:api[_-]?key|secret|token|password|passwd|pwd)\s*[:=]\s*['"]?[A-Za-z0-9_\-./+=]{8,}/i },
];

function run(cmd: string, args: string[], cwd: string): Promise<{ stdout: string; code: number | null }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, shell: false });
    let stdout = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.on('error', () => resolve({ stdout, code: null }));
    child.on('close', (code) => resolve({ stdout, code }));
  });
}

function parseTestLine(line: string, idx: number): TestResult | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  let obj: any;
  try { obj = JSON.parse(trimmed); } catch { return null; }
  const name = String(obj.name ?? obj.test ?? obj.title ?? obj.id ?? `line-${idx + 1}`);
  const rawStatus = String(obj.status ?? obj.state ?? obj.result ?? '').toLowerCase();
  let status: TestResult['status'] = 'unknown';
  if (['pass', 'passed', 'ok', 'success', 'succeeded'].includes(rawStatus)) status = 'pass';
  else if (['fail', 'failed', 'error', 'failure'].includes(rawStatus)) status = 'fail';
  else if (['skip', 'skipped', 'todo'].includes(rawStatus)) status = 'skip';
  const dur = obj.durationMs ?? obj.duration ?? obj.time ?? null;
  const durationMs = dur === null ? null : Number(dur);
  return { name, status, durationMs: Number.isFinite(durationMs as number) ? durationMs : null };
}

export function parseTestResults(raw: string): TestResult[] {
  const out: TestResult[] = [];
  raw.split(/\r?\n/).forEach((line, i) => {
    const t = parseTestLine(line, i);
    if (t) out.push(t);
  });
  return out;
}

export function findSecrets(addedLines: string[]): SecretFinding[] {
  const findings: SecretFinding[] = [];
  addedLines.forEach((line, i) => {
    for (const { name, re } of SECRET_PATTERNS) {
      const m = line.match(re);
      if (m) {
        findings.push({ line: i + 1, pattern: name, excerpt: line.slice(0, 120) });
        break;
      }
    }
  });
  return findings;
}

export function componentForFile(file: string): string {
  const parts = file.split('/').filter(Boolean);
  if (parts.length <= 1) return 'root';
  return parts[0];
}

export function componentsForFiles(files: string[]): string[] {
  const set = new Set<string>();
  for (const f of files) set.add(componentForFile(f));
  return [...set].sort();
}

async function changedFiles(cwd: string): Promise<{ files: string[]; addedLines: string[] }> {
  const inside = await run('git', ['rev-parse', '--is-inside-work-tree'], cwd);
  if (inside.code !== 0 || inside.stdout.trim() !== 'true') return { files: [], addedLines: [] };
  const [statusOut, diffOut] = await Promise.all([
    run('git', ['status', '--porcelain'], cwd),
    run('git', ['diff', 'HEAD'], cwd),
  ]);
  const files = statusOut.stdout.split('\n')
    .filter((l) => l.trim())
    .map((l) => l.slice(3).trim())
    .filter(Boolean);
  const addedLines = diffOut.stdout.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1));
  return { files: [...new Set(files)], addedLines };
}

export interface VerifyOptions {
  testResultFile: string;
  cwd?: string;
}

export async function verifyRun(opts: VerifyOptions): Promise<Verification> {
  const cwd = opts.cwd ?? process.cwd();
  const filePath = path.resolve(cwd, opts.testResultFile);
  const raw = await readFile(filePath, 'utf8');
  const tests = parseTestResults(raw);
  const passed = tests.filter((t) => t.status === 'pass').length;
  const failed = tests.filter((t) => t.status === 'fail').length;
  const skipped = tests.filter((t) => t.status === 'skip').length;
  const unknown = tests.filter((t) => t.status === 'unknown').length;
  const durations = tests.map((t) => t.durationMs).filter((d): d is number => d !== null);
  const { files, addedLines } = await changedFiles(cwd);
  const secrets = findSecrets(addedLines);
  const components = componentsForFiles(files);
  const verification: Verification = {
    id: `verify-${Date.now()}`,
    createdAt: new Date().toISOString(),
    testResultFile: opts.testResultFile,
    total: tests.length,
    passed, failed, skipped, unknown,
    durationMs: durations.length ? durations.reduce((a, b) => a + b, 0) : null,
    tests,
    secrets,
    changedFiles: files,
    components,
    status: failed === 0 && unknown === 0 && tests.length > 0 ? 'pass' : 'fail',
  };
  const outPath = path.join(cwd, AGENTPROOF_DIR, VERIFICATION_FILE);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, JSON.stringify(verification, null, 2) + '\n', 'utf8');
  return verification;
}
