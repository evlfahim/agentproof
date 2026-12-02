export const CORE_VERSION = '0.1.0';

export interface ProofManifest {
  version: number;
  objective?: string;
  agent?: string;
  createdAt?: string;
  entries: unknown[];
}

export function createEmptyManifest(): ProofManifest {
  return { version: 1, entries: [] };
}

export * from './init.js';
