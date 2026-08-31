import { describe, it, expect, vi } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

// Force the tree-sitter path to look unavailable so extractOutline must fall
// back to the regex generic extractor for .py files.
vi.mock('../../src/core/analysis/python-outline.js', () => ({
  ensurePythonParser: () => Promise.resolve(),
  extractPythonOutline: (_absPath: string, relativePath: string) => ({
    relativePath,
    language: 'python',
    symbols: [],
  }),
}));

import { extractOutline } from '../../src/core/analysis/outline-extractor.js';

describe('extractOutline — Python regex fallback', () => {
  it('extracts def names via regex when tree-sitter yields nothing', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-py-fallback-'));
    try {
      const file = path.join(tmpDir, 'g.py');
      fs.writeFileSync(file, 'def greet(name: str) -> str:\n    return name\n');

      const { language, symbols } = extractOutline(file, tmpDir);

      expect(language).toBe('python');
      // Regex signature drops the return annotation and cannot tell exports apart.
      expect(symbols).toContainEqual({
        kind: 'function',
        name: 'greet',
        signature: 'greet(name: str)',
        exported: false,
      });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
