/**
 * `tasty()` for Vue, as small as it can be. It is not published. The tests next
 * to it show that `internal/runtime` has what a second framework needs. So it
 * takes from core only that entry and the public ones.
 *
 * What is here is what differs from React: how props arrive, where the class and
 * the slots go, and how a render finds its request and its batch window.
 */

import {
  h,
  hasInjectionContext,
  inject,
  isProxy,
  normalizeClass,
  normalizeStyle,
} from 'vue';
import type { Component, FunctionalComponent, InjectionKey, Slots } from 'vue';
import { BASE_STYLES } from '@tastyle/core';
import {
  closeBatchWindow,
  createElementResolver,
  createExtensionResolver,
  createSubElementResolver,
  openBatchWindow,
} from '@tastyle/core/internal/runtime';
import type {
  ComponentOptions,
  Props,
  RequestScope,
} from '@tastyle/core/internal/runtime';
import type { ServerStyleCollector } from '@tastyle/core/ssr';

export type VueTastyComponent = FunctionalComponent<Props> &
  Record<string, FunctionalComponent<Props>>;

// ---------------------------------------------------------------------------
// The request
// ---------------------------------------------------------------------------

/** `app.provide(COLLECTOR, collector)`: each request has an app of its own. */
export const COLLECTOR: InjectionKey<ServerStyleCollector> = Symbol('tasty');

export const requestScope: RequestScope = {
  // Outside of a render and of `setup()`, `inject()` warns.
  getCollector: () => (hasInjectionContext() ? inject(COLLECTOR, null) : null),
};

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

/** With `Boolean` first, Vue makes `true` of an attribute without a value. */
const STYLE_TYPE = [Boolean, String, Number, Array, Object];

const SUB_ELEMENT_PROPS = {
  ...typesOf(['qa', 'qaVal', 'mods', 'tokens', 'theme']),
  ...typesOf(['isDisabled', 'isHidden', 'isChecked'], Boolean),
  ...typesOf(['disabled', 'hidden', 'checked'], Boolean),
};
const ELEMENT_PROPS = {
  ...SUB_ELEMENT_PROPS,
  ...typesOf(['as', 'element', 'styles', 'variant']),
  ...typesOf(BASE_STYLES, STYLE_TYPE),
};

/** The type of each prop, from a list of names or from a map as Vue has it. */
function typesOf(props: unknown, type: unknown = null): Props {
  if (Array.isArray(props)) {
    return Object.fromEntries(props.map((name) => [name, type]));
  }
  return Object.fromEntries(
    Object.entries((props ?? {}) as Props).map(([name, definition]) => {
      const own = (definition as { type?: unknown } | null)?.type ?? definition;
      // In `modProps`, `['small', 'large']` is a list of values.
      const isType = [own].flat().every((item) => typeof item === 'function');
      return [name, isType ? own : null];
    }),
  );
}

/**
 * The options or the props as core takes them: under the names that React has,
 * and without the props that nobody passed.
 */
function toCore({ class: className, style, ...others }: Props): Props {
  const props: Props = {};
  for (const name in others) {
    if (others[name] !== undefined) props[name] = others[name];
  }
  if (className) props.className = normalizeClass(className);
  // In a list, a text is parsed too.
  if (style) props.style = normalizeStyle([style]);
  // Core keeps what it computed for a styles object. One of `reactive()` changes
  // in place, and a copy is a new object in each render.
  if (isProxy(props.styles)) props.styles = { ...(props.styles as object) };
  return props;
}

/** On a server, Vue writes an empty `class` and `style` for `undefined`. */
function toVue(props: Props): Props {
  const attrs: Props = {};
  for (const name in props) {
    if (props[name] !== undefined) {
      attrs[name === 'className' ? 'class' : name] = props[name];
    }
  }
  return attrs;
}

// ---------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------

/** A functional component, so that a `ref` gets the DOM element, as in React. */
function defineComponent(
  types: Props,
  resolve: (props: Props) => { type: unknown; props: Props },
): VueTastyComponent {
  const TastyComponent = (
    declared: Props,
    { attrs, slots }: { attrs: Props; slots: Slots },
  ) => {
    const { type, props } = resolve(toCore({ ...attrs, ...declared }));
    return typeof type === 'string'
      ? h(type, toVue(props), slots.default?.())
      : h(type as Component, toVue(props), slots);
  };

  return Object.assign(TastyComponent, {
    // A declared prop can be written as `is-loading`. Without the default, Vue
    // makes `false` of a Boolean that nobody passes, and that unsets a mod.
    props: Object.fromEntries(
      Object.entries(types).map(([name, type]) => [
        name,
        { type, default: undefined },
      ]),
    ),
    // Core returns all attributes. Vue would add them a second time.
    inheritAttrs: false,
  }) as unknown as VueTastyComponent;
}

/** The options are a plain object, and so is the component of a `.vue` file. */
function isComponent(value: object): value is Component {
  return (
    typeof value === 'function' ||
    ['setup', 'render', 'template'].some((key) => key in value)
  );
}

/** The `styleProps` of each component made here, with those of its bases. */
const stylePropsOf = new WeakMap<object, readonly string[]>();

/** `tasty({ … })` and `tasty(Base, { … })`, with `class` for `className`. */
export function tasty(first: object, extension: Props = {}): VueTastyComponent {
  const Base = isComponent(first) ? first : undefined;
  const options = toCore(
    Base ? extension : (first as Props),
  ) as ComponentOptions;
  const { styleProps, modProps, tokenProps, elements = {} } = options;
  const ownTypes = {
    ...typesOf(styleProps, STYLE_TYPE),
    ...typesOf(modProps),
    ...typesOf(
      Array.isArray(tokenProps) ? tokenProps : Object.keys(tokenProps ?? {}),
    ),
  };

  let Result: VueTastyComponent;
  if (Base) {
    const baseStyleProps = stylePropsOf.get(Base);
    let resolve: ReturnType<typeof createExtensionResolver> | undefined;
    Result = defineComponent(
      {
        ...ELEMENT_PROPS,
        ...typesOf((Base as { props?: unknown }).props),
        ...ownTypes,
      },
      (props) => {
        resolve ??= createExtensionResolver(options, baseStyleProps);
        return { type: Base, props: resolve(props) };
      },
    );
    if (baseStyleProps) {
      stylePropsOf.set(Result, [...baseStyleProps, ...(styleProps ?? [])]);
    }
    // The sub-elements of the base. Vue's own names start with a small letter.
    for (const [name, value] of Object.entries(Base)) {
      if (/^[A-Z]/.test(name)) Result[name] = value;
    }
  } else {
    Result = defineComponent(
      { ...ELEMENT_PROPS, ...ownTypes },
      createElementResolver(options, requestScope),
    );
    stylePropsOf.set(Result, styleProps ?? []);
  }

  for (const [name, definition] of Object.entries(elements)) {
    Result[name] = defineComponent(
      SUB_ELEMENT_PROPS,
      createSubElementResolver(name, definition),
    );
  }
  return Result;
}

// ---------------------------------------------------------------------------
// Batched writes
// ---------------------------------------------------------------------------

const BatchEnd: FunctionalComponent = () => {
  closeBatchWindow();
  return null;
};
BatchEnd.inheritAttrs = false;

/**
 * Vue renders a tree from top to bottom, and calls the `mounted` and `updated`
 * hooks after all of it. So the last child closes the window: after the other
 * children have rendered, and before a hook can measure.
 */
export const TastyBatchProvider: FunctionalComponent = (_props, { slots }) => {
  openBatchWindow();
  // With a new object, Vue renders `BatchEnd` each time.
  return [slots.default?.(), h(BatchEnd, { render: {} })];
};
