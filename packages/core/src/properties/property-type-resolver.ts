/**
 * PropertyTypeResolver
 *
 * Automatically infers CSS @property types from custom property values.
 * Supports deferred resolution for var() reference chains of arbitrary depth.
 */

import type { PropertyDefinition } from '../injector/types';

import { inferSyntaxFromValue } from './index';

/**
 * One `--name: value` declaration, with the surrounding whitespace dropped.
 *
 * The value is anchored on `\S` at both ends so no two quantifiers can claim
 * the same character. A lazy `(.+?)\s*$` is quadratic on a value of nothing
 * but spaces — every split point gets tried (CodeQL `js/polynomial-redos`).
 */
const CUSTOM_PROP_DECL = /^\s*(--[a-z0-9_-]+)\s*:\s*(\S|\S.*\S)\s*$/i;
const SINGLE_VAR_REF = /^var\((--[a-z0-9_-]+)\)$/i;

type RegisterProperty = (name: string, definition: PropertyDefinition) => void;

const inferred = (
  syntax: string,
  initialValue: string,
): PropertyDefinition => ({ syntax, inherits: true, initialValue });

export class PropertyTypeResolver {
  /** propName → list of props waiting on it */
  private reverseDeps = new Map<string, string[]>();

  /** Another resolver, with the props that wait in this one. */
  clone(): PropertyTypeResolver {
    const copy = new PropertyTypeResolver();
    for (const [name, dependents] of this.reverseDeps) {
      copy.reverseDeps.set(name, [...dependents]);
    }
    return copy;
  }

  /**
   * Scan CSS declarations and auto-register @property for custom properties
   * whose types can be inferred from their values.
   */
  scanDeclarations(
    declarations: string,
    isPropertyDefined: (name: string) => boolean,
    registerProperty: RegisterProperty,
  ): void {
    if (!declarations.includes('--')) return;

    const parts = declarations.split(/;+/);

    for (const part of parts) {
      if (!part.trim()) continue;

      const match = CUSTOM_PROP_DECL.exec(part);
      if (!match) continue;

      const propName = match[1];
      const value = match[2].trim();

      if (isPropertyDefined(propName)) continue;

      // Name-based: --*-color properties are always <color> (from #name tokens)
      if (propName.endsWith('-color')) {
        registerProperty(propName, inferred('<color>', 'transparent'));
        continue;
      }

      // Name-based: --*-line-height accepts numbers, lengths, and percentages
      if (propName.endsWith('-line-height')) {
        registerProperty(
          propName,
          inferred('<number> | <length-percentage>', '0'),
        );
        continue;
      }

      // Name-based: --*-opacity accepts numbers and percentages
      if (propName.endsWith('-opacity')) {
        registerProperty(propName, inferred('<number> | <percentage>', '0'));
        continue;
      }

      // Single var() reference → record dependency for deferred resolution
      const varMatch = SINGLE_VAR_REF.exec(value);
      if (varMatch) {
        const depName = varMatch[1];
        this.addDependency(propName, depName);
        continue;
      }

      // Skip complex expressions (calc, multiple var, etc.)
      if (this.isComplexValue(value)) continue;

      const type = inferSyntaxFromValue(value);
      if (!type) continue;

      this.resolve(
        propName,
        inferred(type.syntax, type.initialValue),
        isPropertyDefined,
        registerProperty,
      );
    }
  }

  private addDependency(propName: string, depName: string): void {
    if (propName === depName) return;

    let dependents = this.reverseDeps.get(depName);
    if (!dependents) {
      dependents = [];
      this.reverseDeps.set(depName, dependents);
    }
    if (!dependents.includes(propName)) {
      dependents.push(propName);
    }
  }

  private resolve(
    propName: string,
    definition: PropertyDefinition,
    isPropertyDefined: (name: string) => boolean,
    registerProperty: RegisterProperty,
    resolving?: Set<string>,
  ): void {
    if (!resolving) resolving = new Set();
    if (resolving.has(propName)) return;
    resolving.add(propName);

    if (!isPropertyDefined(propName)) {
      registerProperty(propName, definition);
    }

    const dependents = this.reverseDeps.get(propName);
    if (dependents) {
      this.reverseDeps.delete(propName);

      for (const dependent of dependents) {
        if (isPropertyDefined(dependent)) continue;

        this.resolve(
          dependent,
          definition,
          isPropertyDefined,
          registerProperty,
          resolving,
        );
      }
    }
  }

  private isComplexValue(value: string): boolean {
    if (value.includes('calc(')) return true;
    const firstVar = value.indexOf('var(');
    if (firstVar === -1) return false;
    if (value.indexOf('var(', firstVar + 4) !== -1) return true;
    return !SINGLE_VAR_REF.test(value);
  }
}
