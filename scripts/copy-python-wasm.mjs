import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The tree-sitter Python grammar is vendored under src/ (so `npm run dev` works
// without a build) and mirrored into dist/ here so the published package carries
// it. tsc does not copy non-.ts assets, hence this step.
//
// The vendored file is `tree-sitter-python.wasm` taken verbatim from the
// tree-sitter-python@0.23.6 npm tarball. To refresh it: `npm pack tree-sitter-python@<version>`,
// extract, and copy its `tree-sitter-python.wasm` over src/core/analysis/wasm/.
// That package is not a dependency — only this single file is needed.
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const relPath = 'core/analysis/wasm/tree-sitter-python.wasm';
const from = join(root, 'src', relPath);
const to = join(root, 'dist', relPath);

mkdirSync(dirname(to), { recursive: true });
copyFileSync(from, to);
