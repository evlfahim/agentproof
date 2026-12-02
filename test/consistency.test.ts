import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { initProject } from '../src/core/init.js';
import { verifyRun } from '../src/core/verify.js';
import { buildRollback } from '../src/core/rollback.js';
import { buildProof } from '../src/core/report.js';

const exec = promisify(execFile);

describe('verify/report/rollback changed-file agreement', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'ap-cons-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('counts tracked + untracked files identically across all three', async () => {
    await exec('git', ['init', '-q'], { cwd: dir });
    await exec('git', ['config', 'user.email', 't@t'], { cwd: dir });
    await exec('git', ['config', 'user.name', 't'], { cwd: dir });
    await writeFile(path.join(dir, 'tracked.txt'), 'one\n');
    await exec('git', ['add', '.'], { cwd: dir });
    await exec('git', ['commit', '-q', '-m', 'init'], { cwd: dir });
    await writeFile(path.join(dir, 'tracked.txt'), 'two\n');
    await writeFile(path.join(dir, 'untracked.txt'), 'new\n');

    await initProject(dir);
    await writeFile(path.join(dir, 'results.jsonl'), '{"name":"t1","status":"pass"}\n');
    const v = await verifyRun({ testResultFile: 'results.jsonl', cwd: dir });
    const rb = await buildRollback({ cwd: dir });
    const proof = await buildProof(dir);

    expect(v.changedFiles).toContain('tracked.txt');
    expect(v.changedFiles).toContain('untracked.txt');
    expect(rb.changedFiles).toContain('tracked.txt');
    expect(rb.untrackedFiles).toContain('untracked.txt');
    expect(rb.changedFiles.length + rb.untrackedFiles.length).toBe(v.changedFiles.length);

    const reportFiles = [...new Set([
      ...(proof.verification?.changedFiles ?? []),
      ...(proof.rollback?.changedFiles ?? []),
      ...(proof.rollback?.untrackedFiles ?? []),
    ])];
    expect(reportFiles.sort()).toEqual(v.changedFiles.sort());
    expect(reportFiles.length).toBe(rb.changedFiles.length + rb.untrackedFiles.length);
  });
});
