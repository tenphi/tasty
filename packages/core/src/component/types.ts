/**
 * The types of a component, as loose as core needs them. Each framework package
 * has strict ones for its users.
 */

import type { InlineStyle } from '../rsc-cache';
import type { Styles } from '../styles/types';
import type { Mods, Tokens } from '../types';

export type Props = Record<string, unknown>;

/** The `modProps` or `tokenProps` option: the names, or what each one means. */
export type PropNames = readonly string[] | Readonly<Props>;

/**
 * The options of `tasty({ … })` and of `tasty(Base, { … })`.
 *
 * An option that is not here is a default prop, with two exceptions. `ref` is
 * dropped, because all instances would share it. An extension merges its
 * `*Styles` options with those of an instance, as it does with `styles`.
 */
export interface ComponentOptions extends Props {
  /** A tag, or a component of the framework. */
  as?: unknown;
  element?: string;
  styles?: Styles;
  styleProps?: readonly string[];
  modProps?: PropNames;
  tokenProps?: PropNames;
  variants?: Record<string, Styles>;
  variant?: string;
  tokens?: Tokens;
  mods?: Mods;
  theme?: string;
  qa?: string;
  qaVal?: string | number;
  /**
   * A text, or a function that gives one, for a component that calls it. The
   * class of an instance comes after it.
   */
  className?: unknown;
  /** An object. The one of an instance goes over it, key by key. */
  style?: unknown;
  /** The framework makes these, with `createSubElementResolver()`. */
  elements?: Readonly<Record<string, SubElementOptions>>;
}

/** One of the `elements`: a tag, or a tag with its defaults. */
export type SubElementOptions =
  string | { as?: string; qa?: string; qaVal?: string | number };

/** What a framework renders for an instance. */
export interface ResolvedElement {
  /** A tag, or a component of the framework. */
  type: unknown;
  /**
   * A new object, with the names that React has: the class is in `className`,
   * as a function if one was given, and `style` is an object. One that is
   * `undefined` is not set.
   */
  props: Props;
  /** What to render in `<style>` tags. Only where nothing else writes the CSS. */
  inlineStyles?: readonly InlineStyle[];
}
