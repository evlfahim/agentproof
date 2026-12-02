import { mkdir, writeFile, readFile, access } from 'node:fs/promises';
import path from 'node:path';
import { createEmptyManifest, type ProofManifest } from './index.js';

export const AGENTPROOF_DIR = '.agentproof';
export const CONFIG_FILE = 'config.json';
export const MANIFEST_FILE = 'manifest.json';

export interface AgentProofConfig {
  version: number;
  createdAt: string;
  objective?: string;
  agent?: string;
}

export interface InitResult {
  dir: string;
  configPath: string;
  manifestPath: string;
  created: boolean;
  alreadyExisted: boolean;
}

async function exists(p: string): Promise<boolean> {
  try { await access(p); return true; } catch { return false; }
}

export async function initProject(cwd: string = process.cwd()): Promise<InitResult> {
  const dir = path.join(cwd, AGENTPROOF_DIR);
  const configPath = path.join(dir, CONFIG_FILE);
  const manifestPath = path.join(dir, MANIFEST_FILE);
  const alreadyExisted = await exists(dir);
  await mkdir(dir, { recursive: true });

  if (!(await exists(configPath))) {
    const config: AgentProofConfig = { version: 1, createdAt: new Date().toISOString() };
    await writeFile(configPath, JSON.stringify(config, null, 2) + '\n', 'utf8');
  }
  if (!(await exists(manifestPath))) {
    const manifest: ProofManifest = { ...createEmptyManifest(), createdAt: new Date().toISOString() };
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  }
  return { dir, configPath, manifestPath, created: !alreadyExisted, alreadyExisted };
}

export async function loadManifest(cwd: string = process.cwd()): Promise<ProofManifest> {
  const p = path.join(cwd, AGENTPROOF_DIR, MANIFEST_FILE);
  const raw = await readFile(p, 'utf8');
  return JSON.parse(raw) as ProofManifest;
}
