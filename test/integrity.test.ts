import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, readFile, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { initProject } from '../src/core/init.js';
import { recordRun } from '../src/core/record.js';
import { checkIntegrity, writeIntegrity, computeChain, chainHash } from '../src/core/integrity.js';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'ap-int-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe('integrity', () => {
  it('chains entries and verifies', async () => {
    await initProject(dir);
    await recordRun({ objective: 'a', agent: 'codex', command: ['node', '-e', 'console.log(1)'], cwd: dir });
    await recordRun({ objective: 'b', agent: 'codex', command: ['node', '-e', 'console.log(2)'], cwd: dir });
    const r = await writeIntegrity(dir);
    expect(r.ok).toBe(true);
    expect(r.entriesChecked).toBe(2);
    expect(r.chainHead).toBeTruthy();
    const manifest = JSON.parse(await readFile(path.join(dir, '.agentproof', 'manifest.json'), 'utf8'));
    expect(manifest.entries[0].chainHash).toBeTruthy();
    expect(manifest.entries[1].chainHash).not.toBe(manifest.entries[0].chainHash);
  });

  it('detects tampered entry', async () => {
    await initProject(dir);
    await recordRun({ objective: 'a', agent: 'codex', command: ['node', '-e', 'console.log(1)'], cwd: dir });
    await writeIntegrity(dir);
    const p = path.join(dir, '.agentproof', 'manifest.json');
    const m = JSON.parse(await readFile(p, 'utf8'));
    m.entries[0].objective = 'tampered';
    await writeFile(p, JSON.stringify(m, null, 2));
    const r = await checkIntegrity(dir);
    expect(r.ok).toBe(false);
    expect(r.checks[0].reason).toBe('entry hash mismatch');
  });

  it('detects chain break', async () => {
    await initProject(dir);
    await recordRun({ objective: 'a', agent: 'codex', command: ['node', '-e', 'console.log(1)'], cwd: dir });
    await recordRun({ objective: 'b', agent: 'codex', command: ['node', '-e', 'console.log(2)'], cwd: dir });
    await writeIntegrity(dir);
    const p = path.join(dir, '.agentproof', 'manifest.json');
    const m = JSON.parse(await readFile(p, 'utf8'));
    m.entries[1].chainHash = 'deadbeef';
    await writeFile(p, JSON.stringify(m, null, 2));
    const r = await checkIntegrity(dir);
    expect(r.ok).toBe(false);
    expect(r.checks[1].reason).toBe('chain hash mismatch');
  });

  it('computeChain is deterministic', async () => {
    await initProject(dir);
    const e = await recordRun({ objective: 'a', agent: 'codex', command: ['node', '-e', 'console.log(1)'], cwd: dir });
    const m = JSON.parse(await readFile(path.join(dir, '.agentproof', 'manifest.json'), 'utf8'));
    const h1 = computeChain(m.entries);
    const h2 = computeChain(m.entries);
    expect(h1).toEqual(h2);
    expect(chainHash(null, m.entries[0])).toBe(h1[0]);
  });
});
