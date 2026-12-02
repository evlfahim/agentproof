import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { initProject } from '../src/core/init.js';
import { recordRun } from '../src/core/record.js';
import { verifyRun } from '../src/core/verify.js';
import { estimateCosts } from '../src/core/cost.js';
import { buildRollback } from '../src/core/rollback.js';
import { writeIntegrity } from '../src/core/integrity.js';
import { writeReport, renderMarkdown, renderHtml, buildProof } from '../src/core/report.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'ap-report-'));
  execSync('git init -q && git config user.email t@t && git config user.name t && git commit -q --allow-empty -m init', { cwd: dir });
});
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe('report', () => {
  it('renders all sections in HTML and Markdown', async () => {
    await initProject(dir);
    await recordRun({ objective: 'fix bug', agent: 'codex', command: ['node', '-e', 'console.log("hi")'], cwd: dir });
    await writeFile(path.join(dir, 'tests.jsonl'), '{"name":"t1","status":"pass","durationMs":5}\n');
    await verifyRun({ testResultFile: 'tests.jsonl', cwd: dir });
    await estimateCosts({ cwd: dir, env: { AGENTPROOF_MODEL: 'gpt-4o', AGENTPROOF_INPUT_TOKENS: '1000', AGENTPROOF_OUTPUT_TOKENS: '500' } as any });
    await buildRollback({ cwd: dir });
    await writeIntegrity(dir);
    const res = await writeReport(dir);
    const html = await import('node:fs/promises').then(m => m.readFile(res.htmlPath, 'utf8'));
    const md = await import('node:fs/promises').then(m => m.readFile(res.mdPath, 'utf8'));
    for (const s of ['Objective', 'Agent', 'Tests', 'Files', 'Cost', 'Rollback', 'Integrity']) {
      expect(md).toContain(s);
      expect(html).toContain(s);
    }
    expect(md).toContain('fix bug');
    expect(html).toContain('gpt-4o');
  });

  it('handles empty project gracefully', async () => {
    await initProject(dir);
    const r = await buildProof(dir);
    const md = renderMarkdown(r);
    const html = renderHtml(r);
    expect(md).toContain('(none recorded)');
    expect(html).toContain('AgentProof');
  });
});
