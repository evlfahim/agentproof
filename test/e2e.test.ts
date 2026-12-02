import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  initProject, recordRun, verifyRun, estimateCosts, buildRollback,
  writeIntegrity, writeReport, buildProof, renderHtml, renderMarkdown,
} from '../src/core/index.js';

const exec = promisify(execFile);

let dir: string;

async function git(args: string[]) {
  await exec('git', args, { cwd: dir });
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'agentproof-e2e-'));
  await git(['init', '-q']);
  await git(['-c', 'user.email=e2e@test', '-c', 'user.name=e2e', 'commit', '-q', '--allow-empty', '-m', 'init']);

  await initProject(dir);

  // fake agent run: creates a file and prints output
  await recordRun({
    objective: 'Add a greeting module',
    agent: 'codex',
    command: [process.execPath, '-e', "require('fs').writeFileSync('greeting.txt','hello from agent\\n'); console.log('done')"],
    cwd: dir,
  });

  // test results JSONL
  await writeFile(path.join(dir, 'results.jsonl'), [
    JSON.stringify({ name: 'greeting works', status: 'pass', durationMs: 12 }),
    JSON.stringify({ name: 'greeting fails', status: 'fail', durationMs: 8 }),
  ].join('\n') + '\n');
  await verifyRun({ testResultFile: 'results.jsonl', cwd: dir });

  // session log for cost
  await writeFile(path.join(dir, 'session.jsonl'), [
    JSON.stringify({ model: 'gpt-4o-mini', usage: { inputTokens: 1200, outputTokens: 300 } }),
  ].join('\n') + '\n');
  await estimateCosts({ sessionLog: 'session.jsonl', cwd: dir });

  await buildRollback({ cwd: dir });
  await writeIntegrity(dir);
}, 60000);

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('end-to-end proof', () => {
  it('records the run and writes a manifest entry', async () => {
    const manifest = JSON.parse(await readFile(path.join(dir, '.agentproof', 'manifest.json'), 'utf8'));
    expect(manifest.entries).toHaveLength(1);
    expect(manifest.entries[0].objective).toBe('Add a greeting module');
    expect(manifest.entries[0].agent).toBe('codex');
    expect(manifest.entries[0].exitCode).toBe(0);
  });

  it('renders a one-page proof with all sections', async () => {
    const { htmlPath, mdPath, jsonPath } = await writeReport(dir);
    const html = await readFile(htmlPath, 'utf8');
    const md = await readFile(mdPath, 'utf8');
    const json = JSON.parse(await readFile(jsonPath, 'utf8'));

    // markdown: all sections
    for (const section of ['## Objective', '## Agent & Run', '## Tools', '## Files', '## Tests', '## Cost', '## Rollback', '## Integrity']) {
      expect(md).toContain(section);
    }
    // HTML: all sections
    for (const section of ['Agent &amp; Run', 'Tests', 'Files', 'Cost', 'Rollback', 'Integrity']) {
      expect(html).toContain(section);
    }
    expect(html).toContain('Add a greeting module');
    expect(html).toContain('codex');
    // JSON report carries the data
    expect(json.manifest.entries).toHaveLength(1);
    expect(json.verification.total).toBe(2);
    expect(json.cost.model).toBe('gpt-4o-mini');
    expect(json.integrity.ok).toBe(true);
  });

  it('buildProof + renderers are consistent', async () => {
    const report = await buildProof(dir);
    const html = renderHtml(report);
    const md = renderMarkdown(report);
    expect(html).toContain('AgentProof');
    expect(md).toContain('# AgentProof');
    expect(report.verification?.passed).toBe(1);
    expect(report.verification?.failed).toBe(1);
    expect(report.rollback?.isRepo).toBe(true);
  });
});
