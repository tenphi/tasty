/**
 * Function Utilities
 *
 * Utilities for extracting and processing CSS @function definitions in styles.
 * Custom functions are permanent once injected and do not need cleanup.
 *
 * Token syntax:
 * - Function name keys use `$$name` (the literal callable `--name`), matching
 *   the call site `$$name(...)`. `$name` and `--name` are also accepted.
 * - Parameters and local variables use `$name` (declared/referenced as a custom
 *   property), exactly like a normal styles object.
 * - `result`, local-variable values, and parameter defaults flow through the
 *   Tasty DSL parser, so units, color tokens, auto-calc, and fallbacks all work.
 */

import { isFunctionsPolyfillEnabled } from '../config-state';
import type { FunctionDefinition, FunctionParameter } from '../injector/types';
import { closingParen } from '../parser/classify';
import type { StyleDetails } from '../parser/types';
import type { Styles } from '../styles/types';
import { checkTokenKey } from '../utils/check-token-key';
import { normalizeDslName } from '../utils/string';
import { customFunction, parseStyle, stringifyStyles } from '../utils/styles';

// ============================================================================
// Constants
// ============================================================================

/** Descriptor keys that are not local-variable declarations. */
const RESERVED_KEYS = new Set(['args', 'returns', 'result']);

/**
 * A parse-time function: receives the parsed (comma-separated) argument groups
 * and returns a CSS value string. This is the JS flavor of the unified
 * `functions` config (bare-name keys), distinct from declarative `@function`
 * definitions (`$$`-prefixed keys).
 */
export type ParseFunction = (groups: StyleDetails[]) => string;

/**
 * The unified `functions` map: keys are either bare names (parse functions,
 * value is a function) or `$$name`/`$name`/`--name` (declarative CSS functions,
 * value is a {@link FunctionDefinition} object).
 */
export type FunctionsConfig = Record<
  string,
  FunctionDefinition | ParseFunction
>;

// ============================================================================
// Token Parsing
// ============================================================================

/**
 * Parse a function name token into its CSS custom name.
 * Accepts `$$name`, `$name`, `--name`, or bare `name` → `--name`.
 */
export function parseFunctionName(token: string): string {
  if (token.startsWith('--')) return token;
  return `--${normalizeDslName(token.replace(/^\$\$?/, ''))}`;
}

/**
 * Parse a parameter / local-variable name token into its CSS custom name.
 * Accepts `$name`, `--name`, or bare `name` → `--name`.
 */
export function parseParamName(token: string): string {
  if (token.startsWith('--')) return token;
  checkTokenKey(token);
  return `--${normalizeDslName(token.replace(/^\$/, ''))}`;
}

// ============================================================================
// CSS Formatting
// ============================================================================

/** CSS takes a type with `|` or `*` only in `type()`, unlike `@property`. */
function formatType(syntax: string): string {
  return /^type\(|^[^|*]+$/.test(syntax) ? syntax : `type(${syntax})`;
}

/**
 * Format a single parameter (`--name <type>: default`).
 */
function formatParameter(token: string, param: FunctionParameter): string {
  const name = parseParamName(token);

  if (param === true) {
    return name;
  }

  if (typeof param === 'string') {
    return param ? `${name} ${formatType(param)}` : name;
  }

  let out = name;
  if (param.syntax) {
    out += ` ${formatType(param.syntax)}`;
  }
  if (param.default !== undefined) {
    out += `: ${parseStyle(param.default).output}`;
  }
  return out;
}

/**
 * Format the function prelude: `@function --name(params) returns <type>`.
 */
export function formatFunctionPrelude(
  name: string,
  args: FunctionDefinition['args'],
  returns?: string,
): string {
  const cssName = parseFunctionName(name);

  let params = '';
  if (Array.isArray(args)) {
    params = args.map((token) => formatParameter(token, true)).join(', ');
  } else if (args) {
    params = Object.entries(args)
      .map(([token, param]) => formatParameter(token, param))
      .join(', ');
  }

  const returnsPart = returns ? ` returns ${formatType(returns)}` : '';

  return `@function ${cssName}(${params})${returnsPart}`;
}

/**
 * Format the inner declarations of a @function rule (local variables + result).
 */
export function formatFunctionDeclarations(def: FunctionDefinition): string {
  const parts: string[] = [];

  for (const key of Object.keys(def)) {
    if (RESERVED_KEYS.has(key) || !key.startsWith('$')) continue;
    const value = def[key as `$${string}`];
    if (value === undefined) continue;
    parts.push(`${parseParamName(key)}: ${parseStyle(value).output};`);
  }

  parts.push(`result: ${parseStyle(def.result).output};`);

  return parts.join(' ');
}

/**
 * Format a complete @function rule as CSS.
 */
export function formatFunctionRule(
  name: string,
  def: FunctionDefinition,
): string {
  const prelude = formatFunctionPrelude(name, def.args, def.returns);
  return `${prelude} { ${formatFunctionDeclarations(def)} }`;
}

// ============================================================================
// Unified `functions` config: value-type split
// ============================================================================

/** A key is a CSS-function key when it carries the `$`/`--` prefix. */
function isCssFunctionKey(key: string): boolean {
  return key.startsWith('$') || key.startsWith('--');
}

/** Discriminate a unified `functions` entry by its value type. */
function isParseFunction(
  value: FunctionDefinition | ParseFunction,
): value is ParseFunction {
  return typeof value === 'function';
}

export type FunctionMismatch =
  | 'expected-definition' // function value under a `$$` key
  | 'expected-parse-function'; // object value under a bare key

/**
 * Split the unified `functions` map into the two internal registries:
 * - `parseFuncs`: JS parse functions (bare keys).
 * - `functionDefs`: declarative CSS `@function` definitions (`$$` keys).
 *
 * Entries whose key prefix does not match the value type are reported via
 * `onMismatch` and skipped.
 */
export function splitFunctions(
  map: FunctionsConfig,
  onMismatch?: (key: string, kind: FunctionMismatch) => void,
): {
  parseFuncs: Record<string, ParseFunction>;
  functionDefs: Record<string, FunctionDefinition>;
} {
  const parseFuncs: Record<string, ParseFunction> = {};
  const functionDefs: Record<string, FunctionDefinition> = {};

  for (const [key, value] of Object.entries(map)) {
    const cssKey = isCssFunctionKey(key);
    if (isParseFunction(value)) {
      if (cssKey) {
        onMismatch?.(key, 'expected-definition');
        continue;
      }
      parseFuncs[key] = value;
    } else {
      if (!cssKey) {
        onMismatch?.(key, 'expected-parse-function');
        continue;
      }
      functionDefs[key] = value;
    }
  }

  return { parseFuncs, functionDefs };
}

// ============================================================================
// Polyfill: compile a declarative @function into a parse-function closure
// ============================================================================

/**
 * Puts the values of a function's variables into a text of its definition. A
 * value stays as it is: `var(--gap)` in an argument is the property of the
 * element, also when the function has a `$gap` of its own.
 */
function inlineVars(
  text: string,
  valueOf: (name: string) => string | undefined,
): string {
  const vars = /var\(\s*(--[^\s,)]+)/g;
  let out = '';
  let from = 0;

  for (let match; (match = vars.exec(text));) {
    const value = valueOf(match[1]);
    const end = closingParen(text, match.index + 3);
    // The search goes on in the fallback of another property.
    if (value === undefined || end < 0) continue;
    out += text.slice(from, match.index) + value;
    from = vars.lastIndex = end + 1;
  }

  return out + text.slice(from);
}

/** Function names currently being expanded, to guard against recursion cycles. */
const inProgress = new Set<string>();

/**
 * Compile a declarative `@function` definition into a parse-function closure
 * that fully inlines the call into plain CSS (the `@function` polyfill).
 *
 * Parameters and local variables are substituted directly with their values,
 * so no function-internal custom properties are emitted (collisions are
 * structurally impossible). Self/mutually-recursive functions are not expanded:
 * the cycle guard bails and the call is left untouched.
 */
export function compileFunctionClosure(
  name: string,
  def: FunctionDefinition,
): ParseFunction {
  const cssName = parseFunctionName(name);
  const args: [string, FunctionParameter][] = Array.isArray(def.args)
    ? def.args.map((token) => [token, true])
    : Object.entries(def.args ?? {});
  const params = args.map(([token]) => parseParamName(token));
  const localKeys = Object.keys(def).filter(
    (key) => !RESERVED_KEYS.has(key) && key.startsWith('$'),
  );

  // The definition can call other functions. So it is built when it is called,
  // and again after one of them got another definition.
  let builtVersion = -1;
  let result = '';
  /** The defaults and the local variables. */
  const texts = new Map<string, string>();

  const build = () => {
    builtVersion = registryVersion;
    result = parseStyle(def.result).output;
    args.forEach(([, param], index) => {
      if (typeof param === 'object' && param.default !== undefined) {
        texts.set(params[index], parseStyle(param.default).output);
      }
    });
    for (const key of localKeys) {
      const value = def[key as `$${string}`];
      if (value === undefined) continue;
      texts.set(parseParamName(key), parseStyle(value).output);
    }
  };

  return (groups: StyleDetails[]): string => {
    if (inProgress.has(cssName)) return '';
    inProgress.add(cssName);
    try {
      if (builtVersion !== registryVersion) build();

      const values = new Map<string, string>();
      params.forEach((param, index) => {
        const arg = groups[index]?.output?.trim();
        if (arg || !texts.has(param)) values.set(param, arg || '');
      });
      for (const key of localKeys) values.delete(parseParamName(key));

      const valueOf = (variable: string): string | undefined => {
        const text = texts.get(variable);
        if (text !== undefined && !values.has(variable)) {
          // A variable that refers to itself has no value.
          values.set(variable, '');
          values.set(variable, inlineVars(text, valueOf));
        }
        return values.get(variable);
      };

      return inlineVars(result, valueOf);
    } finally {
      inProgress.delete(cssName);
    }
  };
}

/** CSS function name -> serialized definition, to dedupe polyfill registration. */
const registeredFunctionDefs = new Map<string, string>();

/** Changes with each registration. */
let registryVersion = 0;

/**
 * Register a declarative `@function` as a parse-function closure so the parser
 * inlines its call sites. Deduplicated by name + definition; a later, different
 * definition of the same name overrides the previous one (local wins).
 */
export function registerFunctionPolyfill(
  name: string,
  definition: FunctionDefinition,
): void {
  const cssName = parseFunctionName(name);
  const serialized = JSON.stringify(definition);
  if (registeredFunctionDefs.get(cssName) === serialized) return;
  registeredFunctionDefs.set(cssName, serialized);
  registryVersion++;
  customFunction(cssName, compileFunctionClosure(name, definition));
}

/**
 * A part of each key and name that is made from the values of `styles`. With
 * the polyfill, a call becomes what the function returns, so the CSS depends on
 * the definitions too. They count also when no value has a call, because a
 * token, a unit or a handler can bring one.
 */
export function getFunctionsKey(styles: Styles): string {
  const functions = styles['@function'];
  return functions && isFunctionsPolyfillEnabled()
    ? `\0fn:${stringifyStyles(functions)}`
    : '';
}

/** Clear polyfill registration bookkeeping (used by resetConfig in tests). */
export function resetFunctionPolyfills(): void {
  registeredFunctionDefs.clear();
}
