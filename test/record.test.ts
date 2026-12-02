import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { initProject, recordRun, loadManifest } from '../src/core/index.js';

const exec = promisify(execFile);

let dir: string;
beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'agentproof-record-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

async function git(cwd: string, ...args: string[]) {
  await exec('git', args, { cwd });
}

describe('recordRun', () => {
  it('captures stdout, exit code and timestamps', async () => {
    await initProject(dir);
    const entry = await recordRun({ objective: 'test', agent: 'codex', command: ['node', '-e', 'console.log("hello")'], cwd: dir });
    expect(entry.stdout).toContain('hello');
    expect(entry.exitCode).toBe(0);
    expect(entry.objective).toBe('test');
    expect(entry.agent).toBe('codex');
    expect(entry.startedAt).toBeTruthy();
    expect(entry.endedAt).toBeTruthy();
    expect(entry.durationMs).toBeGreaterThanOrEqual(0);
    expect(entry.hash).toMatch(/^[0-9a-f]{64}$/);
    const manifest = await loadManifest(dir);
    expect(manifest.entries).toHaveLength(1);
    expect(manifest.objective).toBe('test');
  });

  it('captures non-zero exit code and stderr', async () => {
    await initProject(dir);
    const entry = await recordRun({ objective: 't', agent: 'a', command: ['node', '-e', 'console.error("oops"); process.exit(3)'], cwd: dir });
    expect(entry.exitCode).toBe(3);
    expect(entry.stderr).toContain('oops');
  });

  it('records git snapshots in a repo', async () => {
    await git(dir, 'init');
    await git(dir, 'config', 'user.email', 't@t');
    await git(dir, 'config', 'user.name', 't');
    await git(dir, 'commit', '--allow-empty', '-m', 'init');
    await initProject(dir);
    const entry = await recordRun({ objective: 't', agent: 'a', command: ['node', '-e', 'require("fs").writeFileSync("new.txt","x")'], cwd: dir });
    expect(entry.gitStart.isRepo).toBe(true);
    expect(entry.gitEnd.isRepo).toBe(true);
    expect(entry.gitEnd.status).toContain('new.txt');
  });

  it('handles non-repo gracefully', async () => {
    await initProject(dir);
    const entry = await recordRun({ objective: 't', agent: 'a', command: ['node', '-e', '1'], cwd: dir });
    expect(entry.gitStart.isRepo).toBe(false);
    expect(entry.gitEnd.isRepo).toBe(false);
  });
});
