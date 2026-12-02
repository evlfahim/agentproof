import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseSessionLog, estimateCost, estimateCosts, MODEL_PRICING } from '../src/core/cost.js';
import { initProject } from '../src/core/init.js';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'ap-cost-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe('parseSessionLog', () => {
  it('parses JSONL usage lines', () => {
    const raw = '{"model":"gpt-4o","usage":{"inputTokens":100,"outputTokens":50}}\n{"model":"gpt-4o","usage":{"prompt_tokens":10,"completion_tokens":5}}\nnot json\n';
    const usages = parseSessionLog(raw);
    expect(usages).toHaveLength(2);
    expect(usages[0]).toEqual({ model: 'gpt-4o', inputTokens: 100, outputTokens: 50 });
    expect(usages[1].inputTokens).toBe(10);
  });
});

describe('estimateCost', () => {
  it('computes cost from pricing table', () => {
    const e = estimateCost('gpt-4o', 1_000_000, 1_000_000, 'env');
    expect(e.inputCostUsd).toBeCloseTo(2.5);
    expect(e.outputCostUsd).toBeCloseTo(10);
    expect(e.totalCostUsd).toBeCloseTo(12.5);
  });
  it('falls back to default pricing for unknown models', () => {
    const e = estimateCost('some-unknown-model', 1_000_000, 0, 'env');
    expect(e.pricing).toEqual(MODEL_PRICING['default']);
  });
});

describe('estimateCosts', () => {
  it('uses env vars when no session log', async () => {
    await initProject(dir);
    const e = await estimateCosts({ cwd: dir, env: { AGENTPROOF_MODEL: 'gpt-4o-mini', AGENTPROOF_INPUT_TOKENS: '1000', AGENTPROOF_OUTPUT_TOKENS: '500' } });
    expect(e.model).toBe('gpt-4o-mini');
    expect(e.inputTokens).toBe(1000);
    expect(e.totalCostUsd).toBeGreaterThan(0);
    const saved = JSON.parse(await readFile(path.join(dir, '.agentproof', 'cost.json'), 'utf8'));
    expect(saved.model).toBe('gpt-4o-mini');
    const manifest = JSON.parse(await readFile(path.join(dir, '.agentproof', 'manifest.json'), 'utf8'));
    expect(manifest.cost.model).toBe('gpt-4o-mini');
  });

  it('parses session log and aggregates', async () => {
    await initProject(dir);
    await writeFile(path.join(dir, 'session.jsonl'), '{"model":"gpt-4o","usage":{"inputTokens":100,"outputTokens":50}}\n{"model":"gpt-4o","usage":{"inputTokens":200,"outputTokens":100}}\n');
    const e = await estimateCosts({ cwd: dir, sessionLog: 'session.jsonl', env: {} });
    expect(e.source).toBe('session-log');
    expect(e.inputTokens).toBe(300);
    expect(e.outputTokens).toBe(150);
    expect(e.linesParsed).toBe(2);
  });
});
