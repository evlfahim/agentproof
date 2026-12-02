import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { AGENTPROOF_DIR, loadManifest } from './init.js';
import type { ProofManifest } from './index.js';

export const COST_FILE = 'cost.json';

export interface ModelPricing {
  inputPer1M: number;
  outputPer1M: number;
}

// USD per 1M tokens (input, output). Approximate list prices; override via config/env.
export const MODEL_PRICING: Record<string, ModelPricing> = {
  'gpt-4o': { inputPer1M: 2.5, outputPer1M: 10 },
  'gpt-4o-mini': { inputPer1M: 0.15, outputPer1M: 0.6 },
  'gpt-4-turbo': { inputPer1M: 10, outputPer1M: 30 },
  'o1': { inputPer1M: 15, outputPer1M: 60 },
  'claude-3-5-sonnet': { inputPer1M: 3, outputPer1M: 15 },
  'claude-3-5-haiku': { inputPer1M: 0.8, outputPer1M: 4 },
  'claude-3-opus': { inputPer1M: 15, outputPer1M: 75 },
  'gemini-1.5-pro': { inputPer1M: 1.25, outputPer1M: 5 },
  'default': { inputPer1M: 1, outputPer1M: 3 },
};

export interface TokenUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface CostEstimate {
  id: string;
  createdAt: string;
  source: 'session-log' | 'env' | 'default';
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  inputCostUsd: number;
  outputCostUsd: number;
  totalCostUsd: number;
  pricing: ModelPricing;
  linesParsed: number;
}

function pricingFor(model: string): ModelPricing {
  const key = model.toLowerCase();
  if (MODEL_PRICING[key]) return MODEL_PRICING[key];
  for (const k of Object.keys(MODEL_PRICING)) {
    if (k !== 'default' && key.includes(k)) return MODEL_PRICING[k];
  }
  return MODEL_PRICING['default'];
}

export function parseSessionLog(raw: string): TokenUsage[] {
  const out: TokenUsage[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let obj: any;
    try { obj = JSON.parse(trimmed); } catch { continue; }
    const model = String(obj.model ?? obj.model_name ?? obj.agent ?? 'default');
    const usage = obj.usage ?? obj.tokenUsage ?? obj;
    const input = Number(usage.inputTokens ?? usage.prompt_tokens ?? usage.promptTokens ?? usage.input ?? 0);
    const output = Number(usage.outputTokens ?? usage.completion_tokens ?? usage.completionTokens ?? usage.output ?? 0);
    if (!Number.isFinite(input) || !Number.isFinite(output)) continue;
    if (input === 0 && output === 0) continue;
    out.push({ model, inputTokens: input, outputTokens: output });
  }
  return out;
}

export function estimateCost(model: string, inputTokens: number, outputTokens: number, source: CostEstimate['source'], linesParsed = 0): CostEstimate {
  const pricing = pricingFor(model);
  const inputCostUsd = (inputTokens / 1_000_000) * pricing.inputPer1M;
  const outputCostUsd = (outputTokens / 1_000_000) * pricing.outputPer1M;
  return {
    id: `cost-${Date.now()}`,
    createdAt: new Date().toISOString(),
    source,
    model,
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    inputCostUsd: round(inputCostUsd),
    outputCostUsd: round(outputCostUsd),
    totalCostUsd: round(inputCostUsd + outputCostUsd),
    pricing,
    linesParsed,
  };
}

function round(n: number): number { return Math.round(n * 1e6) / 1e6; }

export interface CostOptions {
  sessionLog?: string;
  model?: string;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
}

export async function estimateCosts(opts: CostOptions = {}): Promise<CostEstimate> {
  const cwd = opts.cwd ?? process.cwd();
  const env = opts.env ?? process.env;
  let model = opts.model ?? env.AGENTPROOF_MODEL ?? 'default';
  let inputTokens = Number(env.AGENTPROOF_INPUT_TOKENS ?? 0);
  let outputTokens = Number(env.AGENTPROOF_OUTPUT_TOKENS ?? 0);
  let source: CostEstimate['source'] = 'env';
  let linesParsed = 0;

  if (opts.sessionLog) {
    const filePath = path.resolve(cwd, opts.sessionLog);
    const raw = await readFile(filePath, 'utf8');
    const usages = parseSessionLog(raw);
    linesParsed = usages.length;
    if (usages.length) {
      // aggregate; use the most frequent model, else first
      const counts = new Map<string, number>();
      for (const u of usages) counts.set(u.model, (counts.get(u.model) ?? 0) + 1);
      model = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
      inputTokens = usages.reduce((s, u) => s + u.inputTokens, 0);
      outputTokens = usages.reduce((s, u) => s + u.outputTokens, 0);
      source = 'session-log';
    } else {
      source = 'session-log';
    }
  }

  if (!Number.isFinite(inputTokens)) inputTokens = 0;
  if (!Number.isFinite(outputTokens)) outputTokens = 0;
  if (inputTokens === 0 && outputTokens === 0 && !opts.sessionLog) source = 'default';

  const estimate = estimateCost(model, inputTokens, outputTokens, source, linesParsed);

  const outPath = path.join(cwd, AGENTPROOF_DIR, COST_FILE);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, JSON.stringify(estimate, null, 2) + '\n', 'utf8');

  // store in manifest
  let manifest: ProofManifest;
  try {
    manifest = await loadManifest(cwd);
  } catch {
    manifest = { version: 1, entries: [] };
  }
  manifest.cost = estimate;
  await writeFile(path.join(cwd, AGENTPROOF_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  return estimate;
}
