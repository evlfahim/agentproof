import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { buildRollback, buildRollbackCommands } from '../src/core/rollback.js';

const exec = promisify(execFile);

describe('buildRollbackCommands', () => {
  it('returns empty for no files', () => {
    expect(buildRollbackCommands([], 'main').commands).toEqual([]);
  });
  it('generates checkout and revert commands', () => {
    const r = buildRollbackCommands(['a.ts', 'b.ts'], 'main');
    expect(r.checkout).toContain('git checkout --');
    expect(r.checkout).toContain('a.ts');
    expect(r.revert).toBe('git revert --no-edit HEAD');
    expect(r.commands.length).toBe(2);
  });
  it('quotes filenames with spaces', () => {
    const r = buildRollbackCommands(['my file.ts'], 'main');
    expect(r.checkout).toContain("'my file.ts'");
  });
});

describe('buildRollback', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'ap-rb-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('reports not-a-repo', async () => {
    const plan = await buildRollback({ cwd: dir });
    expect(plan.isRepo).toBe(false);
    expect(plan.commands).toEqual([]);
  });

  it('lists changed files in a git repo', async () => {
    await exec('git', ['init', '-q'], { cwd: dir });
    await exec('git', ['config', 'user.email', 't@t'], { cwd: dir });
    await exec('git', ['config', 'user.name', 't'], { cwd: dir });
    await writeFile(path.join(dir, 'a.txt'), 'one\n');
    await exec('git', ['add', '.'], { cwd: dir });
    await exec('git', ['commit', '-q', '-m', 'init'], { cwd: dir });
    await writeFile(path.join(dir, 'a.txt'), 'two\n');
    await writeFile(path.join(dir, 'new.txt'), 'new\n');
    const plan = await buildRollback({ cwd: dir });
    expect(plan.isRepo).toBe(true);
    expect(plan.changedFiles).toContain('a.txt');
    expect(plan.untrackedFiles).toContain('new.txt');
    expect(plan.checkoutCommand).toContain('a.txt');
    expect(plan.revertCommand).toContain('git revert');
  });
});

describe('untracked-only rollback', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'ap-rb2-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('generates git clean command when only untracked files exist', async () => {
    await exec('git', ['init', '-q'], { cwd: dir });
    await exec('git', ['config', 'user.email', 't@t'], { cwd: dir });
    await exec('git', ['config', 'user.name', 't'], { cwd: dir });
    await writeFile(path.join(dir, 'tracked.txt'), 'x\n');
    await exec('git', ['add', '.'], { cwd: dir });
    await exec('git', ['commit', '-q', '-m', 'init'], { cwd: dir });
    await writeFile(path.join(dir, 'new.txt'), 'new\n');
    const plan = await buildRollback({ cwd: dir });
    expect(plan.changedFiles).toEqual([]);
    expect(plan.untrackedFiles).toContain('new.txt');
    expect(plan.commands.some((c) => c.startsWith('git clean'))).toBe(true);
    expect(plan.checkoutCommand).toBeNull();
  });

  it('buildRollbackCommands emits git clean for untracked files', () => {
    const r = buildRollbackCommands([], 'main', ['new.txt']);
    expect(r.commands).toEqual(["git clean -fd -- 'new.txt'"]);
  });
});
