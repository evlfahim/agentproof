import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { initProject } from '../src/core/init.js';
import { recordRun } from '../src/core/record.js';
import { startServer } from '../src/core/serve.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'ap-serve-'));
  execSync('git init -q && git config user.email t@t && git config user.name t && git commit -q --allow-empty -m init', { cwd: dir });
  await initProject(dir);
  await recordRun({ objective: 'serve test', agent: 'codex', command: ['node', '-e', 'console.log("hi")'], cwd: dir });
});
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe('serve', () => {
  it('serves the proof over localhost', async () => {
    const handle = await startServer({ cwd: dir, port: 0 });
    try {
      const res = await fetch(handle.url);
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain('AgentProof');
      expect(html).toContain('serve test');
      const md = await fetch(handle.url + 'report.md');
      expect(md.status).toBe(200);
      expect(await md.text()).toContain('serve test');
      const js = await fetch(handle.url + 'report.json');
      expect(js.status).toBe(200);
      const data = await js.json();
      expect(data.manifest.objective ?? data.manifest.entries[0].objective).toBeTruthy();
      const nf = await fetch(handle.url + 'nope');
      expect(nf.status).toBe(404);
    } finally {
      await handle.close();
    }
  });
});
