/**
 * How a component reads the props of an instance and lays them over its options.
 *
 * Each `create*()` function runs once, for the options of a component. What it
 * returns runs in every render.
 */

import { baseStylePropsRegistry } from '../styles/base-props';
import { BASE_STYLES } from '../styles/list';
import type { Styles } from '../styles/types';
import type { Mods, Tokens } from '../types';
import type { PropNames, Props } from './types';

/** Move the listed props out of `props`, into a new object. */
export function takeProps(
  props: Props,
  names: readonly string[],
): Props | undefined {
  let taken: Props | undefined;
  for (const name of names) {
    if (name in props) {
      if (!taken) taken = {};
      taken[name] = props[name];
      delete props[name];
    }
  }
  return taken;
}

/**
 * Returns the function that moves the style props out of `props`: the ones of
 * the `styleProps` option, `BASE_STYLES`, and what
 * `configure({ baseStyleProps })` adds.
 */
export function createStyleProps(
  option: readonly string[] | undefined,
): (props: Props) => Styles | undefined {
  const ownNames: readonly string[] = option
    ? option.concat(BASE_STYLES)
    : BASE_STYLES;

  // `configure()` can run after the component was created, and `resetConfig()`
  // reopens the configuration. So the names are read again when the version
  // changes.
  let names = ownNames;
  let version = -1;

  return (props) => {
    if (version !== baseStylePropsRegistry.version) {
      const promoted = baseStylePropsRegistry.list;
      names = promoted.length === 0 ? ownNames : ownNames.concat(promoted);
      version = baseStylePropsRegistry.version;
    }
    return takeProps(props, names) as Styles | undefined;
  };
}

/** Returns the function that moves the `modProps` out of `props`. */
export function createModProps(
  option: PropNames | undefined,
): (props: Props) => Mods | undefined {
  if (!option) return () => undefined;

  const names: readonly string[] = Array.isArray(option)
    ? option
    : Object.keys(option);
  return (props) => takeProps(props, names) as Mods | undefined;
}

/**
 * Returns the function that moves the `tokenProps` out of `props`, keyed by
 * their tokens. In a list, `progress` stands for `$progress`, and `accentColor`
 * for `#accent`.
 */
export function createTokenProps(
  option: PropNames | undefined,
): (props: Props) => Tokens | undefined {
  if (!option) return () => undefined;

  const mapping = Array.isArray(option)
    ? option.map((name: string) => [
        name,
        name.endsWith('Color') && name.length > 5
          ? `#${name.slice(0, -5)}`
          : `$${name}`,
      ])
    : (Object.entries(option) as [name: string, token: string][]);

  return (props) => {
    let tokens: Props | undefined;
    for (const [name, token] of mapping) {
      if (name in props) {
        if (!tokens) tokens = {};
        tokens[token] = props[name];
        delete props[name];
      }
    }
    return tokens as Tokens | undefined;
  };
}

function assignDefined(target: Props, source: object | null | undefined): void {
  if (!source) return;
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined) target[key] = value;
  }
}

/**
 * Layer `mods` or `tokens` maps key by key, later ones winning: the option's,
 * the instance's, then the mod or token props. A missing layer is skipped, and
 * so is an `undefined` value, as `mergeStyles` skips one: a wrapper forwarding
 * `isActive={props.isActive}` keeps the option's `isActive`. A lone map comes
 * back as is, without a copy.
 */
export function layerMaps<T extends object>(
  option: T | null | undefined,
  instance: T | null | undefined,
  props: T | undefined,
): T | undefined {
  if (!instance && !props) return option ?? undefined;
  if (!option && !props) return instance ?? undefined;
  if (!option && !instance) return props;

  const layered: Props = { ...option };
  assignDefined(layered, instance);
  assignDefined(layered, props);
  return layered as T;
}

/**
 * `theme` renders as `data-theme`, the attribute of a `theme` mod. So it is one,
 * under an explicit `theme` in the `mods` next to it.
 */
export function withTheme(
  mods: Mods | null | undefined,
  theme: string | undefined,
): Mods | null | undefined {
  return theme === undefined ? mods : { theme, ...mods };
}

/**
 * Two class names, one after the other. The option's comes before the
 * instance's, so a class a library needs stays when an instance adds one, and
 * the generated ones come last.
 *
 * Some components, such as React Aria's, take a function of their state in place
 * of a text. Then the result is a function too, which only the component can
 * call.
 */
export function joinClassName(first: unknown, second: unknown): unknown {
  if (!first || !second) return first || second;
  if (typeof first !== 'function' && typeof second !== 'function') {
    return `${first as string} ${second as string}`;
  }
  return (state: unknown) =>
    joinClassName(
      typeof first === 'function' ? first(state) : first,
      typeof second === 'function' ? second(state) : second,
    );
}

/**
 * The `style` option under the instance's, key by key, as `layerMaps` layers
 * `mods`. An instance value that isn't an object (react-aria-components takes
 * a function) replaces it.
 */
export function layerStyle(option: unknown, instance: unknown): unknown {
  return option &&
    instance &&
    typeof option === 'object' &&
    typeof instance === 'object'
    ? layerMaps(option, instance, undefined)
    : (instance ?? option);
}

/**
 * An inline style over the custom properties of `tokens`. It can be a function,
 * as in {@link joinClassName}.
 */
export function joinStyle(
  tokenStyle: object | undefined,
  style: unknown,
): unknown {
  if (!tokenStyle || !style) return style || tokenStyle;
  if (typeof style === 'function') {
    return (state: unknown) => joinStyle(tokenStyle, style(state));
  }
  return { ...tokenStyle, ...(style as object) };
}

/**
 * Put back each option that an instance value left `undefined`, so a wrapper can
 * forward its props unchanged. `null` still replaces it. `props` already holds
 * every option key, spread first, so this only writes keys it has: no shape
 * change on the render path.
 */
export function restoreDefaultProps(
  props: Props,
  options: Props,
  keys: readonly string[],
): void {
  for (const key of keys) {
    if (props[key] === undefined) props[key] = options[key];
  }
}

/**
 * Set the HTML attribute and the data attribute of one is* prop. A DOM tag
 * gets only the HTML attribute; a component also keeps the prop under its
 * own name, because React Aria Components read `isDisabled`, not `disabled`,
 * while components written for older versions read `disabled`. When both
 * forms are set, the is* prop wins.
 */
function handleIsProperty(
  props: Props,
  isProperty: string,
  targetAttribute: string,
  dataAttribute: string,
  isComponent: boolean,
) {
  // Checked with `in` first: most elements get no is* prop, and this runs on
  // every render (`pnpm bench:overhead`).
  if (isProperty in props) {
    const isValue = props[isProperty];
    // An is* prop left undefined (a wrapper forwarding its own optional prop)
    // doesn't override the HTML attribute.
    if (isValue !== undefined) props[targetAttribute] = isValue;
    if (!isComponent) delete props[isProperty];
  }

  if (!(dataAttribute in props) && props[targetAttribute]) {
    props[dataAttribute] = '';
  }
}

export function handleIsProperties(props: Props, isComponent: boolean): void {
  handleIsProperty(
    props,
    'isDisabled',
    'disabled',
    'data-disabled',
    isComponent,
  );
  handleIsProperty(props, 'isHidden', 'hidden', 'data-hidden', isComponent);
  handleIsProperty(props, 'isChecked', 'checked', 'data-checked', isComponent);
}
