import type { TSESTree } from '@typescript-eslint/utils';
import type { RuleContext, Scope } from '@typescript-eslint/utils/ts-eslint';
import type { ResolvedConfig, StyleFunctionConfig } from './types.js';
import { loadConfig, warnOnce } from './config.js';
import {
  BASE_STYLES,
  CSS_LIBRARY,
  DEFAULT_IMPORT_SOURCES,
  KNOWN_CSS_PROPERTIES,
  KNOWN_TASTY_PROPERTIES,
  SHORTHAND_MAPPING,
  SPECIAL_STYLE_KEYS,
} from './constants.js';
import {
  findProperty,
  getKeyName,
  getStringValue,
  objectEntries,
  outermostExpression,
  unwrapExpression,
  valueDefinition,
  wildcardPattern,
} from './utils.js';
import {
  finishJSXAnalysis,
  isTypeAwareJSX,
  jsxPropKind,
  type PropKind,
} from './type-aware-jsx.js';
import {
  isModuleTastyComponent,
  type ModuleFiles,
} from './module-components.js';
import { gateJSXReports } from './jsx-report-gate.js';
import {
  isSelectorKey,
  isStateNotation,
  isUnconditionalState,
} from './parsers/state-key-parser.js';
import { aliasNameWarnings } from './tasty-warnings.js';

/**
 * Every object is considered, then TastyContext gates it by its actual context.
 * Narrow ancestry selectors miss nested shared styles and wrapped JSX values.
 */
export const STYLE_OBJECT_SELECTORS = ['ObjectExpression'] as const;

/** One listener per object; context recognition remains the caller's gate. */
export function styleObjectListeners(
  handler: (node: TSESTree.ObjectExpression) => void,
): Record<string, (node: TSESTree.ObjectExpression) => void> {
  return { ObjectExpression: handler };
}

export interface StyleContext {
  type: 'tasty' | 'tastyStatic' | 'useStyles' | 'useGlobalStyles' | 'configure';
  isStaticCall: boolean;
  isSelectorMode: boolean;
  /** Whether other styles are below these, so a state map can extend theirs. */
  isExtending: boolean;
  /** Whether no other styles are below these. Not set where it is unknown. */
  isBase?: boolean;
  /**
   * Local name of the component this layer extends, when there is one and it is
   * an identifier. `null` covers every other case — a base definition, a
   * selector, or a layer whose base cannot be read off the AST — so a rule that
   * cares must treat `null` as "unknown", not as "not extending".
   */
  baseComponent: string | null;
}

export interface TastyImport {
  localName: string;
  importedName: string;
  source: string;
}

/**
 * Whether a type annotation names tasty's `Styles` anywhere inside it.
 *
 * Walks the annotation rather than matching only the outermost reference, so a
 * wrapped tasty type (`Styles | undefined`, `Array<Styles>`) is recognised while
 * `CSSProperties` in the same positions is not. Maps of styles are told apart
 * first by `stylesAnnotationShape`. Deliberately name-based: the plugin has no type checker, and requiring one
 * would make every rule type-aware.
 */
function referencesStylesType(node: TSESTree.TypeNode): boolean {
  const stack: TSESTree.Node[] = [node];

  while (stack.length) {
    const current = stack.pop()!;

    // `Styles['fill']` is the type of a value.
    if (current.type === 'TSIndexedAccessType') continue;
    if (
      current.type === 'TSTypeReference' &&
      current.typeName.type === 'Identifier' &&
      /^Styles$/i.test(current.typeName.name)
    ) {
      return true;
    }

    for (const value of Object.values(
      current as unknown as Record<string, unknown>,
    )) {
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item && typeof item === 'object' && 'type' in item) {
            stack.push(item as TSESTree.Node);
          }
        }
      } else if (value && typeof value === 'object' && 'type' in value) {
        // Skip `parent` — it points back up the tree and would loop forever.
        if (value !== (current as TSESTree.Node).parent) {
          stack.push(value as TSESTree.Node);
        }
      }
    }
  }

  return false;
}

/** Each object of a value asks about the type of the whole, which can be long. */
const annotationShapes = new WeakMap<TSESTree.TypeNode, AnnotationShape>();

type AnnotationShape = 'styles' | 'map' | null;

/** Utility types whose result has the same shape as their argument. */
const SHAPE_PRESERVING_TYPES = new Set([
  'Readonly',
  'Partial',
  'Required',
  'NonNullable',
]);

/**
 * What a `Styles`-bearing annotation declares: `'styles'` for a style object,
 * `'map'` for an object whose *values* are style objects (`Record<K, Styles>`,
 * `{ [k: string]: Styles }`, `{ root: Styles }`), `null` when `Styles` does not
 * appear at all.
 *
 * The distinction matters for a map: its keys are variant or block names, so
 * checking the map itself as a style object reports every one of them as an
 * unknown property, while the style objects it holds go unchecked.
 */
function stylesAnnotationShape(node: TSESTree.TypeNode): AnnotationShape {
  let shape = annotationShapes.get(node);
  if (shape === undefined) {
    shape = readAnnotationShape(node);
    annotationShapes.set(node, shape);
  }
  return shape;
}

function readAnnotationShape(node: TSESTree.TypeNode): AnnotationShape {
  if (node.type === 'TSUnionType' || node.type === 'TSIntersectionType') {
    const shapes = node.types.map(stylesAnnotationShape);
    if (shapes.includes('styles')) return 'styles';
    return shapes.includes('map') ? 'map' : null;
  }

  if (node.type === 'TSTypeReference' && node.typeName.type === 'Identifier') {
    const name = node.typeName.name;
    const args = node.typeArguments?.params ?? [];

    if (/^Styles$/i.test(name)) return 'styles';
    if (name === 'Record' && args.length === 2) {
      if (stylesAnnotationShape(args[1]) === 'styles') return 'map';
    }
    if (SHAPE_PRESERVING_TYPES.has(name) && args.length === 1) {
      return stylesAnnotationShape(args[0]);
    }
  }

  if (node.type === 'TSTypeLiteral') {
    const holdsStyles = node.members.some(
      (member) =>
        (member.type === 'TSIndexSignature' ||
          member.type === 'TSPropertySignature') &&
        member.typeAnnotation !== undefined &&
        stylesAnnotationShape(member.typeAnnotation.typeAnnotation) ===
          'styles',
    );
    if (holdsStyles) return 'map';
  }

  return referencesStylesType(node) ? 'styles' : null;
}

/**
 * What the `as` or `satisfies` around an expression declares it to be: `false`
 * for something else than styles, `null` without a type.
 */
function assertedStylesShape(
  node: TSESTree.Node,
): 'styles' | 'map' | false | null {
  let result: false | null = null;
  let current = node;
  while (current.parent && unwrapExpression(current.parent) === node) {
    current = current.parent;
    if (!('typeAnnotation' in current) || !current.typeAnnotation) continue;

    const type = current.typeAnnotation as TSESTree.TypeNode;
    const shape = stylesAnnotationShape(type);
    if (shape) return shape;
    // These tell nothing about the value.
    const isVague =
      /^TS(?:Any|Never|Unknown)Keyword$/.test(type.type) ||
      (type.type === 'TSTypeReference' &&
        type.typeName.type === 'Identifier' &&
        type.typeName.name === 'const');
    if (!isVague) result = false;
  }
  return result;
}

/**
 * The state aliases that a styles object defines: `@name` keys with a string.
 * The `value` is `null` for one that the code makes when it runs.
 */
export function stateDefinitions(node: TSESTree.ObjectExpression) {
  return objectEntries(node).flatMap(({ name, key, value: valueNode }) => {
    if (name[0] !== '@' || SPECIAL_STYLE_KEYS.has(name)) return [];
    const value = getStringValue(valueNode);
    const isOther = /^(?:Literal|ObjectExpression)$/.test(valueNode.type);
    return value === null && isOther ? [] : [{ name, key, value, valueNode }];
  });
}

/** `$name`, `#name` and `--name`, with an escaped character as well. */
const RE_TOKEN_KEY = /^(?:--|[$#])(?:[\w\u0080-\uffff-]|\\.)+$/;

/**
 * Whether a key could plausibly be a tasty style key.
 *
 * Covers every top-level shape tasty accepts: a style property, a sub-element
 * (capitalised), an at-rule or state/custom-property/colour key (`@`, `&`, `$`,
 * `#`), and the default-state key.
 */
function isPlausibleStyleKey(key: string): boolean {
  if (isUnconditionalState(key)) return true;
  if (/^[A-Z]/.test(key)) return true;
  if (/^[@&$#]/.test(key)) return true;
  if (SPECIAL_STYLE_KEYS.has(key)) return true;

  return KNOWN_TASTY_PROPERTIES.has(key) || KNOWN_CSS_PROPERTIES.has(key);
}

/**
 * Whether an object is a map of named CSS blocks rather than a tasty styles object.
 *
 * The shape is unmistakable — `{ table: {…}, th: {…}, td: {…} }`, `{ root: {…},
 * toolbar: {…} }` — and it is what a React inline-style map looks like when it
 * carries no type annotation to opt it out. Every key is a block name that is not a
 * style key, and every value is an object.
 *
 * Requiring *every* value to be an object literal is what keeps this from swallowing
 * the case it would hurt most: `const styles = { colour: 'red' }` has a string value,
 * so it is not treated as a block map and `known-property` still reports the typo.
 * Otherwise the rule that catches a misspelled property would be silenced by the
 * misspelling.
 */
function isNamedCssBlockMap(node: TSESTree.ObjectExpression): boolean {
  if (node.properties.length === 0) return false;

  for (const prop of node.properties) {
    if (prop.type !== 'Property' || prop.computed) return false;

    const key = getKeyName(prop.key);

    if (key === null || isPlausibleStyleKey(key)) return false;
    if (prop.value.type !== 'ObjectExpression') return false;
  }

  return true;
}

/**
 * The outermost expression an object is the result of through conditional and
 * logical operators (and type wrappers): `cond ? { … } : null`, `cond && { … }`,
 * `styles ?? { … }`. Whatever position that expression takes, the object may
 * land in. The test of a conditional and the left of `&&` never become the
 * value, so they are not followed.
 */
function conditionalFlowRoot(node: TSESTree.Node): TSESTree.Node {
  let current = node;
  // Matching unwraps type wrappers itself, so the root is the outermost
  // operator, not a wrapper around it.
  let root = node;
  while (current.parent) {
    const parent: TSESTree.Node = current.parent;
    if (
      (parent.type === 'TSAsExpression' ||
        parent.type === 'TSSatisfiesExpression' ||
        parent.type === 'TSNonNullExpression' ||
        parent.type === 'TSTypeAssertion') &&
      parent.expression === current
    ) {
      current = parent;
    } else if (
      (parent.type === 'ConditionalExpression' && parent.test !== current) ||
      (parent.type === 'LogicalExpression' &&
        (parent.right === current || parent.operator !== '&&'))
    ) {
      current = root = parent;
    } else {
      break;
    }
  }
  return root;
}

/**
 * The component a `styles` JSX prop overrides — `<Card styles={…} />` -> `Card`.
 * A namespaced tag (`<UI.Card />`) resolves to its root object, since that is the
 * name an import can be matched against.
 */
function jsxStylesPropTarget(node: TSESTree.Node): string | null {
  const wrapped = outermostExpression(node);
  const container = wrapped.parent;
  if (container?.type !== 'JSXExpressionContainer') return null;

  const attribute = container.parent;
  if (attribute?.type !== 'JSXAttribute') return null;

  const element = attribute.parent;
  if (element?.type !== 'JSXOpeningElement') return null;

  let name: TSESTree.JSXTagNameExpression = element.name;
  while (name.type === 'JSXMemberExpression') name = name.object;

  return name.type === 'JSXIdentifier' ? name.name : null;
}

/**
 * The identifier a base-component argument resolves to — `tasty(UI.Card, {…})`
 * -> `UI`, which is what the import map is keyed by.
 *
 * Type assertions are stripped on the way down. Reading `Button as any` as an
 * unknown base would quietly promote an imported component to "owned", which is
 * the reading that produces a warning the author cannot act on.
 */
function baseComponentName(node: TSESTree.Node): string | null {
  let current = unwrapExpression(node);

  while (current.type === 'MemberExpression') {
    current = unwrapExpression(current.object);
  }

  return current.type === 'Identifier' ? current.name : null;
}

/**
 * Whether `source` is inside this project. Relative and absolute specifiers are,
 * as are the conventional in-repo aliases (`~/`, `#internal`, `@/`) — `@` alone
 * is not, since `@scope/pkg` is a published package.
 */
function isInRepoSource(source: string): boolean {
  return (
    source.startsWith('.') ||
    source.startsWith('/') ||
    source.startsWith('~') ||
    source.startsWith('#') ||
    source.startsWith('@/')
  );
}

/**
 * A bare specifier and each path above it, down to its package:
 * `@scope/pkg/a/b` gives `@scope/pkg/a/b`, `@scope/pkg/a` and `@scope/pkg`. A
 * source entry naming any of them covers the specifier.
 */
function specifierPaths(source: string): string[] {
  const parts = source.split('/');
  const packageLength = source.startsWith('@') ? 2 : 1;
  const paths: string[] = [];
  for (let length = parts.length; length >= packageLength; length--) {
    paths.push(parts.slice(0, length).join('/'));
  }
  return paths;
}

/** `settings.tasty.mergeFunctions`: project helpers with `mergeStyles` semantics. */
function readMergeFunctions(
  context: RuleContext<string, unknown[]>,
): ReadonlySet<string> {
  const settings = context.settings?.tasty as
    { mergeFunctions?: unknown } | undefined;
  const option = settings?.mergeFunctions;
  if (option === undefined) return new Set();
  if (
    !Array.isArray(option) ||
    option.some((name) => typeof name !== 'string')
  ) {
    throw new Error(
      'tasty: mergeFunctions must be an array of function names.',
    );
  }
  return new Set(option);
}

/** Functions whose first argument is the styles of one element. */
const ELEMENT_STYLE_FUNCTIONS = new Set([
  'useStyles',
  'computeStyles',
  'renderStyles',
]);

/** Functions whose first argument is the steps of one animation. */
const KEYFRAMES_FUNCTIONS = new Set(['useKeyframes', 'keyframes']);

export const TASTY_FUNCTION_NAMES = new Set([
  'tasty',
  'tastyStatic',
  ...ELEMENT_STYLE_FUNCTIONS,
  'useGlobalStyles',
  'mergeStyles',
  'configure',
  'useProperty',
  ...KEYFRAMES_FUNCTIONS,
]);

/** Props that take plain CSS: `style`, `css`, `sx`, and such as `contentStyle`. */
const PLAIN_CSS_PROP = /^(?:css|sx)$|style$/i;

/** Tasty 3, with its subpaths. */
const RE_TASTY_3 = /^@tenphi\/tasty(?:\/|$)/;

/** What is the same for every rule in one file, so one rule finds it for all. */
interface FileFacts {
  config: ResolvedConfig;
  /** The answers of `isRelativeTastyImport()`. */
  relativeComponents: Map<string, boolean>;
  /** The answers of `getStyleContext()`, for the imports tracked so far. */
  styleContexts: Map<TSESTree.Node, StyleContext | null>;
  /** The modules on the disk that components can come from. */
  moduleFiles: ModuleFiles;
  /** The rules that have asked for the facts. */
  rules: Set<string>;
}

const factsByAst = new WeakMap<object, FileFacts>();

/**
 * The facts for the file that a rule is created for. They last for one run over
 * the file, so nothing in them can get old.
 *
 * The key is the AST, because each run has its own: `sourceCode` is one object
 * for all files in Oxlint. Only ESLint can run again on an AST, when a caller
 * passes it the same `SourceCode`. A run creates each rule once, so a rule that
 * asks for a second time is in a new run.
 */
function fileFacts(context: RuleContext<string, unknown[]>): FileFacts {
  const { ast } = context.sourceCode;
  let facts = factsByAst.get(ast);
  if (!facts || facts.rules.has(context.id)) {
    facts = {
      config: loadConfig(context.filename),
      relativeComponents: new Map(),
      styleContexts: new Map(),
      moduleFiles: { versions: new Map(), paths: new Map() },
      rules: new Set(),
    };
    factsByAst.set(ast, facts);
  }
  facts.rules.add(context.id);
  return facts;
}

/**
 * Context tracker for a single file's lint pass.
 * Tracks which imports come from tasty and provides
 * helpers to determine if a node is in a tasty style context.
 */
export class TastyContext {
  readonly config: ResolvedConfig;
  private facts: FileFacts;
  private imports = new Map<string, TastyImport>();
  private moduleSources = new Map<string, string>();
  private importSources: Set<string>;
  private mergeFunctions: ReadonlySet<string>;
  /** The variables that the running search for a style context has read. */
  private readVariables = new Set<Scope.Variable>();
  private ownedPatterns: RegExp[] | undefined;
  private externalElements = new WeakMap<TSESTree.Node, boolean>();
  private elementStyleProps = new WeakMap<
    TSESTree.Node,
    ReadonlySet<string> | null
  >();

  constructor(private context: RuleContext<string, unknown[]>) {
    this.facts = fileFacts(context);
    this.config = this.facts.config;
    this.importSources = new Set([
      ...DEFAULT_IMPORT_SOURCES,
      ...this.config.importSources,
    ]);
    this.mergeFunctions = readMergeFunctions(context);
  }

  trackImport(node: TSESTree.ImportDeclaration): void {
    const source = node.source.value;
    this.facts.styleContexts.clear();

    // Every import is recorded, tasty or not. Where a *base component* comes
    // from is what tells a rule whether the file it would send the author to
    // edit is even theirs — see `isOwnedComponent`.
    for (const specifier of node.specifiers) {
      this.moduleSources.set(specifier.local.name, source);
    }

    if (node.importKind === 'type') return;
    if (!this.importSources.has(source)) {
      // Without this, lint is green on code that still imports from Tasty 3.
      if (RE_TASTY_3.test(source)) {
        warnOnce(
          "'@tenphi/tasty' is Tasty 3, and this plugin does not check the files that import from it. Rename the imports to the @tastyle packages, or lint these files with @tenphi/eslint-plugin-tasty.",
        );
      }
      return;
    }

    for (const specifier of node.specifiers) {
      if (
        specifier.type === 'ImportSpecifier' &&
        specifier.importKind !== 'type'
      ) {
        const importedName =
          specifier.imported.type === 'Identifier'
            ? specifier.imported.name
            : specifier.imported.value;
        if (
          TASTY_FUNCTION_NAMES.has(importedName) ||
          Object.hasOwn(this.config.styleFunctions, importedName)
        ) {
          this.imports.set(specifier.local.name, {
            localName: specifier.local.name,
            importedName,
            source,
          });
        }
      }
    }
  }

  isComponentJSXProp(node: TSESTree.JSXAttribute): boolean {
    return this.jsxPropKind(node) === 'component';
  }

  /**
   * Whether a value on this JSX prop is checked. A prop its component declares
   * is not, and neither is a third-party component's prop that types do not
   * decide. A rule from `createRule` waits for a report to ask, so a file whose
   * values are valid never starts the compiler.
   */
  checksJSXPropValue(attribute: TSESTree.JSXAttribute): boolean {
    const keep = () => {
      const kind = this.jsxPropKind(attribute);
      if (kind === 'component') return false;
      return !(
        kind === 'unknown' && this.isExternalJSXElement(attribute.parent)
      );
    };
    return gateJSXReports(this.context, attribute, keep) || keep();
  }

  /**
   * Whether a value on this JSX prop is checked when it is a mistake only in a
   * style, such as `alt=""`, `content="Hello"` or `order={0}`: the prop has to
   * be known as one, by its types or by the `tasty()` call in this file.
   */
  checksStyleOnlyValue(
    attribute: TSESTree.JSXAttribute,
    value: TSESTree.Node,
  ): boolean {
    const keep = () =>
      this.tastyElementStyleProps(attribute.parent) !== null ||
      this.jsxPropKind(attribute) === 'style';
    return gateJSXReports(this.context, value, keep) || keep();
  }

  /** What `typeAwareJSX` makes of a JSX prop; `'unknown'` while it is off. */
  jsxPropKind(node: TSESTree.JSXAttribute): PropKind {
    return jsxPropKind(this.context, node);
  }

  /** Whether `settings.tasty.typeAwareJSX` classifies JSX props by their types. */
  get typeAwareJSX(): boolean {
    return isTypeAwareJSX(this.context);
  }

  finishJSXAnalysis(): void {
    finishJSXAnalysis(this.context);
  }

  getImport(localName: string): TastyImport | undefined {
    return this.imports.get(localName);
  }

  get moduleFiles(): ModuleFiles {
    return this.facts.moduleFiles;
  }

  /** The built-in and configured `importSources`. */
  get trackedSources(): ReadonlySet<string> {
    return this.importSources;
  }

  /**
   * Whether the base component an extension layer sits on top of lives in a file
   * this project can edit — so a rule can decide whether pointing the author at
   * the base's own definition is advice they can act on.
   *
   * A name that was never imported is declared in this very file, and an unknown
   * base (`null`) counts as owned as well: staying quiet is for a base that is
   * demonstrably someone else's, never for one the plugin merely failed to read.
   */
  isOwnedComponent(localName: string | null): boolean {
    if (localName === null) return true;

    const source = this.moduleSources.get(localName);
    return source === undefined || this.isOwnedSource(source);
  }

  /** In-repo, or a package (or a subpath of one) listed in `ownedSources`. */
  private isOwnedSource(source: string): boolean {
    if (isInRepoSource(source)) return true;

    this.ownedPatterns ??= this.config.ownedSources.map(wildcardPattern);
    const patterns = this.ownedPatterns;
    return specifierPaths(source).some((path) =>
      patterns.some((pattern) => pattern.test(path)),
    );
  }

  /**
   * The definition a name resolves to through `const` aliases of an identifier
   * or a non-computed member chain (`const Scope = FocusScope`,
   * `const Item = UI.Item`): an import binding, or a declaration whose value is
   * something else. Null for an unbound or redeclared name, or an alias cycle; a
   * same-named type does not count as a redeclaration.
   */
  private resolveAlias(
    reference: TSESTree.Node,
    name: string,
    visited = new Set<TSESTree.Node>(),
  ): Scope.Definition | null {
    const variable = this.findVariable(reference, name);
    const def = variable && valueDefinition(variable);
    if (!def) return null;
    if (
      def.type !== 'Variable' ||
      def.parent.kind !== 'const' ||
      def.node.id.type !== 'Identifier' ||
      !def.node.init
    ) {
      return def;
    }

    const init = unwrapExpression(def.node.init);
    if (init.type !== 'Identifier' && init.type !== 'MemberExpression') {
      return def;
    }
    if (visited.has(def.node)) return null;
    visited.add(def.node);
    let root: TSESTree.Node = init;
    while (root.type === 'MemberExpression') {
      if (root.computed) return null;
      root = unwrapExpression(root.object);
    }
    return root.type === 'Identifier'
      ? this.resolveAlias(init, root.name, visited)
      : null;
  }

  /**
   * Whether a JSX element is a component from a package Tasty has no say over:
   * its tag, or the root object of a member tag, is imported from a bare
   * specifier that is neither an import source nor owned, such as `react-aria`'s
   * `FocusScope`. Either list covers a package's subpaths. Its props are its
   * own, so `<FocusScope contain />` carries no style value. `const` aliases are
   * followed; a component declared in the file, a factory call and a relative
   * or in-repo import are not external.
   */
  isExternalJSXElement(element: TSESTree.JSXOpeningElement): boolean {
    let external = this.externalElements.get(element);
    if (external === undefined) {
      let tag = element.name;
      while (tag.type === 'JSXMemberExpression') tag = tag.object;
      external =
        tag.type === 'JSXIdentifier' && this.isExternalBinding(tag, tag.name);
      this.externalElements.set(element, external);
    }
    return external;
  }

  /**
   * Whether a name (through `const` aliases) is imported from a package Tasty
   * has no say over, as `isExternalJSXElement` defines it.
   */
  private isExternalBinding(reference: TSESTree.Node, name: string): boolean {
    const def = this.resolveAlias(reference, name);
    if (
      def?.type !== 'ImportBinding' ||
      def.parent.type !== 'ImportDeclaration'
    ) {
      return false;
    }
    const source = def.parent.source.value;
    return (
      !this.isOwnedSource(source) &&
      !specifierPaths(source).some((path) => this.importSources.has(path))
    );
  }

  /**
   * The props a JSX element takes as styles, when it is a `tasty({ ... })`
   * element declared in this file (through `const` aliases) that passes every
   * other prop to something that is not a Tasty component: a DOM element (no
   * `as`, or a tag name) or a component from a package outside `importSources`
   * and `ownedSources` (`as: Popover` from `react-aria-components`). The props
   * are its own `styleProps`, Tasty's `BASE_STYLES`, the configured
   * `baseStyleProps`, and the configured `styles` (a prop handler may read one).
   *
   * Null when the plugin cannot tell: an imported or wrapped component, an
   * `as` that may take style props itself, or options it cannot read (spreads,
   * computed keys, a `styleProps` that is not a literal list).
   */
  tastyElementStyleProps(
    element: TSESTree.JSXOpeningElement,
  ): ReadonlySet<string> | null {
    if (this.elementStyleProps.has(element)) {
      return this.elementStyleProps.get(element)!;
    }
    const tag = element.name;
    let result: ReadonlySet<string> | null = null;
    // An `as` prop renders something else, which may take style props itself.
    const retargeted = element.attributes.some(
      (attribute) =>
        attribute.type === 'JSXSpreadAttribute' ||
        (attribute.name.type === 'JSXIdentifier' &&
          attribute.name.name === 'as'),
    );
    if (tag.type === 'JSXIdentifier' && !retargeted) {
      const def = this.resolveAlias(tag, tag.name);
      if (
        def?.type === 'Variable' &&
        def.parent.kind === 'const' &&
        def.node.init
      ) {
        result = this.readElementStyleProps(unwrapExpression(def.node.init));
      }
    }
    this.elementStyleProps.set(element, result);
    return result;
  }

  private readElementStyleProps(
    init: TSESTree.Node,
  ): ReadonlySet<string> | null {
    if (init.type !== 'CallExpression' || init.arguments.length !== 1) {
      return null;
    }
    if (this.isTastyCall(init)?.importedName !== 'tasty') return null;
    const options = unwrapExpression(init.arguments[0]);
    if (options.type !== 'ObjectExpression') return null;

    // A configured custom style may also be a prop that a `propHandlers`
    // entry folds into `styles`, so it stays a style prop.
    const props = new Set<string>([
      ...BASE_STYLES,
      ...this.config.baseStyleProps,
      ...this.config.styles,
    ]);
    for (const prop of options.properties) {
      if (prop.type !== 'Property' || prop.computed) return null;
      const key = getKeyName(prop.key);
      if (key === 'as') {
        const as = unwrapExpression(prop.value);
        if (getStringValue(as) !== null) continue;
        let root: TSESTree.Node = as;
        while (root.type === 'MemberExpression' && !root.computed) {
          root = unwrapExpression(root.object);
        }
        if (
          root.type !== 'Identifier' ||
          !this.isExternalBinding(root, root.name)
        ) {
          return null;
        }
      } else if (key === 'styleProps') {
        const list = unwrapExpression(prop.value);
        if (list.type !== 'ArrayExpression') return null;
        for (const item of list.elements) {
          const name = item && getStringValue(unwrapExpression(item));
          if (typeof name !== 'string') return null;
          props.add(name);
        }
      }
    }
    return props;
  }

  isTastyCall(node: TSESTree.CallExpression): TastyImport | undefined {
    const callee = unwrapExpression(node.callee);
    if (callee.type !== 'Identifier') return undefined;
    const imp = this.imports.get(callee.name);
    if (!imp) return undefined;

    // A parameter or local declaration can shadow the imported helper. Only
    // the import binding carries evidence that the call accepts Tasty styles.
    let scope = this.context.sourceCode.getScope(callee);
    while (scope) {
      const variable = scope.set.get(callee.name);
      if (variable) {
        return variable.defs.some((def) => def.type === 'ImportBinding')
          ? imp
          : undefined;
      }
      if (!scope.upper) break;
      scope = scope.upper;
    }
    return undefined;
  }

  /**
   * The steps of each animation that a call defines: `useKeyframes(steps)`, also
   * with a function that returns them, and `configure({ keyframes })`. Each step
   * holds styles.
   */
  getKeyframesSteps(call: TSESTree.CallExpression): TSESTree.Node[] {
    const name = this.isTastyCall(call)?.importedName;
    const [first] = call.arguments;
    if (!name || !first) return [];
    const arg = unwrapExpression(first);

    if (name === 'configure') {
      if (arg.type !== 'ObjectExpression') return [];
      const animations = findProperty(arg, 'keyframes')?.value;
      return objectEntries(animations).map(({ value }) => value);
    }
    if (!KEYFRAMES_FUNCTIONS.has(name)) return [];
    return [arg.type === 'ArrowFunctionExpression' ? arg.body : arg];
  }

  /**
   * `mergeStyles(...)`, or a call to a project helper named in
   * `settings.tasty.mergeFunctions`. A helper matches by its imported name, so
   * an aliased import still counts, or by the name it is declared under in this
   * file; a parameter of the same name shadows it.
   */
  isMergeStylesCall(node: TSESTree.CallExpression): boolean {
    if (this.isTastyCall(node)?.importedName === 'mergeStyles') return true;
    if (this.mergeFunctions.size === 0) return false;

    const callee = unwrapExpression(node.callee);
    if (callee.type !== 'Identifier') return false;

    let scope = this.context.sourceCode.getScope(callee);
    while (scope) {
      const variable = scope.set.get(callee.name);
      if (variable) {
        return variable.defs.some((def) => {
          if (def.type === 'FunctionName' || def.type === 'Variable') {
            return this.mergeFunctions.has(callee.name);
          }
          if (
            def.type !== 'ImportBinding' ||
            def.parent.type !== 'ImportDeclaration' ||
            def.parent.importKind === 'type'
          ) {
            return false;
          }
          if (def.node.type === 'ImportDefaultSpecifier') {
            return this.mergeFunctions.has(callee.name);
          }
          if (def.node.type !== 'ImportSpecifier') return false;
          if (def.node.importKind === 'type') return false;
          const imported = def.node.imported;
          return this.mergeFunctions.has(
            imported.type === 'Identifier' ? imported.name : imported.value,
          );
        });
      }
      if (!scope.upper) break;
      scope = scope.upper;
    }
    // An undeclared global, such as an auto-imported helper.
    return this.mergeFunctions.has(callee.name);
  }

  /** Local factory results, const aliases, and configured component imports. */
  isTastyJSXComponent(node: TSESTree.Node, name: string): boolean {
    const def = this.resolveAlias(node, name);
    if (def?.type === 'ImportBinding') {
      if (
        def.parent.type !== 'ImportDeclaration' ||
        def.parent.importKind === 'type' ||
        (def.node.type === 'ImportSpecifier' && def.node.importKind === 'type')
      ) {
        return false;
      }
      const source = def.parent.source.value;
      if (this.importSources.has(source)) return true;
      return this.isRelativeTastyImport(source, def.node);
    }
    if (
      def?.type !== 'Variable' ||
      def.parent.kind !== 'const' ||
      def.node.id.type !== 'Identifier' ||
      !def.node.init
    ) {
      return false;
    }
    const init = unwrapExpression(def.node.init);
    if (init.type !== 'CallExpression') return false;
    const imp = this.isTastyCall(init);
    return (
      imp?.importedName === 'tasty' ||
      (imp !== undefined &&
        this.config.styleFunctions[imp.importedName]?.kind === 'options')
    );
  }

  /**
   * Whether a binding imported from a relative module names a Tasty component
   * declared there — `import { Panel } from './styled'`. A namespace import has
   * no single export to follow.
   */
  private isRelativeTastyImport(
    source: string,
    specifier: TSESTree.Node,
  ): boolean {
    if (
      specifier.type !== 'ImportSpecifier' &&
      specifier.type !== 'ImportDefaultSpecifier'
    ) {
      return false;
    }
    const exportName =
      specifier.type === 'ImportDefaultSpecifier'
        ? 'default'
        : specifier.imported.type === 'Identifier'
          ? specifier.imported.name
          : specifier.imported.value;
    const key = `${source}\0${exportName}`;
    let result = this.facts.relativeComponents.get(key);
    if (result === undefined) {
      result = isModuleTastyComponent(
        this.context.filename,
        source,
        exportName,
        {
          importSources: this.importSources,
          isComponentFactory: (name) =>
            name === 'tasty' ||
            this.config.styleFunctions[name]?.kind === 'options',
          files: this.moduleFiles,
        },
      );
      this.facts.relativeComponents.set(key, result);
    }
    return result;
  }

  /**
   * Determines whether an object expression is a tasty style object
   * by walking up the AST to find a recognized call expression.
   */
  isStyleObject(node: TSESTree.ObjectExpression): boolean {
    return this.getStyleContext(node) !== null;
  }

  private getSubElementParent(
    node: TSESTree.Node,
  ): TSESTree.ObjectExpression | null {
    const wrapped = outermostExpression(node);
    const parent = wrapped.parent;
    if (parent?.type !== 'Property' || parent.computed) return null;
    const key = getKeyName(parent.key);
    return key &&
      /^[A-Z]/.test(key) &&
      parent.parent.type === 'ObjectExpression'
      ? parent.parent
      : null;
  }

  /** Follow only sub-elements of recognized styles, never a variants container. */
  getRootStyleObject(
    node: TSESTree.ObjectExpression,
  ): TSESTree.ObjectExpression {
    let current = node;
    while (true) {
      const parent = this.getSubElementParent(current);
      if (!parent || !this.isStyleObject(parent)) return current;
      current = parent;
    }
  }

  /**
   * The `mergeStyles(...)` call, or configured merge helper call, this object
   * is a direct argument of, if any.
   */
  private getMergeStylesCall(
    node: TSESTree.ObjectExpression,
  ): TSESTree.CallExpression | null {
    const wrapped = outermostExpression(node);
    const call = wrapped.parent;
    return call?.type === 'CallExpression' &&
      call.arguments.includes(wrapped as TSESTree.CallExpressionArgument) &&
      this.isMergeStylesCall(call)
      ? call
      : null;
  }

  /**
   * Local `@name` state aliases visible to a style object, the way Tasty
   * resolves them: the object's own, then those of each enclosing sub-element
   * up to the root, then those of the `styles` that a variant extends. A
   * `mergeStyles(...)` argument stands for the merged object, so every argument
   * of the call contributes, and a call that is a sub-element value sees the
   * aliases of the styles it sits in.
   *
   * Null when other styles contribute too, such as those of a base component:
   * they can define any alias.
   */
  getLocalStateAliases(node: TSESTree.ObjectExpression): string[] | null {
    const layers: TSESTree.Node[] = [];
    let current: TSESTree.ObjectExpression | null = node;

    while (current) {
      const styles: TSESTree.Node = this.getMergeStylesCall(current) ?? current;
      layers.push(styles);

      const parent = this.getSubElementParent(styles);
      current = parent && this.isStyleObject(parent) ? parent : null;
      if (!current) {
        const below = this.stylesBelow(styles);
        if (!below) return null;
        layers.push(...below);
      }
    }

    const aliases = new Set<string>();
    for (const styles of layers.flatMap((layer) => this.mergedStyles(layer))) {
      if (
        styles.type !== 'ObjectExpression' ||
        styles.properties.some((prop) => prop.type === 'SpreadElement')
      ) {
        return null;
      }
      for (const { name } of stateDefinitions(styles))
        if (aliasNameWarnings(name).length === 0) aliases.add(name);
    }
    return [...aliases];
  }

  /** The arguments of a `mergeStyles(...)` call, or the styles themselves. */
  private mergedStyles(node: TSESTree.Node): TSESTree.Node[] {
    const styles = unwrapExpression(node);
    return styles.type === 'CallExpression' && this.isMergeStylesCall(styles)
      ? styles.arguments.flatMap((arg) => this.mergedStyles(arg))
      : [styles];
  }

  /**
   * The styles that the root styles are merged onto: the `styles` next to them
   * for a variant. Null when a component has them.
   */
  private stylesBelow(styles: TSESTree.Node): TSESTree.Node[] | null {
    if (this.isStylesPropertyValue(styles)) return null;

    let options = styles;
    let call = styles.parent;
    while (call && call.type !== 'CallExpression') {
      options = call;
      call = call.parent;
    }
    const name = call && this.isTastyCall(call)?.importedName;
    if (!call || !name)
      return this.getStyleContext(styles)?.isExtending ? null : [];

    const [first] = call.arguments;
    const hasBase = /^tasty(?:Static)?$/.test(name)
      ? first !== options && getStringValue(unwrapExpression(first)) === null
      : this.config.styleFunctions[name]?.partial;
    if (hasBase) return null;

    return objectEntries(options).flatMap((option) =>
      option.name === 'styles' ? [option.value] : [],
    );
  }

  /**
   * Whether nothing can be below the styles of this object: they are written in
   * the call that takes them, without a spread or a recipe.
   */
  isBaseStyles(node: TSESTree.ObjectExpression): boolean {
    const root = this.getRootStyleObject(node);
    if (!this.getDirectStyleContext(root)?.isBase) return false;

    let current: TSESTree.ObjectExpression | null = node;
    while (current) {
      const isAlone = current.properties.every(
        (prop) => prop.type === 'Property' && getKeyName(prop.key) !== 'recipe',
      );
      if (!isAlone) return false;
      current = current === root ? null : this.getSubElementParent(current);
    }
    return true;
  }

  /**
   * Whether the style object this node belongs to can go anywhere, including
   * into a sub-element, so that its root is not necessarily the component's
   * root. That is one declared on its own (a `const CELL_STYLES: Styles`, a
   * value of a `Record<K, Styles>`, what a function returns), one in a prop such
   * as `inputStyles`, and a recipe of `configure()`.
   */
  isSharedStyleObject(node: TSESTree.ObjectExpression): boolean {
    const styleCtx = this.getStyleContext(node);
    if (styleCtx?.type === 'configure' && !styleCtx.isSelectorMode) return true;

    const holder = (value: TSESTree.Node) =>
      outermostExpression(conditionalFlowRoot(value)).parent;
    let parent = holder(this.getRootStyleObject(node));
    while (parent?.type === 'CallExpression' && this.isMergeStylesCall(parent))
      parent = holder(parent);
    if (
      parent?.type === 'Property' &&
      parent.parent.type === 'ObjectExpression'
    ) {
      parent = outermostExpression(parent.parent).parent;
    }
    if (parent?.type === 'JSXExpressionContainer') {
      return (
        parent.parent.type === 'JSXAttribute' &&
        parent.parent.name.name !== 'styles'
      );
    }
    return (
      parent?.type === 'VariableDeclarator' ||
      parent?.type === 'ReturnStatement' ||
      parent?.type === 'ArrowFunctionExpression'
    );
  }

  /** Include helper calls nested inside a real sub-element, but not variant names. */
  isInsideSubElement(node: TSESTree.Node): boolean {
    let current = node.parent;
    while (current) {
      if (current.type === 'Property' && !current.computed) {
        const key = getKeyName(current.key);
        if (
          key &&
          /^[A-Z]/.test(key) &&
          current.parent.type === 'ObjectExpression' &&
          this.isStyleObject(current.parent)
        ) {
          return true;
        }
      }
      current = current.parent;
    }
    return false;
  }

  /**
   * The style context of an object, or of any expression standing where a
   * style object goes. Besides objects written in place, this covers an object
   * that reaches a style position only through a conditional or logical
   * operator (`mergeStyles(cond ? { … } : null, styles)`), and one held in a
   * render-scope variable that is then passed on (`const local = { … }`,
   * `styles = { ...styles, … }`, then `styles={local}`): Tasty receives each of
   * them as styles all the same.
   */
  getStyleContext(node: TSESTree.Node): StyleContext | null {
    // Within a search, a null can come from a variable that was read before.
    if (this.readVariables.size > 0) return this.resolveStyleContext(node);

    let result = this.facts.styleContexts.get(node);
    if (result === undefined) {
      result = this.resolveStyleContext(node);
      this.readVariables.clear();
      this.facts.styleContexts.set(node, result);
    }
    return result;
  }

  private resolveStyleContext(node: TSESTree.Node): StyleContext | null {
    if (node.type === 'ObjectExpression') {
      const flow = conditionalFlowRoot(node);
      if (flow !== node) return this.getStyleContext(flow);
    }
    return (
      this.getDirectStyleContext(node) ??
      this.getBindingStyleContext(node) ??
      this.getAssertedStyleContext(node)
    );
  }

  /**
   * The context of a value held in a render-scope variable, taken from the
   * first place the variable is read as styles. Module-scope bindings are
   * shared values and are left to the declaration heuristics.
   */
  private getBindingStyleContext(node: TSESTree.Node): StyleContext | null {
    const wrapped = outermostExpression(node);
    const holder = wrapped.parent;
    let target: TSESTree.Identifier | null = null;
    if (
      holder?.type === 'VariableDeclarator' &&
      holder.init === wrapped &&
      holder.id.type === 'Identifier'
    ) {
      target = holder.id;
    } else if (
      holder?.type === 'AssignmentExpression' &&
      holder.operator === '=' &&
      holder.right === wrapped &&
      holder.left.type === 'Identifier'
    ) {
      target = holder.left;
    }
    if (!target) return null;

    const variable = this.findVariable(target, target.name);
    if (!variable || /^(?:module|global)$/.test(variable.scope.type))
      return null;

    // A variable can lead back to itself (`a = { X: a }`), and variables that
    // take turns (`a = b; b = c; c = a`) have too many paths to follow each.
    if (this.readVariables.has(variable)) return null;
    this.readVariables.add(variable);

    for (const reference of variable.references ?? []) {
      if (!reference.isRead() || reference.identifier === target) continue;
      const context = this.getStyleContext(reference.identifier);
      if (context) return context;
    }
    return null;
  }

  /**
   * The context of an object that its own type declares to be styles, wherever
   * it stands: `{ … } satisfies Styles`, `{ … } as Styles`, and each value of
   * `{ … } satisfies Record<K, Styles>`.
   */
  private getAssertedStyleContext(node: TSESTree.Node): StyleContext | null {
    const holder = outermostExpression(node).parent;
    if (
      assertedStylesShape(node) !== 'styles' &&
      (holder?.type !== 'Property' ||
        assertedStylesShape(holder.parent) !== 'map')
    ) {
      return null;
    }
    return {
      type: 'tasty',
      isStaticCall: false,
      isSelectorMode: false,
      isExtending: false,
      baseComponent: null,
    };
  }

  private getDirectStyleContext(node: TSESTree.Node): StyleContext | null {
    // Sub-element objects inherit their parent style object's context
    const parent = this.getSubElementParent(node);
    if (parent) {
      const inherited = this.getStyleContext(parent);
      if (inherited) return inherited;
    }

    // An object assigned to a `styles` key (or a `styles` JSX prop) is a style
    // object on its own terms — no enclosing tasty call or `styles`-ish variable
    // name required. Checked before the walk, which would otherwise climb past it
    // to an unrelated call or declaration and reject the whole thing.
    if (this.isStylesPropertyValue(node)) {
      // A `styles` prop is an override layer by construction: the component it
      // is handed to already carries its own styles and this object lands on
      // top of them. A Storybook `args.styles` is the same prop by another name,
      // but the component behind `args` is not on the AST path, so its base
      // stays unknown.
      return {
        type: 'tasty',
        isStaticCall: false,
        isSelectorMode: false,
        isExtending: true,
        baseComponent: jsxStylesPropTarget(node),
      };
    }

    let current: TSESTree.Node | undefined = node;

    while (current) {
      if (current.type === 'CallExpression') {
        if (this.isMergeStylesCall(current)) {
          return this.getMergeStylesContext(current, node);
        }

        const imp = this.isTastyCall(current);
        if (!imp) return null;

        const name = imp.importedName;
        const isStaticCall = name === 'tastyStatic';
        const args = current.arguments.map(unwrapExpression);

        if (name === 'tasty') {
          return this.getTastyCallContext(args, node);
        }

        if (name === 'tastyStatic') {
          return this.getTastyStaticCallContext(args, node);
        }

        if (ELEMENT_STYLE_FUNCTIONS.has(name)) {
          if (args[0] === node) {
            return {
              type: 'useStyles',
              isStaticCall: false,
              isSelectorMode: false,
              isExtending: false,
              isBase: true,
              baseComponent: null,
            };
          }
        }

        if (name === 'useGlobalStyles') {
          if (args[1] === node) {
            return {
              type: 'useGlobalStyles',
              isStaticCall,
              isSelectorMode: true,
              isExtending: false,
              isBase: true,
              baseComponent: null,
            };
          }
        }

        if (name === 'configure') {
          return this.getConfigureContext(current, node);
        }

        // Built-in signatures always take precedence over configured ones.
        const custom = this.config.styleFunctions[name];
        if (!TASTY_FUNCTION_NAMES.has(name) && custom) {
          return this.getCustomCallContext(current, node, custom);
        }

        return null;
      }

      if (this.isStyleVariableDeclaration(current, node)) {
        return {
          type: 'tasty',
          isStaticCall: false,
          isSelectorMode: false,
          isExtending: false,
          baseComponent: null,
        };
      }

      current = current.parent;
    }

    return null;
  }

  private isStyleVariableDeclaration(
    current: TSESTree.Node,
    targetNode: TSESTree.Node,
  ): boolean {
    if (
      current.type !== 'VariableDeclarator' ||
      current.id.type !== 'Identifier'
    ) {
      return false;
    }

    const init = current.init && unwrapExpression(current.init);

    // An explicit type is authoritative, in both directions, and is read
    // before anything about the name. The name heuristics below are a
    // guess; a declared type is the author stating what the object is, so it
    // wins — `const CARD_STYLES: Styles` is as much a style object as
    // `const cardStyles: Styles`.
    //
    // This matters because the rewrites these rules offer are only valid *inside*
    // tasty: `#purple.05` and `$font-sans` are correct tasty declarations and
    // meaningless as raw CSS. A `const styles: Record<string, CSSProperties>`
    // handed to React's `style={…}` was matched on name alone, so its plain CSS
    // longhands were reported as tasty violations — and `--fix` rewrote real
    // `var(--shadow-sm-color)` to `#shadow-sm`, which nothing resolves there, so
    // the browser dropped the declaration.
    const annotated = this.declaredStylesShape(current, init);

    // A map of style objects: its values are checked, never the map itself.
    if (annotated === 'map') {
      return (
        init?.type === 'ObjectExpression' &&
        init.properties.some(
          (prop) =>
            prop.type === 'Property' &&
            unwrapExpression(prop.value) === targetNode,
        )
      );
    }

    if (init !== targetNode) return false;
    if (annotated !== null) return annotated === 'styles';

    const name = current.id.name;

    // Unannotated constants are shared values, not style objects by name alone.
    if (/^[A-Z][A-Z0-9_]*$/.test(name)) return false;

    // Only `styles` and `*Styles` count. The singular `style` is conventionally
    // a DOM inline-style object (`el.style`, `CSSProperties`, `setStyle(el, …)`)
    // holding raw CSS longhands, not tasty syntax — matching it reported those
    // longhands as tasty violations.
    if (name === 'styles' || name.endsWith('Styles')) {
      // The name is the weakest evidence there is, so let an unmistakable shape
      // overrule it. Without an annotation to go on, a map of named CSS blocks was
      // reported as tasty — `known-property` on every HTML tag name, each block read
      // as a state map — and `--fix` offered rewrites that are only valid inside
      // tasty.
      return !(
        targetNode.type === 'ObjectExpression' &&
        (isNamedCssBlockMap(targetNode) || this.isPlainCSS(current.id))
      );
    }

    return false;
  }

  private getCustomCallContext(
    call: TSESTree.CallExpression,
    targetNode: TSESTree.Node,
    config: StyleFunctionConfig,
  ): StyleContext | null {
    const { argument, kind } = config;
    if (argument !== 'all' && (!Number.isInteger(argument) || argument < 0)) {
      return null;
    }
    // A preceding spread makes the runtime argument index unknown. Never apply
    // style rewrites to an object that might occupy a different parameter.
    if (
      argument !== 'all' &&
      call.arguments
        .slice(0, argument)
        .some((arg) => arg.type === 'SpreadElement')
    ) {
      return null;
    }

    const args =
      argument === 'all' ? call.arguments : [call.arguments[argument]];
    for (const arg of args) {
      if (!arg) continue;
      const value = unwrapExpression(arg);
      if (value.type !== 'ObjectExpression') continue;

      const isVariant =
        kind === 'options' &&
        this.isInsideMapProperty(value, 'variants', targetNode);
      const matches =
        kind === 'styles'
          ? value === targetNode
          : kind === 'options' &&
            (this.isInsideStylesProperty(value, targetNode) || isVariant);

      if (matches) {
        return {
          type: 'tasty',
          isStaticCall: false,
          isSelectorMode: false,
          isExtending: isVariant || (config.partial ?? false),
          baseComponent: null,
        };
      }
    }

    return null;
  }

  /**
   * Verdict from the declared type, the annotation or else the `as` and
   * `satisfies` of the value: `'styles'` the object is tasty, `'map'` its values
   * are, `false` explicitly neither, `null` when there is no type to go on and
   * the caller should fall back to the name.
   *
   * A `Styles` reference anywhere in the annotation counts, so wrappers like
   * `Styles | undefined` and `Record<string, Styles>` opt in — while
   * `CSSProperties`, `Record<string, CSSProperties>` and an inline literal of
   * them opt out.
   */
  private declaredStylesShape(
    node: TSESTree.VariableDeclarator,
    value: TSESTree.Node | null,
  ): 'styles' | 'map' | false | null {
    const annotation = node.id.typeAnnotation?.typeAnnotation;

    if (annotation) return stylesAnnotationShape(annotation) ?? false;
    return value && assertedStylesShape(value);
  }

  /**
   * Whether the file gives a variable to something that takes plain CSS: a prop
   * such as `style`, the `style` of an element, or another library for styles.
   */
  private isPlainCSS(id: TSESTree.Identifier): boolean {
    return !!this.findVariable(id, id.name)?.references.some((reference) => {
      if (!reference.isRead()) return false;

      let node: TSESTree.Node = reference.identifier;
      while (node.parent) {
        const { parent }: TSESTree.Node = node;
        if (parent.type === 'JSXAttribute') {
          return (
            PLAIN_CSS_PROP.test(String(parent.name.name)) ||
            this.isFromCSSLibrary(parent.parent.name)
          );
        }
        if (parent.type === 'Property' && !parent.computed) {
          if (PLAIN_CSS_PROP.test(getKeyName(parent.key) ?? '')) return true;
        }
        if (parent.type === 'CallExpression' && parent.callee !== node) {
          if (this.isTastyCall(parent)) return false;
          // Object.assign(element.style, styles)
          const [target] = parent.arguments;
          if (
            this.isFromCSSLibrary(parent.callee) ||
            // Without one in `useRef<typeof styles>()`.
            (target?.type === 'MemberExpression' &&
              getKeyName(target.property) === 'style')
          ) {
            return true;
          }
        }
        node = parent;
      }
      return false;
    });
  }

  /** Whether `css`, `styled.div`, `styled(A)` or a tag is of another library. */
  private isFromCSSLibrary(node: TSESTree.Node): boolean {
    let root = node;
    for (;;) {
      if (root.type === 'CallExpression') root = root.callee;
      else if (/^(?:JSX)?MemberExpression$/.test(root.type))
        root = (root as TSESTree.MemberExpression).object;
      else break;
    }
    return (
      (root.type === 'Identifier' || root.type === 'JSXIdentifier') &&
      CSS_LIBRARY.test(this.moduleSources.get(root.name) ?? '')
    );
  }

  /** The variable that a name stands for at a node. */
  private findVariable(
    node: TSESTree.Node,
    name: string,
  ): Scope.Variable | undefined {
    let scope: Scope.Scope | null = this.context.sourceCode.getScope(node);
    while (scope && !scope.set.has(name)) scope = scope.upper;
    return scope?.set.get(name);
  }

  private getTastyCallContext(
    args: TSESTree.Node[],
    targetNode: TSESTree.Node,
  ) {
    // tasty({ styles: { ... } }) or tasty(Component, { styles: { ... } })
    const isExtending = args.length >= 2 && args[0].type !== 'ObjectExpression';
    const optionsArg = isExtending ? args[1] : args[0];

    if (
      optionsArg?.type === 'ObjectExpression' &&
      this.isInsideStylesProperty(optionsArg, targetNode)
    ) {
      return {
        type: 'tasty' as const,
        isStaticCall: false,
        isSelectorMode: false,
        isExtending,
        isBase: !isExtending,
        baseComponent: isExtending ? baseComponentName(args[0]) : null,
      };
    }

    // A variant is merged onto `styles`.
    if (
      optionsArg?.type === 'ObjectExpression' &&
      this.isInsideMapProperty(optionsArg, 'variants', targetNode)
    ) {
      return {
        type: 'tasty' as const,
        isStaticCall: false,
        isSelectorMode: false,
        isExtending: true,
        baseComponent: null,
      };
    }

    return null;
  }

  /**
   * Every object argument of `mergeStyles(base, ...overrides)` is a style
   * object. The first is the base; each later one is layered on top, where a
   * state map without `_` extends the one below it rather than replacing it.
   */
  private getMergeStylesContext(
    call: TSESTree.CallExpression,
    targetNode: TSESTree.Node,
  ): StyleContext | null {
    const index = call.arguments.findIndex(
      (arg) => unwrapExpression(arg) === targetNode,
    );
    if (index === -1) return null;

    return {
      type: 'tasty',
      isStaticCall: false,
      isSelectorMode: false,
      isExtending: index > 0,
      baseComponent: null,
    };
  }

  /** The styles that `configure()` takes: its recipes and its global styles. */
  private getConfigureContext(
    call: TSESTree.CallExpression,
    targetNode: TSESTree.Node,
  ): StyleContext | null {
    const [arg] = call.arguments;
    const options = arg && unwrapExpression(arg);
    if (options?.type !== 'ObjectExpression') return null;

    const isRecipe = this.isInsideMapProperty(options, 'recipes', targetNode);
    if (
      !isRecipe &&
      !this.isInsideMapProperty(options, 'globalStyles', targetNode)
    ) {
      return null;
    }
    return {
      type: 'configure',
      isStaticCall: false,
      isSelectorMode: !isRecipe,
      // A recipe is merged with other styles, so a state map may leave the
      // default to them.
      isExtending: isRecipe,
      isBase: !isRecipe,
      baseComponent: null,
    };
  }

  private getTastyStaticCallContext(
    args: TSESTree.Node[],
    targetNode: TSESTree.Node,
  ) {
    // tastyStatic({ ... })
    if (args.length === 1 && args[0] === targetNode) {
      return {
        type: 'tastyStatic' as const,
        isStaticCall: true,
        isSelectorMode: false,
        isExtending: false,
        isBase: true,
        baseComponent: null,
      };
    }

    // tastyStatic(base, { ... }) or tastyStatic('selector', { ... })
    if (args.length === 2 && args[1] === targetNode) {
      const isSelectorMode = args[0].type === 'Literal';
      return {
        type: 'tastyStatic' as const,
        isStaticCall: true,
        isSelectorMode,
        isExtending: !isSelectorMode,
        isBase: isSelectorMode,
        baseComponent: isSelectorMode ? null : baseComponentName(args[0]),
      };
    }

    return null;
  }

  private isInsideStylesProperty(
    optionsObj: TSESTree.ObjectExpression,
    targetNode: TSESTree.Node,
  ): boolean {
    for (const prop of optionsObj.properties) {
      if (
        prop.type === 'Property' &&
        !prop.computed &&
        getKeyName(prop.key) === 'styles' &&
        unwrapExpression(prop.value) === targetNode
      ) {
        return true;
      }
    }
    return false;
  }

  /** Whether the target is one of the named style objects that an option holds. */
  private isInsideMapProperty(
    optionsObj: TSESTree.ObjectExpression,
    name: string,
    targetNode: TSESTree.Node,
  ): boolean {
    for (const prop of optionsObj.properties) {
      if (
        prop.type === 'Property' &&
        !prop.computed &&
        getKeyName(prop.key) === name
      ) {
        const map = unwrapExpression(prop.value);
        if (map.type !== 'ObjectExpression') continue;
        for (const entry of map.properties) {
          if (
            entry.type === 'Property' &&
            unwrapExpression(entry.value) === targetNode
          ) {
            return true;
          }
        }
      }
    }
    return false;
  }

  /**
   * Whether this object is a `styles` JSX prop value or a Storybook `args.styles`.
   *
   * Both are unambiguous enough to stand on their own without an import-tracked
   * call or a `styles`-ish variable name. A bare `styles` key elsewhere is not —
   * see the selector list for why.
   */
  isStylesPropertyValue(node: TSESTree.Node): boolean {
    const wrapped = outermostExpression(node);
    const parent = wrapped.parent;

    if (parent?.type === 'Property' && !parent.computed) {
      if (getKeyName(parent.key) !== 'styles') return false;

      // Only inside `args: { … }`.
      const argsObject = parent.parent;
      const argsProperty =
        argsObject?.type === 'ObjectExpression' ? argsObject.parent : undefined;

      return (
        argsProperty?.type === 'Property' &&
        !argsProperty.computed &&
        getKeyName(argsProperty.key) === 'args'
      );
    }

    if (parent?.type === 'JSXExpressionContainer') {
      const attribute = parent.parent;

      return (
        attribute?.type === 'JSXAttribute' &&
        attribute.name.type === 'JSXIdentifier' &&
        (attribute.name.name === 'styles' ||
          attribute.name.name.endsWith('Styles')) &&
        !this.isFromCSSLibrary(attribute.parent.name)
      );
    }

    return false;
  }

  /** Whether Tasty reads this key of a styles object, as a style or otherwise. */
  isStyleKey(key: string): boolean {
    // A token or a custom property. `#id > a` is neither.
    if (/^(?:--|[$#].)/.test(key)) return RE_TOKEN_KEY.test(key);

    return (
      isPlausibleStyleKey(key) ||
      // A vendor prefix: `-webkit-mask`.
      key.startsWith('-') ||
      key in SHORTHAND_MAPPING ||
      this.config.styles.includes(key)
    );
  }

  /**
   * Whether a key of a styles object is a state with styles in it, as other
   * CSS-in-JS libraries take it: `hovered: { fill: '#gray' }`. The value is not
   * a state map then. `valid-styles-structure` reports a key that can only be a
   * state, and `known-property` a name.
   */
  isStateBlock(prop: TSESTree.Property): boolean {
    const key = getKeyName(prop.key);
    if (key === null) return false;
    if (isStateNotation(key) || isSelectorKey(key)) return true;
    if (this.isStyleKey(key)) return false;

    // A state map has states for keys, and `@mobile` can be one.
    const names = objectEntries(prop.value).map(({ name }) => name);
    return (
      !names.some(isUnconditionalState) &&
      names.some((name) => !name.startsWith('@') && isPlausibleStyleKey(name))
    );
  }

  /**
   * Checks if a property value node is a state mapping object
   * (i.e., an object where keys are state expressions and values are style values).
   */
  isStateMap(
    node: TSESTree.ObjectExpression,
    parentProperty: TSESTree.Property,
  ): boolean {
    const keyName = getKeyName(parentProperty.key);
    if (keyName === null) return false;

    // If the key starts with uppercase, it's a sub-element, not a state map
    if (/^[A-Z]/.test(keyName)) return false;

    // Special keys are not state maps
    // At-rule blocks are not state maps — their object values are descriptor maps.
    if (SPECIAL_STYLE_KEYS.has(keyName)) return false;

    // If the object has keys that look like state expressions, it's a state map.
    // The default state or the fallback floor alone is enough.
    return node.properties.some((prop) => {
      if (prop.type !== 'Property') return false;
      if (prop.key.type === 'Identifier') return true;
      if (prop.key.type === 'Literal' && typeof prop.key.value === 'string') {
        return true;
      }
      return false;
    });
  }

  /**
   * Checks if a key represents a sub-element (starts with uppercase).
   */
  isSubElementKey(key: string): boolean {
    return /^[A-Z]/.test(key);
  }

  /**
   * Checks if a key represents a nested selector (starts with &).
   */
  isNestedSelectorKey(key: string): boolean {
    return key.startsWith('&');
  }

  /**
   * Checks if a key is a custom CSS property definition ($name or $$name).
   */
  isCustomPropertyKey(key: string): boolean {
    return key.startsWith('$');
  }

  /**
   * Checks if a key is a color token definition (#name or ##name).
   */
  isColorTokenKey(key: string): boolean {
    return key.startsWith('#');
  }

  /**
   * Checks if a key is a special @ property (@keyframes, @property, ...).
   */
  isSpecialKey(key: string): boolean {
    return key.startsWith('@');
  }
}
