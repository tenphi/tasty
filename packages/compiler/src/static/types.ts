import type { Styles } from '@tastyle/core';

/**
 * Static style definition returned by tastyStatic().
 *
 * @example
 * ```typescript
 * const button = tastyStatic({ fill: '#blue' });
 *
 * <div className={button.className} />
 *
 * // Extension:
 * const primary = tastyStatic(button, { fill: '#purple' });
 * ```
 */
export interface StaticStyle {
  /**
   * Generated className(s) for use in JSX.
   * May contain multiple space-separated class names due to chunking.
   */
  className: string;

  /**
   * The original (or merged) styles object.
   * Available for extension via tastyStatic(base, overrides).
   */
  styles: Styles;

  /**
   * Returns className, for template literals: `${button} other`.
   */
  toString(): string;
}

/**
 * Create a StaticStyle object, like the one the Babel plugin writes.
 */
export function createStaticStyle(
  className: string,
  styles: Styles,
): StaticStyle {
  return {
    className,
    styles,
    toString() {
      return this.className;
    },
  };
}

/**
 * Type guard to check if a value is a StaticStyle object.
 */
export function isStaticStyle(value: unknown): value is StaticStyle {
  return (
    typeof value === 'object' &&
    value !== null &&
    'className' in value &&
    'styles' in value &&
    'toString' in value &&
    typeof (value as StaticStyle).className === 'string' &&
    typeof (value as StaticStyle).styles === 'object'
  );
}
