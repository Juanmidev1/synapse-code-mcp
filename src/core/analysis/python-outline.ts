import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Parser, Language, type Node, type Tree } from 'web-tree-sitter';
import { FileOutline, SymbolSignature } from '../../types/context.js';

const WASM_PATH = fileURLToPath(new URL('./wasm/tree-sitter-python.wasm', import.meta.url));

let parser: Parser | null = null;
let initPromise: Promise<void> | null = null;

// web-tree-sitter initialises its runtime WASM asynchronously; callers must await
// this once before any sync extractPythonOutline call. Repeated calls are cheap.
export function ensurePythonParser(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await Parser.init();
      const language = await Language.load(WASM_PATH);
      const instance = new Parser();
      instance.setLanguage(language);
      parser = instance;
    })().catch(() => {
      parser = null;
    });
  }
  return initPromise;
}

export function extractPythonOutline(absPath: string, relativePath: string): FileOutline {
  const empty: FileOutline = { relativePath, language: 'python', symbols: [] };
  if (!parser) return empty;

  let tree: Tree | null = null;
  try {
    tree = parser.parse(fs.readFileSync(absPath, 'utf-8'));
    if (!tree) return empty;
    const symbols = collectSymbols(tree.rootNode).filter((s) => s.name);
    return { relativePath, language: 'python', symbols };
  } catch {
    return empty;
  } finally {
    // web-tree-sitter allocates the syntax tree in WASM memory that the JS GC
    // cannot reclaim; every node's text is already copied into strings above.
    tree?.delete();
  }
}

function collectSymbols(root: Node): SymbolSignature[] {
  const symbols: SymbolSignature[] = [];
  const classNodes: Node[] = [];

  // Module-level variables and functions first, classes (with their methods)
  // last: the markdown formatters greedily attach trailing symbols to the
  // preceding class, so anything emitted after a class is mis-attributed.
  for (const node of root.namedChildren) {
    if (!node) continue;
    const variable = moduleVariable(node);
    if (variable) symbols.push(variable);

    const fn = unwrapDefinition(node, 'function_definition');
    if (fn) symbols.push(functionSymbol(node, fn, 'function'));

    const cls = unwrapDefinition(node, 'class_definition');
    if (cls) classNodes.push(cls);
  }

  for (const cls of classNodes) appendClass(cls, symbols);
  return symbols;
}

// Returns the target definition node, looking through a `decorated_definition`
// wrapper, or null when `node` is not that kind of definition.
function unwrapDefinition(node: Node, kind: string): Node | null {
  if (node.type === kind) return node;
  if (node.type === 'decorated_definition') {
    const definition = node.childForFieldName('definition');
    if (definition?.type === kind) return definition;
  }
  return null;
}

function appendClass(cls: Node, symbols: SymbolSignature[]): void {
  const name = cls.childForFieldName('name')?.text ?? '';
  const bases = cls.childForFieldName('superclasses')?.text ?? '';
  symbols.push({
    kind: 'class',
    name,
    signature: `${name}${bases}`,
    exported: isExported(name),
  });

  const body = cls.childForFieldName('body');
  if (!body) return;
  for (const member of body.namedChildren) {
    if (!member) continue;
    const fn = unwrapDefinition(member, 'function_definition');
    if (fn) symbols.push(functionSymbol(member, fn, 'method'));
  }
}

function functionSymbol(
  outer: Node,
  fn: Node,
  kind: 'function' | 'method',
): SymbolSignature {
  const name = fn.childForFieldName('name')?.text ?? '';
  const params = fn.childForFieldName('parameters')?.text ?? '()';
  const returnType = fn.childForFieldName('return_type')?.text;
  const asyncPrefix = fn.children.some((c) => c?.type === 'async') ? 'async ' : '';
  const decorators = decoratorPrefix(outer);
  const returns = returnType ? ` -> ${returnType}` : '';
  return {
    kind,
    name,
    signature: `${decorators}${asyncPrefix}${name}${params}${returns}`,
    exported: kind === 'method' ? false : isExported(name),
  };
}

function decoratorPrefix(node: Node): string {
  if (node.type !== 'decorated_definition') return '';
  const names = node.children
    .filter((c) => c?.type === 'decorator')
    .map((c) => `@${c?.namedChild(0)?.text ?? ''}`);
  return names.length ? `${names.join(' ')} ` : '';
}

function moduleVariable(node: Node): SymbolSignature | null {
  if (node.type !== 'expression_statement') return null;
  const assignment = node.namedChild(0);
  if (assignment?.type !== 'assignment') return null;
  const left = assignment.childForFieldName('left');
  if (left?.type !== 'identifier') return null;
  const name = left.text;
  const annotation = assignment.childForFieldName('type')?.text;
  return {
    kind: 'variable',
    name,
    signature: annotation ? `${name}: ${annotation}` : name,
    exported: isExported(name),
  };
}

function isExported(name: string): boolean {
  return !name.startsWith('_');
}
