import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { extractOutline } from '../../src/core/analysis/outline-extractor.js';
import { ensurePythonParser } from '../../src/core/analysis/python-outline.js';

let tmpDir: string;

function outlineFor(name: string, source: string) {
  const file = path.join(tmpDir, name);
  fs.writeFileSync(file, source);
  return extractOutline(file, tmpDir);
}

beforeAll(async () => {
  await ensurePythonParser();
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-py-outline-'));
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('extractPythonOutline via extractOutline', () => {
  it('captures function signatures with type hints and return type', () => {
    const { symbols } = outlineFor('a.py', 'def greet(name: str, times: int = 1) -> str:\n    return name\n');
    expect(symbols).toContainEqual({
      kind: 'function',
      name: 'greet',
      signature: 'greet(name: str, times: int = 1) -> str',
      exported: true,
    });
  });

  it('marks async functions and decorators', () => {
    const { symbols } = outlineFor('b.py', '@app.route\nasync def fetch(url: str) -> bytes:\n    return b""\n');
    expect(symbols[0]).toMatchObject({
      kind: 'function',
      signature: '@app.route async fetch(url: str) -> bytes',
    });
  });

  it('associates methods with their class and keeps class order', () => {
    const { symbols } = outlineFor(
      'c.py',
      [
        'class Service(Base):',
        '    def __init__(self, db: DB):',
        '        self.db = db',
        '    @staticmethod',
        '    def create() -> "Service":',
        '        return Service(None)',
        '    def _hidden(self):',
        '        pass',
      ].join('\n') + '\n',
    );
    const kinds = symbols.map((s) => `${s.kind}:${s.name}`);
    expect(kinds).toEqual(['class:Service', 'method:__init__', 'method:create', 'method:_hidden']);
    expect(symbols.find((s) => s.name === 'create')?.signature).toBe(
      '@staticmethod create() -> "Service"',
    );
  });

  it('emits module-level variables before functions and classes', () => {
    const { symbols } = outlineFor(
      'd.py',
      'MAX: int = 3\n\ndef run():\n    pass\n\nclass Job:\n    pass\n',
    );
    expect(symbols.map((s) => s.kind)).toEqual(['variable', 'function', 'class']);
    expect(symbols[0]).toMatchObject({ name: 'MAX', signature: 'MAX: int' });
  });

  it('treats underscore-prefixed names as non-exported', () => {
    const { symbols } = outlineFor('e.py', 'def _internal():\n    pass\n\ndef public():\n    pass\n');
    expect(symbols.find((s) => s.name === '_internal')?.exported).toBe(false);
    expect(symbols.find((s) => s.name === 'public')?.exported).toBe(true);
  });

  it('returns no symbols for a syntactically broken file without throwing', () => {
    const { symbols, language } = outlineFor('f.py', 'def (:\n');
    expect(language).toBe('python');
    expect(symbols).toEqual([]);
  });

  it('returns no symbols for a missing file', () => {
    expect(extractOutline(path.join(tmpDir, 'nope.py'), tmpDir).symbols).toEqual([]);
  });
});
