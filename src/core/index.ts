export const CORE_VERSION = '0.1.0';

import type { RunEntry } from './record.js';
import type { CostEstimate } from './cost.js';
import type { RollbackPlan } from './rollback.js';

export interface ProofManifest {
  version: number;
  objective?: string;
  agent?: string;
  createdAt?: string;
  entries: RunEntry[];
  cost?: CostEstimate;
  rollback?: RollbackPlan;
}

export function createEmptyManifest(): ProofManifest {
  return { version: 1, entries: [] };
}

export * from './init.js';
export * from './record.js';
export * from './verify.js';
export * from './cost.js';
export * from './rollback.js';
export * from './integrity.js';
export * from './report.js';
export * from './serve.js';
