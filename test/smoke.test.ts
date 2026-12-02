import { describe, it, expect } from 'vitest';
import { createEmptyManifest, CORE_VERSION } from '../src/core/index.js';

describe('core scaffold', () => {
  it('creates an empty manifest', () => {
    const m = createEmptyManifest();
    expect(m.version).toBe(1);
    expect(m.entries).toEqual([]);
  });
  it('exposes a version', () => {
    expect(CORE_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
