/**
 * Finds the styles of the base that `tastyStatic(base, styles)` extends.
 *
 * The base is found through what its identifier refers to, never by name: a
 * variable in scope, or an import followed to the module that exports it.
 * That module is read from disk and evaluated statically, whether or not the
 * bundler has transformed it yet, so the result is the same in any build
 * order, and a same-named style in another file is never picked up.
 *
 * A base can be:
 * - a `tastyStatic(styles)` or `tastyStatic(base, styles)` call;
 * - a StaticStyle the plugin already compiled: `{ className, styles }`, or
 *   `(_$i(…), { className, styles })` in inject mode (a built package);
 * - another name for one of those (`const base = card`), an import, a
 *   re-export (`export { card } from`, `export * from`), or a member of a
 *   namespace import (`tastyStatic(ui.card, …)`).
 */

import * as fs from 'fs';
import * as path from 'path';

import * as t from '@babel/types';

import type { RecipeStyles, Styles } from '@tastyle/core';
import { mergeStyles, resolveRecipesWith } from '@tastyle/core/internal/build';

import { resolveImport } from './module-resolver';
import type { ResolveImportOption } from './module-resolver';
import { evaluateObjectExpression } from './static-eval';
import type { Fail } from './static-eval';

import type { NodePath } from '@babel/core';

type Scope = NodePath['scope'];

/** Why a base can't be found; the plugin reports it at the extension call. */
export class StaticBaseError extends Error {}

export interface StaticBaseContext {
  recipes: Record<string, RecipeStyles> | null;
  /** The plugin's `resolve` option */
  resolve?: ResolveImportOption;
  /** Parses a module the base lookup reads. */
  parse: (code: string, file: string) => t.File;
}

/** A file the lookup is in, and what a name refers to there. */
interface Site {
  file: string;
  lookup: (name: string) => Definition | undefined;
}

/** What a name refers to. */
type Definition =
  | { kind: 'value'; name: string; node: t.Node; site: Site }
  | {
      kind: 'import';
      name: string;
      source: string;
      /** The export name, `'default'`, or `'*'` for the namespace */
      imported: string;
      node: t.Node;
      site: Site;
    }
  | { kind: 'other'; name: string; node: t.Node; site: Site; what: string };

interface ModuleRef {
  kind: 'module';
  file: string;
}

/**
 * Whether `callee` is `tastyStatic`. Its name in the file doesn't matter, only
 * the one it is imported by: a file can rename it, read it from a namespace
 * (`ui.tastyStatic`), or import it from a module that re-exports it.
 */
export function isTastyStatic(callee: t.Node, site: Site): boolean {
  const isMember =
    t.isMemberExpression(callee) && memberName(callee) === 'tastyStatic';
  const name = isMember ? callee.object : callee;

  if (!t.isIdentifier(name)) return false;

  const definition = site.lookup(name.name);

  if (definition?.kind === 'import') {
    return isMember || definition.imported === 'tastyStatic';
  }

  if (isMember || name.name !== 'tastyStatic') return false;
  // A tool can add the import after this plugin.
  if (!definition) return true;

  // `const { tastyStatic } = require(…)`, or `= require(…).tastyStatic`. Another
  // variable, a function or a parameter with the name is not Tasty's.
  const { node } = definition;

  return (
    t.isMemberExpression(node) ||
    (t.isVariableDeclarator(node) && t.isObjectPattern(node.id))
  );
}

/**
 * The styles of the base `node` names, as the base's own `tastyStatic()` call
 * compiles them. `scope` and `file` are where the extension call is.
 */
export function resolveBaseStyles(
  node: t.Node,
  scope: Scope,
  file: string,
  context: StaticBaseContext,
): Styles {
  return evaluateBase(node, scopeSite(scope, file), context, new Set());
}

function evaluateBase(
  node: t.Node,
  site: Site,
  context: StaticBaseContext,
  chain: Set<t.Node>,
): Styles {
  const expression = unwrap(node);

  if (t.isIdentifier(expression) || t.isMemberExpression(expression)) {
    const ref = resolveReference(expression, site, context);

    if (ref.kind === 'module') {
      throw siteError(
        site,
        expression,
        `'${describe(expression)}' is a module namespace, not a StaticStyle`,
      );
    }

    return evaluateDefinition(ref, context, chain);
  }

  const fail = siteFail(site);

  if (
    t.isCallExpression(expression) &&
    isTastyStatic(expression.callee, site)
  ) {
    const [first, second] = expression.arguments;

    if (t.isObjectExpression(first)) {
      return resolveRecipesWith(
        evaluateObjectExpression(first, fail) as Styles,
        context.recipes,
      );
    }

    if (
      (t.isIdentifier(first) || t.isMemberExpression(first)) &&
      t.isObjectExpression(second)
    ) {
      const base = evaluateBase(first, site, context, chain);
      const overrides = evaluateObjectExpression(second, fail) as Styles;

      return resolveRecipesWith(mergeStyles(base, overrides), context.recipes);
    }

    throw fail(
      expression,
      'A base must be a tastyStatic(styles) or tastyStatic(base, styles) call; ' +
        'tastyStatic(selector, styles) returns nothing',
    );
  }

  // A StaticStyle the plugin already compiled.
  if (t.isObjectExpression(expression)) {
    const styles = staticStyleProperty(expression, 'styles');

    if (
      t.isObjectExpression(styles) &&
      t.isStringLiteral(staticStyleProperty(expression, 'className'))
    ) {
      return evaluateObjectExpression(styles, fail) as Styles;
    }
  }

  // Inject mode compiles to `(_$i(id, css), { className, styles })`.
  if (t.isSequenceExpression(expression)) {
    const last = expression.expressions[expression.expressions.length - 1];

    return evaluateBase(last, site, context, chain);
  }

  throw fail(expression, 'A base must be a StaticStyle from tastyStatic()');
}

function evaluateDefinition(
  definition: Definition,
  context: StaticBaseContext,
  chain: Set<t.Node>,
): Styles {
  if (definition.kind === 'other') {
    throw siteError(
      definition.site,
      definition.node,
      `'${definition.name}' is ${definition.what}, not a StaticStyle`,
    );
  }

  if (chain.has(definition.node)) {
    throw siteError(
      definition.site,
      definition.node,
      `Base StaticStyle '${definition.name}' extends itself`,
    );
  }

  chain.add(definition.node);

  try {
    return evaluateBase(definition.node, definition.site, context, chain);
  } finally {
    chain.delete(definition.node);
  }
}

/** What an identifier or `namespace.member` refers to, imports followed. */
function resolveReference(
  node: t.Identifier | t.MemberExpression,
  site: Site,
  context: StaticBaseContext,
): Exclude<Definition, { kind: 'import' }> | ModuleRef {
  if (t.isIdentifier(node)) {
    const definition = site.lookup(node.name);

    if (!definition) {
      throw siteError(
        site,
        node,
        `Cannot find base StaticStyle '${node.name}': it is neither ` +
          'defined in this file nor imported into it',
      );
    }

    return follow(definition, context);
  }

  const property = memberName(node);
  const object = unwrap(node.object);

  if (
    property === null ||
    !(t.isIdentifier(object) || t.isMemberExpression(object))
  ) {
    throw siteError(
      site,
      node,
      `'${describe(node)}' can't be read at build time: a base must be a ` +
        'name, or a member of a namespace import (`ns.name`)',
    );
  }

  const owner = resolveReference(object, site, context);

  if (owner.kind !== 'module') {
    throw siteError(
      site,
      node,
      `'${describe(node)}' reads a property of a value; a base must be a ` +
        'name, or a member of a namespace import (`ns.name`)',
    );
  }

  const definition = findExport(owner.file, property, context, new Set());

  if (!definition) {
    throw siteError(
      site,
      node,
      `${display(owner.file)} does not export '${property}'`,
    );
  }

  return follow(definition, context);
}

/** Follows imports and re-exports to the definition they lead to. */
function follow(
  definition: Definition,
  context: StaticBaseContext,
): Exclude<Definition, { kind: 'import' }> | ModuleRef {
  let current = definition;
  const hops = new Set<t.Node>();

  while (current.kind === 'import') {
    if (hops.has(current.node)) {
      throw siteError(
        current.site,
        current.node,
        `The import of '${current.name}' re-exports itself`,
      );
    }

    hops.add(current.node);

    const file = resolveModule(current, context);

    if (current.imported === '*') return { kind: 'module', file };

    const found = findExport(file, current.imported, context, new Set());

    if (!found) {
      throw siteError(
        current.site,
        current.node,
        `${display(file)} does not export '${current.imported}'` +
          (current.imported === current.name
            ? ''
            : ` (imported as '${current.name}')`),
      );
    }

    current = found;
  }

  return current;
}

function resolveModule(
  definition: Extract<Definition, { kind: 'import' }>,
  context: StaticBaseContext,
): string {
  let file: string | null;

  try {
    file = resolveImport(
      definition.source,
      definition.site.file,
      context.resolve,
    );
  } catch (error) {
    throw siteError(definition.site, definition.node, (error as Error).message);
  }

  if (!file) {
    throw siteError(
      definition.site,
      definition.node,
      `Cannot resolve '${definition.source}', imported as base StaticStyle ` +
        `'${definition.name}'. The Babel plugin follows relative paths, ` +
        'tsconfig.json or jsconfig.json "paths" and "baseUrl", package.json ' +
        '"imports" and "exports", and node_modules; for another alias, give ' +
        'it a `resolve` option',
    );
  }

  return file;
}

// ---------------------------------------------------------------------------
// The file being transformed: Babel's scope
// ---------------------------------------------------------------------------

export function scopeSite(scope: Scope, file: string): Site {
  return {
    file,
    lookup: (name) => bindingDefinition(scope, name, file),
  };
}

function bindingDefinition(
  scope: Scope,
  name: string,
  file: string,
): Definition | undefined {
  const binding = scope.getBinding(name);

  if (!binding) return undefined;

  const bindingPath = binding.path;
  const node = bindingPath.node;
  const site = scopeSite(bindingPath.scope, file);

  if (t.isVariableDeclarator(node)) {
    if (!t.isIdentifier(node.id)) {
      return { kind: 'other', name, node, site, what: 'a destructured value' };
    }

    return node.init
      ? { kind: 'value', name, node: node.init, site }
      : { kind: 'other', name, node, site, what: 'a variable with no value' };
  }

  if (
    t.isImportSpecifier(node) ||
    t.isImportDefaultSpecifier(node) ||
    t.isImportNamespaceSpecifier(node)
  ) {
    const declaration = bindingPath.parent as t.ImportDeclaration;

    return importDefinition(name, node, declaration, site);
  }

  return {
    kind: 'other',
    name,
    node,
    site,
    what: BINDING_KINDS[binding.kind] ?? 'not a variable',
  };
}

const BINDING_KINDS: Record<string, string> = {
  hoisted: 'a function',
  param: 'a parameter',
  local: 'a function or class name',
};

function importDefinition(
  name: string,
  specifier:
    t.ImportSpecifier | t.ImportDefaultSpecifier | t.ImportNamespaceSpecifier,
  declaration: t.ImportDeclaration,
  site: Site,
): Definition {
  if (
    declaration.importKind === 'type' ||
    declaration.importKind === 'typeof' ||
    (t.isImportSpecifier(specifier) && specifier.importKind === 'type')
  ) {
    return {
      kind: 'other',
      name,
      node: specifier,
      site,
      what: 'a type-only import',
    };
  }

  return {
    kind: 'import',
    name,
    source: declaration.source.value,
    imported: t.isImportSpecifier(specifier)
      ? exportName(specifier.imported)
      : t.isImportDefaultSpecifier(specifier)
        ? 'default'
        : '*',
    node: specifier,
    site,
  };
}

// ---------------------------------------------------------------------------
// Other modules: their top level, read from disk
// ---------------------------------------------------------------------------

interface ModuleInfo {
  site: Site;
  exports: Map<string, Definition>;
  /** `export * from` statements */
  starExports: { source: string; node: t.Node }[];
}

const moduleCache = new Map<
  string,
  { mtimeMs: number; size: number; info: ModuleInfo }
>();

function readModule(file: string, context: StaticBaseContext): ModuleInfo {
  const stat = fs.statSync(file);
  const cached = moduleCache.get(file);

  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached.info;
  }

  let ast: t.File;

  try {
    ast = context.parse(fs.readFileSync(file, 'utf8'), file);
  } catch (error) {
    throw new StaticBaseError(
      `Cannot read ${display(file)} for a base StaticStyle: ` +
        (error as Error).message,
    );
  }

  const info = collectModule(file, ast.program);

  moduleCache.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, info });

  return info;
}

function collectModule(file: string, program: t.Program): ModuleInfo {
  const declarations = new Map<string, Definition>();
  const exports = new Map<string, Definition>();
  const starExports: ModuleInfo['starExports'] = [];
  const site: Site = { file, lookup: (name) => declarations.get(name) };

  /** Records a declaration's names; returns them. */
  const declare = (declaration: t.Node | null | undefined): string[] => {
    if (t.isVariableDeclaration(declaration)) {
      return declaration.declarations.flatMap((declarator) => {
        if (!t.isIdentifier(declarator.id)) return [];

        const name = declarator.id.name;

        declarations.set(
          name,
          declarator.init
            ? { kind: 'value', name, node: declarator.init, site }
            : {
                kind: 'other',
                name,
                node: declarator,
                site,
                what: 'a variable with no value',
              },
        );

        return [name];
      });
    }

    if (
      (t.isFunctionDeclaration(declaration) ||
        t.isClassDeclaration(declaration)) &&
      declaration.id
    ) {
      const name = declaration.id.name;

      declarations.set(name, {
        kind: 'other',
        name,
        node: declaration,
        site,
        what: t.isFunctionDeclaration(declaration) ? 'a function' : 'a class',
      });

      return [name];
    }

    return [];
  };

  /** `export { local as name }`, resolved once every declaration is known */
  const localExports: [name: string, local: string, node: t.Node][] = [];

  for (const statement of program.body) {
    if (t.isImportDeclaration(statement)) {
      for (const specifier of statement.specifiers) {
        const name = specifier.local.name;

        declarations.set(
          name,
          importDefinition(name, specifier, statement, site),
        );
      }
    } else if (t.isExportNamedDeclaration(statement)) {
      if (statement.exportKind === 'type') continue;

      for (const name of declare(statement.declaration)) {
        localExports.push([name, name, statement]);
      }

      const source = statement.source?.value;

      for (const specifier of statement.specifiers) {
        if (t.isExportSpecifier(specifier)) {
          if (specifier.exportKind === 'type') continue;

          const name = exportName(specifier.exported);
          const local = exportName(specifier.local);

          if (source === undefined) {
            localExports.push([name, local, specifier]);
          } else {
            exports.set(name, {
              kind: 'import',
              name,
              source,
              imported: local,
              node: specifier,
              site,
            });
          }
        } else if (
          t.isExportNamespaceSpecifier(specifier) &&
          source !== undefined
        ) {
          const name = exportName(specifier.exported);

          exports.set(name, {
            kind: 'import',
            name,
            source,
            imported: '*',
            node: specifier,
            site,
          });
        }
      }
    } else if (t.isExportDefaultDeclaration(statement)) {
      const declaration = statement.declaration;

      if (t.isIdentifier(declaration)) {
        localExports.push(['default', declaration.name, statement]);
      } else if (declare(declaration).length === 0) {
        exports.set('default', {
          kind: 'value',
          name: 'default',
          node: declaration,
          site,
        });
      } else {
        exports.set('default', {
          kind: 'other',
          name: 'default',
          node: declaration,
          site,
          what: 'not a StaticStyle',
        });
      }
    } else if (t.isExportAllDeclaration(statement)) {
      if (statement.exportKind === 'type') continue;

      // ESTree-style `export * as ns from` keeps the name on the declaration.
      const exported = (
        statement as { exported?: t.Identifier | t.StringLiteral | null }
      ).exported;

      if (exported) {
        const name = exportName(exported);

        exports.set(name, {
          kind: 'import',
          name,
          source: statement.source.value,
          imported: '*',
          node: statement,
          site,
        });
      } else {
        starExports.push({ source: statement.source.value, node: statement });
      }
    } else {
      declare(statement);
    }
  }

  for (const [name, local, node] of localExports) {
    exports.set(
      name,
      declarations.get(local) ?? {
        kind: 'other',
        name,
        node,
        site,
        what: 'not declared in its module',
      },
    );
  }

  return { site, exports, starExports };
}

/**
 * What `file` exports as `name`, including through `export * from`, or
 * `undefined` when it exports no such name.
 */
function findExport(
  file: string,
  name: string,
  context: StaticBaseContext,
  visited: Set<string>,
): Definition | undefined {
  const info = readModule(file, context);
  const definition = info.exports.get(name);

  if (definition) return definition;

  // `export * from` never re-exports `default`; a cycle of them adds nothing.
  if (name === 'default' || visited.has(file)) return undefined;

  visited.add(file);

  for (const { source, node } of info.starExports) {
    const target = resolveModule(
      { kind: 'import', name, source, imported: '*', node, site: info.site },
      context,
    );
    const found = findExport(target, name, context, visited);

    if (found) return found;
  }

  return undefined;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Drops what types and parentheses wrap around an expression. */
function unwrap(node: t.Node): t.Node {
  let current = node;

  while (
    t.isTSAsExpression(current) ||
    t.isTSSatisfiesExpression(current) ||
    t.isTSNonNullExpression(current) ||
    t.isTSTypeAssertion(current) ||
    t.isParenthesizedExpression(current)
  ) {
    current = current.expression;
  }

  return current;
}

export function exportName(node: t.Identifier | t.StringLiteral): string {
  return t.isIdentifier(node) ? node.name : node.value;
}

function memberName(node: t.MemberExpression): string | null {
  if (!node.computed && t.isIdentifier(node.property)) {
    return node.property.name;
  }

  return t.isStringLiteral(node.property) ? node.property.value : null;
}

function staticStyleProperty(
  node: t.ObjectExpression,
  key: 'className' | 'styles',
): t.Node | undefined {
  for (const property of node.properties) {
    if (
      t.isObjectProperty(property) &&
      !property.computed &&
      (t.isIdentifier(property.key, { name: key }) ||
        t.isStringLiteral(property.key, { value: key }))
    ) {
      return property.value;
    }
  }

  return undefined;
}

function describe(node: t.Node): string {
  const expression = unwrap(node);

  if (t.isIdentifier(expression)) return expression.name;

  if (t.isMemberExpression(expression)) {
    const property = memberName(expression);

    return `${describe(expression.object)}.${property ?? '[…]'}`;
  }

  return expression.type;
}

/** A path for messages: relative to the working folder when inside it. */
function display(file: string): string {
  const relative = path.relative(process.cwd(), file);

  return relative && !relative.startsWith('..') && !path.isAbsolute(relative)
    ? relative
    : file;
}

function siteError(site: Site, node: t.Node, message: string): Error {
  const loc = node.loc?.start;
  const where = loc
    ? `${display(site.file)}:${loc.line}:${loc.column + 1}`
    : display(site.file);

  return new StaticBaseError(`${message} (${where})`);
}

function siteFail(site: Site): Fail {
  return (node, message) => siteError(site, node, message);
}
