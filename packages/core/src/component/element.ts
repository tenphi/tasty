import { propHandlerRegistry } from '../prop-handlers';
import type { RequestScope } from '../rsc-cache';
import { modAttrs } from '../utils/mod-attrs';
import { processTokens } from '../utils/process-tokens';
import {
  createModProps,
  createStyleProps,
  createTokenProps,
  handleIsProperties,
  joinClassName,
  joinStyle,
  layerMaps,
  layerStyle,
  restoreDefaultProps,
  takeProps,
  withTheme,
} from './props';
import { createClassNames, createVariants } from './styles';
import type { ComponentOptions, Props, ResolvedElement } from './types';

/**
 * `tasty({ … })` without a framework: from the props of an instance to its
 * element. It runs once for a component. Call what it returns in each render,
 * because it reads the configuration, and gives the CSS to the page or to the
 * request of `scope`.
 */
export function createElementResolver(
  options: ComponentOptions,
  scope: RequestScope,
): (props: Props) => ResolvedElement {
  const {
    as: typeOption = 'div',
    element: elementOption,
    styles: stylesOption,
    styleProps,
    modProps,
    tokenProps,
    variants,
    variant: variantOption,
    tokens: tokensOption,
    mods: modsOption,
    theme: themeOption,
    qa: qaOption,
    qaVal: qaValOption,
    className: classNameOption,
    style: styleOption,
    elements: _elements,
    // Not a default prop: all instances would share it.
    ref: _ref,
    ...defaultProps
  } = options;
  // The mods go over these.
  const defaultAttributeKeys = Object.keys(defaultProps).filter((name) =>
    name.startsWith('data-'),
  );
  const defaultAttributes = takeProps(defaultProps, defaultAttributeKeys) ?? {};
  const defaultPropKeys = Object.keys(defaultProps);
  const defaultMods = withTheme(modsOption, themeOption);

  const takeStyleProps = createStyleProps(styleProps);
  const takeModProps = createModProps(modProps);
  const takeTokenProps = createTokenProps(tokenProps);
  const getVariantStyles = createVariants(
    stylesOption,
    variants,
    variantOption,
  );
  const getClassNames = createClassNames(scope);

  return (instanceProps) => {
    // First of all, because a default can be a style prop, a mod prop or a token
    // prop, or one that a prop handler takes.
    let incomingProps = instanceProps;
    if (defaultPropKeys.length > 0) {
      incomingProps = { ...defaultProps, ...instanceProps };
      restoreDefaultProps(incomingProps, defaultProps, defaultPropKeys);
    }

    // Global props middleware (`configure({ propHandlers })`). Runs before any
    // destructuring so a handler can rewrite every tasty prop — `styles`, `mods`,
    // `tokens`, `variant`, `as`, `element`, `qa` — and strip its own custom props
    // so they never reach the DOM.
    // Fast path while nothing is registered: one property load and one branch.
    let allProps = incomingProps;
    const applyPropHandlers = propHandlerRegistry.apply;
    if (applyPropHandlers) {
      allProps = applyPropHandlers(incomingProps);
      // A handler that builds new props can forget the ref, and then it would
      // stay empty without a word.
      if ('ref' in incomingProps && !('ref' in allProps)) {
        allProps = { ...allProps, ref: incomingProps.ref };
      }
    }

    const {
      as,
      styles,
      variant,
      mods,
      element,
      qa,
      qaVal,
      className,
      tokens,
      style,
      theme,
      // By name: among the other props it is copied twice, and a mount with a
      // ref is measurably slower.
      ref,
      ...otherProps
    } = allProps as ComponentOptions;

    // These move their props out of `otherProps`.
    const propStyles = takeStyleProps(otherProps);
    const propMods = takeModProps(otherProps);
    const propTokens = takeTokenProps(otherProps);

    const { className: ownClassName, inlineStyles } = getClassNames(
      getVariantStyles(variant),
      styles,
      propStyles,
    );

    // The order is the same for all: the option, the instance, then mod or
    // token props. An inline style goes over the tokens.
    //
    // No function is called inside the object below. A render is measurably
    // slower then (`pnpm bench:overhead`).
    const dataAttributes = modAttrs(
      layerMaps(defaultMods, withTheme(mods, theme), propMods),
    );
    const inlineStyle = joinStyle(
      processTokens(layerMaps(tokensOption, tokens, propTokens)),
      layerStyle(styleOption, style),
    );
    const allClassNames = joinClassName(
      joinClassName(classNameOption, className),
      ownClassName,
    );

    const props: Props = {
      'data-element': element || elementOption,
      'data-qa': qa || qaOption,
      'data-qaval': qaVal === 0 ? qaVal : qaVal || qaValOption,
      ...defaultAttributes,
      ...dataAttributes,
      ...otherProps,
      className: allClassNames,
      style: inlineStyle,
    };
    if (ref) props.ref = ref;

    restoreDefaultProps(props, defaultAttributes, defaultAttributeKeys);

    const type = as ?? typeOption;
    handleIsProperties(props, typeof type !== 'string');

    return { type, props, inlineStyles };
  };
}
