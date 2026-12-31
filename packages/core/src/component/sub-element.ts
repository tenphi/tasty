import type { Mods, Tokens } from '../types';
import { modAttrs } from '../utils/mod-attrs';
import { processTokens } from '../utils/process-tokens';
import { handleIsProperties, joinStyle } from './props';
import type { Props, ResolvedElement, SubElementOptions } from './types';

/**
 * One of the `elements`, such as `Card.Title`, without a framework: from the
 * props of an instance to its element. It has no styles of its own, because the
 * component styles it by its `data-element`.
 */
export function createSubElementResolver(
  name: string,
  options: SubElementOptions,
): (props: Props) => ResolvedElement {
  const {
    as,
    qa: qaOption,
    qaVal: qaValOption,
  } = typeof options === 'string' ? { as: options } : options;
  const type = as ?? 'div';

  return (props) => {
    const {
      qa,
      qaVal,
      mods,
      tokens,
      theme,
      className,
      style,
      ref,
      ...otherProps
    } = props;

    const dataAttributes = modAttrs(mods as Mods | undefined);
    const inlineStyle = joinStyle(
      processTokens(tokens as Tokens | undefined),
      style,
    );

    const elementProps: Props = {
      'data-element': name,
      'data-qa': qa || qaOption,
      'data-qaval': qaVal === 0 ? qaVal : qaVal || qaValOption,
      'data-theme': theme,
      ...dataAttributes,
      ...otherProps,
      className,
      style: inlineStyle,
    };
    if (ref) elementProps.ref = ref;

    handleIsProperties(elementProps, typeof type !== 'string');

    // Leave out what nobody set: the payload of Server Components has a word for
    // each undefined prop.
    for (const prop of [
      'data-qa',
      'data-qaval',
      'data-theme',
      'className',
      'style',
    ]) {
      if (elementProps[prop] === undefined) delete elementProps[prop];
    }

    return { type, props: elementProps };
  };
}
