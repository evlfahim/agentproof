import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import { AGENTPROOF_DIR, MANIFEST_FILE, loadManifest } from './init.js';
import { VERIFICATION_FILE, type Verification } from './verify.js';
import { COST_FILE, type CostEstimate } from './cost.js';
import { ROLLBACK_FILE, type RollbackPlan } from './rollback.js';
import { type IntegrityResult } from './integrity.js';
import type { ProofManifest } from './index.js';

export const REPORT_HTML = 'report.html';
export const REPORT_MD = 'report.md';
export const REPORT_JSON = 'report.json';

export interface ProofReport {
  generatedAt: string;
  manifest: ProofManifest;
  verification: Verification | null;
  cost: CostEstimate | null;
  rollback: RollbackPlan | null;
  integrity: IntegrityResult | null;
}

async function readJson<T>(p: string): Promise<T | null> {
  try {
    const raw = await readFile(p, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function buildProof(cwd: string = process.cwd()): Promise<ProofReport> {
  const dir = path.join(cwd, AGENTPROOF_DIR);
  let manifest: ProofManifest;
  try {
    manifest = await loadManifest(cwd);
  } catch {
    manifest = { version: 1, entries: [] };
  }
  const verification = await readJson<Verification>(path.join(dir, VERIFICATION_FILE));
  const cost = await readJson<CostEstimate>(path.join(dir, COST_FILE));
  const rollback = await readJson<RollbackPlan>(path.join(dir, ROLLBACK_FILE));
  const integrity = await readJson<IntegrityResult>(path.join(dir, 'integrity.json'));
  return { generatedAt: new Date().toISOString(), manifest, verification, cost, rollback, integrity };
}

function esc(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function fmtMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function fmtUsd(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return `$${n.toFixed(6)}`;
}

function latestEntry(r: ProofReport) {
  return r.manifest.entries[r.manifest.entries.length - 1] ?? null;
}

export function renderMarkdown(r: ProofReport): string {
  const e = latestEntry(r);
  const lines: string[] = [];
  lines.push('# AgentProof — Run Evidence');
  lines.push('');
  lines.push(`_Generated ${r.generatedAt}_`);
  lines.push('');
  lines.push('## Objective');
  lines.push('');
  lines.push(r.manifest.objective ?? e?.objective ?? '_(none recorded)_');
  lines.push('');
  lines.push('## Agent & Run');
  lines.push('');
  lines.push(`- Agent: ${r.manifest.agent ?? e?.agent ?? '—'}`);
  lines.push('- Command: `' + ((e?.command ?? []).join(' ') || '—') + '`');
  lines.push(`- Started: ${e?.startedAt ?? '—'}`);
  lines.push(`- Duration: ${fmtMs(e?.durationMs)}`);
  lines.push(`- Exit code: ${e?.exitCode ?? '—'}`);
  lines.push('- Git: ' + (e?.gitEnd.isRepo ? `${e.gitEnd.branch ?? 'detached'} @ ${e.gitEnd.head?.slice(0, 7) ?? '?'}` : 'not a repo'));
  lines.push('');
  lines.push('## Tools');
  lines.push('');
  if (e) {
    lines.push(`- \`${e.command.join(' ')}\``);
    lines.push(`- stdout (${e.stdout.length} chars): ${e.stdout.trim() ? 'captured' : '(empty)'}`);
    lines.push(`- stderr (${e.stderr.length} chars): ${e.stderr.trim() ? 'captured' : '(empty)'}`);
  } else {
    lines.push('_No runs recorded._');
  }
  lines.push('');
  lines.push('## Files');
  lines.push('');
  const files = [...new Set([
    ...(r.verification?.changedFiles ?? []),
    ...(r.rollback?.changedFiles ?? []),
    ...(r.rollback?.untrackedFiles ?? []),
  ])];
  if (files.length) {
    for (const f of files) lines.push(`- \`${f}\``);
  } else {
    lines.push('_No changed files detected._');
  }
  if (r.verification?.components?.length) {
    lines.push('');
    lines.push(`Components: ${r.verification.components.join(', ')}`);
  }
  lines.push('');
  lines.push('## Tests');
  lines.push('');
  if (r.verification) {
    lines.push(`- Status: **${r.verification.status.toUpperCase()}**`);
    lines.push(`- ${r.verification.passed}/${r.verification.total} passed, ${r.verification.failed} failed, ${r.verification.skipped} skipped, ${r.verification.unknown} unknown`);
    lines.push(`- Duration: ${fmtMs(r.verification.durationMs)}`);
    if (r.verification.secrets.length) {
      lines.push(`- Secrets found: ${r.verification.secrets.length}`);
      for (const s of r.verification.secrets) lines.push(`  - line ${s.line} [${s.pattern}]: \`${s.excerpt}\``);
    }
  } else {
    lines.push('_No verification run._');
  }
  lines.push('');
  lines.push('## Cost');
  lines.push('');
  if (r.cost) {
    lines.push(`- Model: ${r.cost.model}`);
    lines.push(`- Tokens: ${r.cost.inputTokens} in / ${r.cost.outputTokens} out (${r.cost.totalTokens} total)`);
    lines.push(`- Estimated cost: ${fmtUsd(r.cost.totalCostUsd)} (source: ${r.cost.source})`);
  } else {
    lines.push('_No cost estimate._');
  }
  lines.push('');
  lines.push('## Rollback');
  lines.push('');
  if (r.rollback) {
    lines.push(r.rollback.summary);
    lines.push('');
    for (const c of r.rollback.commands) lines.push(`\`${c}\``);
    if (r.rollback.untrackedFiles.length) {
      lines.push('');
      lines.push('Untracked:');
      for (const f of r.rollback.untrackedFiles) lines.push(`- \`${f}\``);
    }
  } else {
    lines.push('_No rollback plan._');
  }
  lines.push('');
  lines.push('## Integrity');
  lines.push('');
  if (r.integrity) {
    lines.push(`- Status: **${r.integrity.ok ? 'OK' : 'FAILED'}**`);
    lines.push(`- Entries checked: ${r.integrity.entriesChecked}`);
    lines.push(`- Chain head: \`${r.integrity.chainHead ?? '—'}\``);
  } else {
    lines.push('_No integrity check run._');
  }
  lines.push('');
  return lines.join('\n');
}

export function renderHtml(r: ProofReport): string {
  const e = latestEntry(r);
  const files = [...new Set([
    ...(r.verification?.changedFiles ?? []),
    ...(r.rollback?.changedFiles ?? []),
    ...(r.rollback?.untrackedFiles ?? []),
  ])];
  const status = r.integrity?.ok ? 'ok' : r.integrity ? 'fail' : 'unknown';
  const statusLabel = status === 'ok' ? 'INTEGRITY OK' : status === 'fail' ? 'INTEGRITY FAILED' : 'INTEGRITY UNKNOWN';
  const testStatus = r.verification?.status ?? 'unknown';
  const testLabel = r.verification ? r.verification.status.toUpperCase() : 'NOT RUN';

  const fileList = files.length
    ? files.map((f) => `<li><code>${esc(f)}</code></li>`).join('')
    : '<li class="muted">No changed files detected.</li>';
  const secretList = r.verification?.secrets.length
    ? `<ul class="secrets">${r.verification.secrets.map((s) => `<li>line ${s.line} [${esc(s.pattern)}] <code>${esc(s.excerpt)}</code></li>`).join('')}</ul>`
    : '';
  const rollbackCmds = r.rollback?.commands.length
    ? r.rollback.commands.map((c) => `<li><code>${esc(c)}</code></li>`).join('')
    : '<li class="muted">No rollback commands.</li>';
  const untracked = r.rollback?.untrackedFiles.length
    ? `<p class="muted">Untracked: ${r.rollback.untrackedFiles.map((f) => `<code>${esc(f)}</code>`).join(', ')}</p>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AgentProof — ${esc(r.manifest.objective ?? 'Run Evidence')}</title>
<style>
  :root { color-scheme: light dark; --bg:#0f1115; --card:#171a21; --fg:#e6e8ee; --muted:#9aa0ad; --accent:#5eead4; --ok:#34d399; --fail:#f87171; --warn:#fbbf24; --border:#262b36; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--fg); font:15px/1.55 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; }
  main { max-width: 880px; margin: 0 auto; padding: 32px 20px 64px; }
  header { border-bottom:1px solid var(--border); padding-bottom:20px; margin-bottom:24px; }
  h1 { font-size:26px; margin:0 0 6px; letter-spacing:-0.02em; }
  .objective { font-size:18px; color:var(--accent); margin:0 0 10px; }
  .meta { color:var(--muted); font-size:13px; display:flex; flex-wrap:wrap; gap:8px 18px; }
  .badge { display:inline-block; padding:2px 10px; border-radius:999px; font-size:12px; font-weight:600; letter-spacing:0.04em; }
  .badge.ok { background:rgba(52,211,153,.15); color:var(--ok); border:1px solid rgba(52,211,153,.4); }
  .badge.fail { background:rgba(248,113,113,.15); color:var(--fail); border:1px solid rgba(248,113,113,.4); }
  .badge.unknown { background:rgba(251,191,36,.12); color:var(--warn); border:1px solid rgba(251,191,36,.4); }
  section { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:18px 20px; margin:16px 0; }
  h2 { font-size:13px; text-transform:uppercase; letter-spacing:0.12em; color:var(--muted); margin:0 0 12px; }
  dl { display:grid; grid-template-columns: 160px 1fr; gap:6px 14px; margin:0; }
  dt { color:var(--muted); } dd { margin:0; }
  code { background:rgba(255,255,255,.06); padding:1px 6px; border-radius:5px; font-size:12.5px; }
  ul { margin:6px 0 0; padding-left:20px; }
  li { margin:3px 0; }
  .muted { color:var(--muted); }
  .secrets li { color:var(--warn); }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:12px; }
  .stat { background:rgba(255,255,255,.03); border:1px solid var(--border); border-radius:10px; padding:12px; }
  .stat .v { font-size:20px; font-weight:700; }
  .stat .k { color:var(--muted); font-size:12px; text-transform:uppercase; letter-spacing:0.08em; }
  footer { color:var(--muted); font-size:12px; text-align:center; margin-top:28px; }
</style>
</head>
<body>
<main>
  <header>
    <h1>AgentProof</h1>
    <p class="objective"><span class="muted">Objective: </span>${esc(r.manifest.objective ?? e?.objective ?? '(no objective recorded)')}</p>
    <div class="meta">
      <span>Agent: <strong>${esc(r.manifest.agent ?? e?.agent ?? '—')}</strong></span>
      <span>${esc(e?.startedAt ?? '—')}</span>
      <span>${esc(e?.gitEnd.isRepo ? `${e.gitEnd.branch ?? 'detached'} @ ${e.gitEnd.head?.slice(0,7) ?? '?'}` : 'not a repo')}</span>
      <span class="badge ${status}">${statusLabel}</span>
    </div>
  </header>

  <section>
    <h2>Agent &amp; Run</h2>
    <dl>
      <dt>Command</dt><dd><code>${esc((e?.command ?? []).join(' ') || '—')}</code></dd>
      <dt>Duration</dt><dd>${fmtMs(e?.durationMs)}</dd>
      <dt>Exit code</dt><dd>${esc(e?.exitCode ?? '—')}</dd>
      <dt>Stdout</dt><dd>${e ? `${e.stdout.length} chars` : '—'}</dd>
      <dt>Stderr</dt><dd>${e ? `${e.stderr.length} chars` : '—'}</dd>
    </dl>
  </section>

  <section>
    <h2>Tests</h2>
    <div class="grid">
      <div class="stat"><div class="k">Status</div><div class="v">${esc(testLabel)}</div></div>
      <div class="stat"><div class="k">Passed</div><div class="v">${r.verification ? `${r.verification.passed}/${r.verification.total}` : '—'}</div></div>
      <div class="stat"><div class="k">Failed</div><div class="v">${r.verification?.failed ?? '—'}</div></div>
      <div class="stat"><div class="k">Duration</div><div class="v">${fmtMs(r.verification?.durationMs)}</div></div>
    </div>
    ${secretList}
  </section>

  <section>
    <h2>Files</h2>
    <ul>${fileList}</ul>
    ${r.verification?.components?.length ? `<p class="muted">Components: ${r.verification.components.map(esc).join(', ')}</p>` : ''}
  </section>

  <section>
    <h2>Cost</h2>
    ${r.cost ? `<dl>
      <dt>Model</dt><dd>${esc(r.cost.model)}</dd>
      <dt>Tokens</dt><dd>${r.cost.inputTokens} in / ${r.cost.outputTokens} out (${r.cost.totalTokens} total)</dd>
      <dt>Estimated cost</dt><dd><strong>${fmtUsd(r.cost.totalCostUsd)}</strong></dd>
      <dt>Source</dt><dd>${esc(r.cost.source)}</dd>
    </dl>` : '<p class="muted">No cost estimate.</p>'}
  </section>

  <section>
    <h2>Rollback</h2>
    ${r.rollback ? `<p>${esc(r.rollback.summary)}</p><ul>${rollbackCmds}</ul>${untracked}` : '<p class="muted">No rollback plan.</p>'}
  </section>

  <section>
    <h2>Integrity</h2>
    ${r.integrity ? `<dl>
      <dt>Status</dt><dd><span class="badge ${r.integrity.ok ? 'ok' : 'fail'}">${r.integrity.ok ? 'OK' : 'FAILED'}</span></dd>
      <dt>Entries checked</dt><dd>${r.integrity.entriesChecked}</dd>
      <dt>Chain head</dt><dd><code>${esc(r.integrity.chainHead ?? '—')}</code></dd>
    </dl>` : '<p class="muted">No integrity check run.</p>'}
  </section>

  <footer>AgentProof · local-only · generated ${esc(r.generatedAt)}</footer>
</main>
</body>
</html>
`;
}

export interface ReportResult {
  htmlPath: string;
  mdPath: string;
  jsonPath: string;
  report: ProofReport;
}

export async function writeReport(cwd: string = process.cwd()): Promise<ReportResult> {
  const report = await buildProof(cwd);
  const dir = path.join(cwd, AGENTPROOF_DIR);
  await mkdir(dir, { recursive: true });
  const htmlPath = path.join(dir, REPORT_HTML);
  const mdPath = path.join(dir, REPORT_MD);
  const jsonPath = path.join(dir, REPORT_JSON);
  await writeFile(htmlPath, renderHtml(report), 'utf8');
  await writeFile(mdPath, renderMarkdown(report), 'utf8');
  await writeFile(jsonPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  return { htmlPath, mdPath, jsonPath, report };
}
