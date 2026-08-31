import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The tree-sitter Python grammar ships as a .wasm blob that tsc does not copy.
// It is vendored under src/ (so `npm run dev` works without a build) and mirrored
// into dist/ here so the published package carries it.
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const relPath = 'core/analysis/wasm/tree-sitter-python.wasm';
const from = join(root, 'src', relPath);
const to = join(root, 'dist', relPath);

mkdirSync(dirname(to), { recursive: true });
copyFileSync(from, to);
