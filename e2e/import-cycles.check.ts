import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path/posix';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

/**
 * Modules that import each other in a circle load in an order that any new
 * import elsewhere can change, and the one that loads too early finds a class
 * undefined. So the circles of the app may only shrink. When they do, lower
 * the numbers.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * Modules in the largest group in which each one leads to every other, and in
 * all such groups. The app had 62 and 114 when the check came; the rest is
 * room for the branches that were open then.
 */
const LARGEST_KNOT = 80;
const IN_KNOTS = 132;

type Imports = ReadonlyMap<string, readonly string[]>;

/** Whether an import or export brings types alone: it is gone at run time. */
function typesOnly(node: ts.ImportDeclaration | ts.ExportDeclaration): boolean {
  const clause = ts.isImportDeclaration(node) ? node.importClause : node;
  if (!clause || clause.isTypeOnly) {
    return !!clause;
  }
  const isImport = ts.isImportClause(clause);
  const named = isImport ? clause.namedBindings : clause.exportClause;
  const names = named && 'elements' in named ? [...named.elements] : [];
  return (
    names.length > 0 &&
    names.every(({ isTypeOnly }) => isTypeOnly) &&
    !(isImport && clause.name)
  );
}

/** What a module imports. `import()` counts: it hides a circle, it does not open it. */
function importsOf(source: string): string[] {
  const found: ts.Expression[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier && !typesOnly(node)) {
        found.push(node.moduleSpecifier);
      }
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      found.push(node.arguments[0]);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile('module.ts', source, ts.ScriptTarget.Latest));
  return found.filter(ts.isStringLiteralLike).map(({ text }) => text);
}

/** The modules of the app with the modules of the app each one imports. */
function appImports(): Imports {
  const modules = new Set(
    globSync('src/**/*.ts', { cwd: ROOT }).filter(
      (path) => !/\.(spec|d)\.ts$|\/__tests__\/|^src\/test/.test(path),
    ),
  );
  return new Map(
    [...modules].map((path) => [
      path,
      importsOf(readFileSync(join(ROOT, path), 'utf8'))
        .filter((name) => /^(\.|src\/)/.test(name))
        .map((name) => (name[0] === '.' ? join(dirname(path), name) : name))
        .flatMap((name) => [`${name}.ts`, `${name}/index.ts`])
        .filter((name) => modules.has(name)),
    ]),
  );
}

/** The groups of modules in which each one leads to every other, the largest first. */
function knotsOf(imports: Imports): string[][] {
  const reached = new Map<string, Set<string>>();
  for (const start of imports.keys()) {
    const seen = new Set<string>();
    const open = [start];
    for (let path = open.pop(); path !== undefined; path = open.pop()) {
      for (const next of imports.get(path) ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          open.push(next);
        }
      }
    }
    reached.set(start, seen);
  }
  const knots = new Map<string, string[]>();
  for (const [path, others] of reached) {
    if (others.has(path)) {
      const knot = [...others].filter((other) => reached.get(other)?.has(path));
      knots.set(knot.sort().join(), knot);
    }
  }
  return [...knots.values()].sort((a, b) => b.length - a.length);
}

describe('modules that import each other in a circle', () => {
  test('are found through values and import(), not through types', () => {
    assert.deepEqual(
      importsOf(`
        import type { A } from './type';
        import { type B, type C } from './types';
        export type { D } from './exported-type';
        import { type E, f } from './mixed';
        import g from './default';
        import './side-effect';
        export * from './exported';
        void (() => import('./later'));
      `),
      ['./mixed', './default', './side-effect', './exported', './later'],
    );
    assert.deepEqual(
      knotsOf(
        new Map([
          ['a', ['b']],
          ['b', ['c', 'd']],
          ['c', ['a']],
          ['d', ['e']],
          ['e', ['d', 'f']],
          ['f', []],
        ]),
      ),
      [
        ['a', 'b', 'c'],
        ['d', 'e'],
      ],
    );
  });

  test('do not become more', () => {
    const imports = appImports();
    // Else the names no longer lead to modules, and nothing would be found.
    assert.ok([...imports.values()].flat().length > imports.size);
    const knots = knotsOf(imports);
    const largest = knots[0] ?? [];
    const all = knots.flat();
    assert.ok(
      largest.length <= LARGEST_KNOT,
      `${largest.length} modules lead to each other, at most ${LARGEST_KNOT} may:\n${largest.join('\n')}`,
    );
    assert.ok(
      all.length <= IN_KNOTS,
      `${all.length} modules lie on a circle, at most ${IN_KNOTS} may:\n${all.join('\n')}`,
    );
  });
});
