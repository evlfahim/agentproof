import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm, readFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { initProject } from '../src/core/index.js';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'agentproof-init-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe('initProject', () => {
  it('creates .agentproof/ with config and empty manifest', async () => {
    const res = await initProject(dir);
    expect(res.created).toBe(true);
    const config = JSON.parse(await readFile(res.configPath, 'utf8'));
    expect(config.version).toBe(1);
    expect(config.createdAt).toBeTruthy();
    const manifest = JSON.parse(await readFile(res.manifestPath, 'utf8'));
    expect(manifest.version).toBe(1);
    expect(manifest.entries).toEqual([]);
  });

  it('is idempotent and preserves existing files', async () => {
    await initProject(dir);
    const res2 = await initProject(dir);
    expect(res2.alreadyExisted).toBe(true);
    const config = JSON.parse(await readFile(res2.configPath, 'utf8'));
    expect(config.version).toBe(1);
    await access(res2.manifestPath);
  });
});
