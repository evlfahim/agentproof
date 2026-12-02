import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseTestResults, findSecrets, componentsForFiles, verifyRun } from '../src/core/verify.js';
import { initProject } from '../src/core/init.js';

const exec = promisify(execFile);

let dir: string;
beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'ap-verify-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe('parseTestResults', () => {
  it('parses JSONL and counts statuses', () => {
    const raw = '{"name":"a","status":"pass","durationMs":10}\n{"name":"b","status":"fail"}\n{"name":"c","status":"skip"}\n';
    const tests = parseTestResults(raw);
    expect(tests).toHaveLength(3);
    expect(tests[0].status).toBe('pass');
    expect(tests[1].status).toBe('fail');
    expect(tests[2].status).toBe('skip');
  });
  it('ignores blank/invalid lines', () => {
    expect(parseTestResults('\nnot json\n{"name":"x","status":"pass"}\n')).toHaveLength(1);
  });
});

describe('findSecrets', () => {
  it('detects common secret patterns', () => {
    const findings = findSecrets(['const k = "sk-ABCDEFGHIJKLMNOPQRSTUVWX";', 'token = "ghp_abcdefghijklmnopqrstuvwxyz123456"', 'nothing here']);
    expect(findings.map(f => f.pattern)).toContain('openai-key');
    expect(findings.map(f => f.pattern)).toContain('github-token');
    expect(findings).toHaveLength(2);
  });
});

describe('componentsForFiles', () => {
  it('groups by top-level directory', () => {
    expect(componentsForFiles(['src/core/a.ts', 'src/cli/b.ts', 'test/c.ts', 'README.md'])).toEqual(['root', 'src', 'test'].sort());
  });
});

describe('verifyRun', () => {
  it('ingests results, writes verification.json, computes status', async () => {
    await initProject(dir);
    const testFile = path.join(dir, 'results.jsonl');
    await writeFile(testFile, '{"name":"t1","status":"pass","durationMs":5}\n{"name":"t2","status":"pass"}\n');
    const v = await verifyRun({ testResultFile: 'results.jsonl', cwd: dir });
    expect(v.total).toBe(2);
    expect(v.passed).toBe(2);
    expect(v.status).toBe('pass');
    const { readFile } = await import('node:fs/promises');
    const saved = JSON.parse(await readFile(path.join(dir, '.agentproof', 'verification.json'), 'utf8'));
    expect(saved.total).toBe(2);
  });

  it('reports fail status on failing tests', async () => {
    await initProject(dir);
    await writeFile(path.join(dir, 'r.jsonl'), '{"name":"t1","status":"fail"}\n');
    const v = await verifyRun({ testResultFile: 'r.jsonl', cwd: dir });
    expect(v.status).toBe('fail');
  });

  it('detects secrets and components in a git repo', async () => {
    await exec('git', ['init', '-q'], { cwd: dir });
    await exec('git', ['config', 'user.email', 't@t'], { cwd: dir });
    await exec('git', ['config', 'user.name', 't'], { cwd: dir });
    await mkdir(path.join(dir, 'src'), { recursive: true });
    await writeFile(path.join(dir, 'src', 'a.ts'), 'const x = 1;\n');
    await exec('git', ['add', '.'], { cwd: dir });
    await exec('git', ['commit', '-qm', 'init'], { cwd: dir });
    await writeFile(path.join(dir, 'src', 'a.ts'), 'const x = 1;\nconst key = "sk-ABCDEFGHIJKLMNOPQRSTUVWX";\n');
    await writeFile(path.join(dir, 'r.jsonl'), '{"name":"t","status":"pass"}\n');
    const v = await verifyRun({ testResultFile: 'r.jsonl', cwd: dir });
    expect(v.secrets.length).toBeGreaterThan(0);
    expect(v.components).toContain('src');
  });
});
