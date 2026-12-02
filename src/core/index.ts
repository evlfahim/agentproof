export const CORE_VERSION = '0.1.0';

import type { RunEntry } from './record.js';

export interface ProofManifest {
  version: number;
  objective?: string;
  agent?: string;
  createdAt?: string;
  entries: RunEntry[];
}

export function createEmptyManifest(): ProofManifest {
  return { version: 1, entries: [] };
}

export * from './init.js';
export * from './record.js';
export * from './verify.js';
