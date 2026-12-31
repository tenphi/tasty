/**
 * What `tasty()` puts on an element, for every framework.
 *
 * The cases are data: the options of a component and the props of an instance go
 * in, and the element comes out. `styles` in `out` are the ones that the element
 * has in the end. Its class names and its CSS are what core gives for them, so a
 * case needs no generated name.
 *
 * Each framework package renders all of them, on a server and in a browser. The
 * props have the names that React has. A package with others, such as `class`,
 * renames them.
 */

import { computeStylesWith } from '../compute-styles';
import { configure } from '../config';
import type { TastyConfig } from '../config';
import { getCSSText } from '../injector';
import { ServerStyleCollector } from '../ssr/collector';
import type { Styles } from '../styles/types';
import { mergeStyles } from '../utils/merge-styles';

type Props = Record<string, unknown>;

export interface ComponentInput {
  /** Of `tasty({ … })`, then of each `tasty(Base, { … })` over it. */
  options: [base: Props, ...extensions: Props[]];
  /** The one of the `elements` to render, in place of the component. */
  part?: string;
  /** The props of the first render in a browser. `props` when it is not here. */
  before?: Props;
  props?: Props;
}

export interface ComponentCase extends ComponentInput {
  name: string;
  config?: TastyConfig;
  out: {
    /** `div` when it is not here. */
    tag?: string;
    /** The class names before the generated ones. */
    className?: string;
    attributes?: Record<string, string>;
    styles?: Styles;
  };
}

const variants = { default: { fill: '#a' }, danger: { fill: '#b' } };
const margin = { margin: '1x' };

export const componentCases: ComponentCase[] = [
  // Styles
  {
    name: 'styles',
    options: [{ as: 'section', styles: { color: '#text', padding: '2x' } }],
    out: { tag: 'section', styles: { color: '#text', padding: '2x' } },
  },
  {
    name: 'no styles',
    options: [{}],
    props: { id: 'a' },
    out: { attributes: { id: 'a' } },
  },
  {
    name: 'styles of an instance over the option',
    options: [{ styles: { color: '#text', fill: { _: '#a', hovered: '#b' } } }],
    props: { styles: { color: '#own', fill: { hovered: '#c' } } },
    out: { styles: { color: '#own', fill: { _: '#a', hovered: '#c' } } },
  },
  {
    name: 'empty styles of an instance',
    options: [{ styles: { padding: '2x' } }],
    props: { styles: {} },
    out: { styles: { padding: '2x' } },
  },
  {
    name: 'style props over the styles of an instance',
    options: [
      {
        styles: { width: '1x', height: '1x' },
        styleProps: ['width', 'height'],
      },
    ],
    props: { styles: { width: '2x' }, width: '3x', height: undefined },
    out: { styles: { width: '3x', height: '1x' } },
  },
  {
    name: 'base styles as props of every component',
    options: [{}],
    props: { display: 'grid', title: 'a' },
    out: { attributes: { title: 'a' }, styles: { display: 'grid' } },
  },
  {
    name: 'base styles next to the style props of a component',
    options: [{ styleProps: ['width'] }],
    props: { width: '2x', display: 'grid' },
    out: { styles: { width: '2x', display: 'grid' } },
  },
  {
    name: 'a style prop that only the render before had',
    options: [{ styles: { width: '1x' }, styleProps: ['width'] }],
    before: { width: '2x' },
    out: { styles: { width: '1x' } },
  },
  {
    name: 'style props of the configuration',
    config: { baseStyleProps: ['radius'] },
    options: [{}],
    props: { radius: '1x' },
    out: { styles: { radius: '1x' } },
  },
  {
    name: 'a recipe',
    config: { recipes: { card: { radius: '1r', padding: '1x' } } },
    options: [{ styles: { recipe: 'card', padding: '2x' } }],
    out: { styles: { radius: '1r', padding: '2x' } },
  },

  // Variants
  {
    name: 'an extension and a recipe in a sub-element of a sub-element',
    config: { recipes: { card: { radius: '1r' } } },
    options: [
      { styles: { Title: { Icon: { fill: { _: '#a', hovered: '#b' } } } } },
      { styles: { Title: { Icon: { recipe: 'card' } } } },
    ],
    props: { styles: { Title: { Icon: { fill: { hovered: '#c' } } } } },
    out: {
      styles: {
        Title: { Icon: { radius: '1r', fill: { _: '#a', hovered: '#c' } } },
      },
    },
  },
  {
    name: 'the default variant',
    options: [{ styles: { color: '#text' }, variants }],
    out: { styles: { color: '#text', fill: '#a' } },
  },
  {
    name: 'the variant of an instance',
    options: [{ styles: { color: '#text', fill: '#base' }, variants }],
    props: { variant: 'danger' },
    out: { styles: { color: '#text', fill: '#b' } },
  },
  {
    name: 'the variant option, for a variant that does not exist',
    options: [{ variants, variant: 'danger' }],
    props: { variant: 'none' },
    out: { styles: { fill: '#b' } },
  },
  {
    name: 'variants without a default one',
    options: [{ styles: { color: '#text' }, variants: { a: { fill: '#a' } } }],
    out: { styles: { color: '#text' } },
  },
  {
    name: "the 'default' variant, which is not the one of the option",
    options: [{ variants: { a: { fill: '#a' } }, variant: 'a' }],
    props: { variant: 'default' },
    out: {},
  },
  {
    name: 'another variant with the same styles object',
    options: [{ variants }],
    before: { variant: 'danger', styles: margin },
    props: { variant: 'default', styles: margin },
    out: { styles: { fill: '#a', margin: '1x' } },
  },
  {
    name: 'a mod prop with the name `variant`',
    options: [{ modProps: { variant: ['solid', 'plain'] }, variant: 'solid' }],
    out: { attributes: { 'data-variant': 'solid' } },
  },
  {
    name: 'a mod prop with the name `variant`, of an instance',
    options: [{ modProps: ['variant'], variant: 'solid' }],
    props: { variant: 'plain' },
    out: { attributes: { 'data-variant': 'plain' } },
  },
  {
    name: 'a mod prop with the name `variant`, in an extension',
    options: [{}, { modProps: ['variant'], variant: 'solid' }],
    out: { attributes: { 'data-variant': 'solid' } },
  },
  {
    name: 'a mod prop with the name `variant`, with a default of an extension',
    options: [
      { modProps: ['variant'], variant: 'solid' },
      { variant: 'plain' },
    ],
    out: { attributes: { 'data-variant': 'plain' } },
  },
  {
    name: 'the `variant` of a custom element',
    options: [{ as: 'x-button' }],
    props: { variant: 'plain' },
    out: { tag: 'x-button', attributes: { variant: 'plain' } },
  },
  {
    name: 'a variant with other styles for a sub-element',
    options: [
      {
        styles: { Title: { color: '#text' } },
        variants: { default: { Title: { color: '#a' } } },
      },
    ],
    out: { styles: { Title: { color: '#a' } } },
  },
  {
    name: 'a state map that extends every variant',
    options: [
      {
        styles: { fill: { hovered: '#hover' } },
        variants: { default: { fill: { _: '#a', pressed: '#p' } } },
      },
    ],
    out: { styles: { fill: { _: '#a', pressed: '#p', hovered: '#hover' } } },
  },
  {
    name: 'a state map that extends a sub-element of every variant',
    options: [
      {
        styles: { Title: { color: { hovered: '#hover' }, fill: '#f' } },
        variants: { default: { Title: { color: { _: '#a' } } } },
      },
    ],
    out: {
      styles: { Title: { fill: '#f', color: { _: '#a', hovered: '#hover' } } },
    },
  },
  {
    name: 'a variant with other steps for the keyframes of the base',
    options: [
      {
        styles: {
          animation: 'pulse 1s',
          '@keyframes': { pulse: { to: { opacity: 0 } } },
        },
        variants: { calm: { '@keyframes': { pulse: { to: { opacity: 1 } } } } },
      },
    ],
    props: { variant: 'calm' },
    out: {
      styles: {
        animation: 'pulse 1s',
        '@keyframes': { pulse: { to: { opacity: 1 } } },
      },
    },
  },
  {
    name: 'a variant without the sub-element of the base',
    options: [
      {
        styles: { color: '#text', Title: { color: { hovered: '#hover' } } },
        variants: { default: { Title: false } },
      },
    ],
    out: { styles: { color: '#text' } },
  },

  // Modifiers
  {
    name: 'mods',
    options: [{ mods: { size: 'small', active: true, open: true } }],
    props: { mods: { size: 'large', open: false, level: 2 } },
    out: {
      attributes: {
        'data-size': 'large',
        'data-active': '',
        'data-level': '2',
      },
    },
  },
  {
    name: 'mod props over mods',
    options: [{ modProps: ['isLoading', 'size'], mods: { size: 'small' } }],
    props: { isLoading: true, size: 'large', mods: { size: 'medium' } },
    out: { attributes: { 'data-is-loading': '', 'data-size': 'large' } },
  },
  {
    name: 'a mod prop that nobody passes',
    options: [
      {
        modProps: { isLoading: Boolean, size: ['small', 'large'] },
        mods: { isLoading: true },
      },
    ],
    out: { attributes: { 'data-is-loading': '' } },
  },
  {
    name: 'a mod prop that is undefined',
    options: [{ modProps: ['isLoading'], mods: { isLoading: true } }],
    props: { isLoading: undefined },
    out: { attributes: { 'data-is-loading': '' } },
  },
  {
    name: 'a mod prop that is false',
    options: [{ modProps: ['isLoading'], mods: { isLoading: true } }],
    props: { isLoading: false },
    out: {},
  },
  {
    name: 'mods over default props, and attributes over both',
    options: [
      {
        'data-size': 'a',
        'data-tone': 'a',
        'data-part': 'a',
        mods: { size: 'b', tone: 'b' },
      },
    ],
    props: { 'data-tone': 'c', 'data-part': undefined },
    out: {
      attributes: { 'data-size': 'b', 'data-tone': 'c', 'data-part': 'a' },
    },
  },
  {
    name: 'defaults of style props, mod props and token props',
    options: [
      {
        styleProps: ['padding'],
        modProps: ['size'],
        tokenProps: ['gap'],
        padding: '1x',
        display: 'flex',
        size: 'large',
        gap: '2px',
      },
    ],
    props: { padding: undefined, display: 'grid' },
    out: {
      attributes: { 'data-size': 'large', style: '--gap:2px' },
      styles: { padding: '1x', display: 'grid' },
    },
  },
  {
    name: 'an instance over those defaults, in `styles`, `mods` and `tokens`',
    options: [
      {
        styleProps: ['padding'],
        modProps: ['size'],
        tokenProps: ['gap'],
        styles: { padding: '3x', fill: '#a' },
        mods: { size: 'huge' },
        padding: { _: '1x', hovered: '2x' },
        size: 'large',
        gap: '2px',
      },
    ],
    props: {
      styles: { padding: { hovered: '4x' } },
      mods: { size: 'small' },
      tokens: { $gap: '1px' },
    },
    out: {
      attributes: { 'data-size': 'small', style: '--gap:1px' },
      styles: { padding: { _: '1x', hovered: '4x' }, fill: '#a' },
    },
  },
  {
    name: 'a variant over the default of a style prop',
    config: { baseStyleProps: ['radius'] },
    options: [
      {
        styleProps: ['padding'],
        padding: '1x',
        radius: '1x',
        variants: { big: { padding: '9x' }, round: { radius: '9x' } },
      },
      { variants: { big: { radius: '9x' } } },
    ],
    props: { variant: 'big' },
    out: { styles: { padding: '9x', radius: '9x' } },
  },
  {
    name: 'an extension with the same props over those defaults',
    options: [
      {
        styleProps: ['padding'],
        modProps: ['size'],
        tokenProps: ['gap'],
        padding: '1x',
        size: 'large',
        gap: '2px',
      },
      { styleProps: ['padding'], modProps: ['size'], tokenProps: ['gap'] },
    ],
    props: { padding: '2x', size: 'small', gap: '1px' },
    out: {
      attributes: { 'data-size': 'small', style: '--gap:1px' },
      styles: { padding: '2x' },
    },
  },
  {
    name: 'defaults of the props that an extension adds',
    options: [
      { styles: { padding: '1x' } },
      {
        styleProps: ['padding', 'fill'],
        modProps: ['size', 'tone'],
        tokenProps: ['gap'],
        styles: { padding: '3x' },
        mods: { active: true },
        padding: '2x',
        fill: '#a',
        size: 'large',
        tone: 'warm',
        gap: '2px',
      },
    ],
    props: { styles: { fill: '#b' }, mods: { size: 'small' }, tone: 'cold' },
    out: {
      attributes: {
        'data-active': '',
        'data-size': 'small',
        'data-tone': 'cold',
        style: '--gap:2px',
      },
      styles: { padding: '2x', fill: '#b' },
    },
  },
  {
    name: 'a default of an extension for a style prop of its base',
    config: { baseStyleProps: ['radius'] },
    options: [
      { styleProps: ['padding'] },
      { modProps: ['size'] },
      { padding: '1x', display: 'grid', radius: '1x', hide: true },
      { styles: { padding: '2x' } },
    ],
    props: { styles: { display: 'flex', radius: '2x' }, hide: false },
    out: {
      styles: { padding: '2x', display: 'flex', radius: '2x', hide: false },
    },
  },
  {
    name: 'a default of an extension for a mod or token prop of its base',
    options: [
      { modProps: ['size', 'hide'], tokenProps: ['gap', 'opacity'] },
      { modProps: ['tone'] },
      { size: 'large', tone: 'warm', hide: true, gap: '2px', opacity: 0.5 },
      { mods: { size: 'small', tone: 'cold' } },
    ],
    props: { tokens: { $gap: '1px' } },
    out: {
      attributes: {
        'data-size': 'small',
        'data-tone': 'cold',
        'data-hide': '',
        style: '--gap:1px;--opacity:0.5',
      },
    },
  },
  {
    name: 'a mod prop with the name of a base style',
    options: [{ modProps: ['hide'], hide: true }],
    props: { hide: false },
    out: {},
  },
  {
    name: 'the theme option',
    options: [{ theme: 'calm' }],
    props: { theme: undefined },
    out: { attributes: { 'data-theme': 'calm' } },
  },
  {
    name: 'the theme of an instance, under a theme in its mods',
    options: [{ theme: 'calm' }],
    props: { theme: 'danger', mods: { theme: 'success' } },
    out: { attributes: { 'data-theme': 'success' } },
  },
  {
    name: 'the theme of an instance, next to an undefined one in its mods',
    options: [{}, { theme: 'calm' }],
    props: { theme: 'danger', mods: { theme: undefined } },
    out: { attributes: { 'data-theme': 'danger' } },
  },
  {
    name: 'the theme of an instance, over a theme in the mods of an extension',
    options: [{}, { mods: { theme: 'calm' } }],
    props: { theme: 'danger' },
    out: { attributes: { 'data-theme': 'danger' } },
  },
  {
    name: 'is* props',
    options: [{ as: 'button' }],
    props: { isDisabled: true, isHidden: false },
    out: { tag: 'button', attributes: { disabled: '', 'data-disabled': '' } },
  },
  {
    name: 'an is* prop over its attribute',
    options: [{ as: 'button' }],
    props: { isDisabled: false, disabled: true },
    out: { tag: 'button' },
  },
  {
    name: 'the attribute of an is* prop',
    options: [{ as: 'button' }],
    props: { isDisabled: undefined, disabled: true },
    out: { tag: 'button', attributes: { disabled: '', 'data-disabled': '' } },
  },

  // Tokens
  {
    name: 'tokens under the inline style',
    options: [{ tokens: { $size: '2x', $gap: '1px', $off: false } }],
    props: { tokens: { $size: '3px' }, style: { top: '4px' } },
    out: { attributes: { style: '--size:3px;--gap:1px;top:4px' } },
  },
  {
    name: 'token props over tokens',
    options: [{ tokenProps: ['progress', 'accentColor'] }],
    props: {
      progress: '50%',
      accentColor: '#purple',
      tokens: { $progress: 0 },
    },
    out: {
      attributes: {
        style: '--progress:50%;--accent-color:var(--purple-color)',
      },
    },
  },
  {
    name: 'token props with tokens of their own',
    options: [{ tokenProps: { value: '$progress' }, tokens: { $progress: 1 } }],
    props: { value: 3 },
    out: { attributes: { style: '--progress:3' } },
  },

  // The other props
  {
    name: 'the class names, in their order',
    options: [{ className: 'lib', styles: { color: '#text' } }],
    props: { className: 'user' },
    out: { className: 'lib user', styles: { color: '#text' } },
  },
  {
    name: 'a class name without styles',
    options: [{}],
    props: { className: 'user' },
    out: { className: 'user' },
  },
  {
    name: 'the inline style over the one of the option',
    options: [{ style: { top: '1px', left: '1px' } }],
    props: { style: { left: '2px' } },
    out: { attributes: { style: 'top:1px;left:2px' } },
  },
  {
    name: 'other options as default props',
    options: [
      { as: 'button', type: 'button', title: 'a', element: 'Trigger', qa: 'a' },
    ],
    props: { type: undefined, title: 'b', qa: 'save', qaVal: 'x' },
    out: {
      tag: 'button',
      attributes: {
        type: 'button',
        title: 'b',
        'data-element': 'Trigger',
        'data-qa': 'save',
        'data-qaval': 'x',
      },
    },
  },
  {
    name: 'null, which clears an option',
    options: [{ title: 'a', mods: { active: true } }],
    props: { title: null, mods: { active: null } },
    out: {},
  },
  {
    name: 'the element of an instance',
    options: [{ element: 'Card' }, { element: 'Bar' }],
    props: { element: 'Own' },
    out: { attributes: { 'data-element': 'Own' } },
  },
  {
    name: 'empty names, which do not replace the options',
    options: [{ element: 'Card', qa: 'a', qaVal: 1 }],
    props: { element: '', qa: '', qaVal: '' },
    out: {
      attributes: { 'data-element': 'Card', 'data-qa': 'a', 'data-qaval': '1' },
    },
  },
  {
    name: 'zero as the qaVal of an instance',
    options: [{ qaVal: 1 }],
    props: { qaVal: 0 },
    out: { attributes: { 'data-qaval': '0' } },
  },
  {
    name: 'the tag of an instance',
    options: [{ as: 'button', styles: { color: '#text' } }],
    props: { as: 'a', href: '#a' },
    out: { tag: 'a', attributes: { href: '#a' }, styles: { color: '#text' } },
  },
  {
    name: 'a prop handler of the configuration',
    config: {
      propHandlers: {
        tone: ({ tone, ...props }) => ({
          ...props,
          mods: { tone: tone as string },
        }),
      },
    },
    options: [{ mods: { active: true } }],
    props: { tone: 'warm' },
    out: { attributes: { 'data-active': '', 'data-tone': 'warm' } },
  },
  {
    name: 'a prop handler, for a default prop',
    config: {
      propHandlers: {
        tone: ({ tone, ...props }) => ({
          ...props,
          mods: { tone: tone as string },
        }),
      },
    },
    options: [{ tone: 'warm' }],
    out: { attributes: { 'data-tone': 'warm' } },
  },

  // Sub-elements
  {
    name: 'a component with sub-elements',
    options: [{ elements: { Title: 'h2' } }, { elements: { Icon: 'i' } }],
    out: {},
  },
  {
    name: 'a sub-element',
    options: [{ elements: { Title: 'h2' } }],
    part: 'Title',
    props: {
      className: 'user',
      mods: { active: true },
      tokens: { $size: '1px' },
      style: { top: '1px' },
      theme: 'calm',
      isHidden: true,
      id: 'a',
    },
    out: {
      tag: 'h2',
      className: 'user',
      attributes: {
        'data-element': 'Title',
        'data-theme': 'calm',
        'data-active': '',
        id: 'a',
        style: '--size:1px;top:1px',
        hidden: '',
        'data-hidden': '',
      },
    },
  },
  {
    name: 'the qa of a sub-element',
    options: [{ elements: { Icon: { as: 'span', qa: 'icon', qaVal: 1 } } }],
    part: 'Icon',
    props: { qaVal: 2 },
    out: {
      tag: 'span',
      attributes: {
        'data-element': 'Icon',
        'data-qa': 'icon',
        'data-qaval': '2',
      },
    },
  },
  {
    name: 'an empty qa of a sub-element, which does not replace the option',
    options: [{ elements: { Icon: { qa: 'icon', qaVal: 'a' } } }],
    part: 'Icon',
    props: { qa: '', qaVal: '' },
    out: {
      attributes: {
        'data-element': 'Icon',
        'data-qa': 'icon',
        'data-qaval': 'a',
      },
    },
  },
  {
    name: 'the is* props of a sub-element, and their attributes',
    options: [{ elements: { Action: 'button' } }],
    part: 'Action',
    props: {
      isDisabled: undefined,
      disabled: true,
      isHidden: false,
      hidden: true,
    },
    out: {
      tag: 'button',
      attributes: {
        'data-element': 'Action',
        disabled: '',
        'data-disabled': '',
      },
    },
  },
  {
    name: 'a sub-element without a tag, and attributes over its mods',
    options: [{ elements: { Icon: { as: null, qaVal: 1 } } }],
    part: 'Icon',
    props: {
      qaVal: 0,
      theme: 'calm',
      mods: { theme: 'success', size: 'small' },
      'data-size': 'large',
    },
    out: {
      attributes: {
        'data-element': 'Icon',
        'data-qaval': '0',
        'data-theme': 'success',
        'data-size': 'large',
      },
    },
  },

  // Extensions
  {
    name: 'an extension of an extension',
    options: [
      {
        styles: { color: '#text', padding: '1x' },
        mods: { base: true, size: 'small' },
        tokens: { $a: '1px', $b: '1px' },
        className: 'one',
        style: { top: '1px' },
      },
      {
        styles: { padding: '2x', gap: '1x' },
        mods: { size: 'large' },
        tokens: { $b: '2px' },
        className: 'two',
        style: { left: '2px' },
        theme: 'calm',
        title: 'a',
      },
      { as: 'aside', element: 'Bar', styles: { gap: '2x' } },
    ],
    props: {
      styles: { margin: '1x' },
      mods: { own: true, size: undefined },
      className: 'three',
      style: { left: '3px' },
      title: undefined,
      theme: undefined,
    },
    out: {
      tag: 'aside',
      className: 'one two three',
      attributes: {
        'data-element': 'Bar',
        'data-base': '',
        'data-size': 'large',
        'data-own': '',
        'data-theme': 'calm',
        style: '--a:1px;--b:2px;top:1px;left:3px',
        title: 'a',
      },
      styles: { color: '#text', padding: '2x', gap: '2x', margin: '1x' },
    },
  },
  {
    name: 'an extension with style, mod and token props of its own',
    options: [
      { styles: { width: '1x' }, modProps: ['isActive'] },
      {
        styleProps: ['width'],
        modProps: ['isLoading', 'tone'],
        tokenProps: ['size'],
        mods: { isLoading: true },
      },
    ],
    props: {
      width: '2x',
      isActive: true,
      tone: 'warm',
      size: '4px',
      display: 'grid',
      styles: { width: '3x' },
      mods: { tone: 'cold' },
      tokens: { $size: '1px' },
    },
    out: {
      attributes: {
        'data-is-loading': '',
        'data-is-active': '',
        'data-tone': 'warm',
        style: '--size:4px',
      },
      styles: { width: '2x', display: 'grid' },
    },
  },
  {
    name: 'the variants of an extension and of its base',
    options: [
      { styles: { color: '#text' }, variants },
      { variants: { danger: { border: true } }, variant: 'danger' },
    ],
    out: { styles: { color: '#text', fill: '#b', border: true } },
  },
  {
    name: 'the variant of an extension over a mod prop with that name',
    options: [{ modProps: ['variant'] }, { variants, variant: 'danger' }],
    out: { styles: { fill: '#b' } },
  },
  {
    name: 'a variant that only the base of an extension has',
    options: [
      { variants },
      { variants: { default: { border: true } }, variant: 'danger' },
    ],
    out: { styles: { fill: '#b', border: true } },
  },
  // What an extension and its instance say about the styles below them has to
  // reach those of the base, in the order of `mergeStyles(base, …, instance)`.
  {
    name: 'null for a style that only the base of an extension has',
    options: [
      { styles: { color: '#text', border: true } },
      { styles: { padding: '1x' } },
    ],
    props: { styles: { color: null } },
    out: { styles: { border: true, padding: '1x' } },
  },
  {
    name: 'null in the variant of an extension without styles',
    options: [
      { styles: { color: '#text', border: true } },
      { variants: { plain: { border: null } } },
    ],
    props: { variant: 'plain' },
    out: { styles: { color: '#text' } },
  },
  {
    name: 'null for a style prop of an extension',
    options: [
      { styles: { color: '#text', border: true } },
      { styles: { padding: '1x' }, styleProps: ['border'] },
    ],
    props: { border: null },
    out: { styles: { color: '#text', padding: '1x' } },
  },
  {
    name: 'null, null in a sub-element and false for one, over an extension',
    options: [
      {
        styles: {
          Title: { color: '#text', padding: '1x' },
          Icon: { color: '#text', padding: '1x' },
          Label: { color: '#text', padding: '1x' },
        },
      },
      {
        styles: {
          Title: { padding: '2x' },
          Icon: { padding: '2x' },
          Label: { padding: '2x' },
        },
      },
    ],
    props: { styles: { Title: { color: null }, Icon: null, Label: false } },
    out: { styles: { Title: { padding: '2x' } } },
  },
  {
    name: 'a sub-element that an extension removes and its instance adds',
    options: [
      { styles: { Title: { color: '#text' } } },
      { styles: { Title: null } },
    ],
    props: { styles: { Title: { padding: '1x' } } },
    out: { styles: { Title: { padding: '1x' } } },
  },
  {
    name: 'a state over a style that an extension turns off',
    config: { recipes: { card: { border: '3bw' } } },
    options: [
      { styles: { recipe: 'card', border: true } },
      { styles: { border: false } },
    ],
    props: { styles: { border: { hovered: '2bw' } } },
    out: { styles: { border: { _: false, hovered: '2bw' } } },
  },
  {
    name: 'null next to a recipe, and over a style next to one',
    config: { recipes: { card: { border: '3bw', color: '#text' } } },
    options: [
      { styles: { recipe: 'card', border: null, color: '#own' } },
      { styles: { color: null } },
    ],
    out: { styles: { border: '3bw', color: '#text' } },
  },
  {
    name: 'null over two extensions, in styles, states, sub-elements and variants',
    config: { recipes: { card: { border: '3bw', color: '#text' } } },
    options: [
      {
        styles: {
          recipe: 'card',
          color: '#own',
          padding: '1x',
          order: { _: 1, hovered: 2 },
          Title: { color: '#own', order: { _: 1, hovered: 2 } },
          Icon: { color: '#own' },
        },
        variants: { danger: { fill: '#b', border: true } },
      },
      {
        styles: {
          order: { pressed: 3 },
          Title: { order: { pressed: 3 } },
          Icon: { padding: '1x' },
        },
      },
      {
        styles: {
          color: null,
          padding: null,
          order: { hovered: null },
          Title: { color: null, order: { hovered: null } },
          Icon: null,
        },
        variants: { danger: { fill: null } },
      },
      { styles: { order: { focused: 4 }, Title: { gap: '1x' } } },
    ],
    props: { variant: 'danger', styles: { border: null, gap: '1x' } },
    out: {
      styles: {
        border: '3bw',
        color: '#text',
        order: { _: 1, pressed: 3, focused: 4 },
        Title: { order: { _: 1, pressed: 3 }, gap: '1x' },
        gap: '1x',
      },
    },
  },
  {
    name: 'null through a prop handler that merges styles',
    config: {
      propHandlers: {
        tone: ({ tone, styles, ...props }) => ({
          ...props,
          styles: mergeStyles({ color: `#${tone}` }, styles as Styles),
        }),
      },
    },
    options: [
      { styles: { border: true, Title: { color: '#text' } } },
      { styles: { border: null } },
    ],
    props: { tone: 'warm', styles: { Title: null } },
    out: { styles: { color: '#warm' } },
  },
  {
    name: 'null in merged styles that go under and over a variant',
    options: [
      { styles: { border: true, order: { _: 1, hovered: 2, pressed: 3 } } },
      {
        styles: mergeStyles(
          { padding: '1x', order: { hovered: null } },
          { border: null, order: { hovered: 4 } },
        ),
        variants: { plain: { gap: '1x' } },
      },
    ],
    props: { variant: 'plain' },
    out: {
      styles: {
        order: { _: 1, pressed: 3, hovered: 4 },
        padding: '1x',
        gap: '1x',
      },
    },
  },
  {
    name: "'@inherit', which moves a state that an extension has too",
    options: [
      { styles: { order: { _: 1, disabled: 2 } } },
      { styles: { order: { disabled: 3 } } },
      { styles: { order: { pressed: 5 } } },
    ],
    props: { styles: { order: { hovered: 4, disabled: '@inherit' } } },
    out: { styles: { order: { _: 1, pressed: 5, hovered: 4, disabled: 3 } } },
  },
  {
    name: 'a sub-element of the base of an extension',
    options: [
      { elements: { Title: 'h2', Icon: 'b' } },
      { elements: { Icon: 'i' } },
    ],
    part: 'Title',
    out: { tag: 'h2', attributes: { 'data-element': 'Title' } },
  },
  {
    name: 'a sub-element that an extension replaces',
    options: [
      { elements: { Title: 'h2', Icon: 'b' } },
      { elements: { Icon: 'i' } },
    ],
    part: 'Icon',
    out: { tag: 'i', attributes: { 'data-element': 'Icon' } },
  },
];

/** The component of a case, or its sub-element, made with the `tasty` given. */
export function createCaseComponent<C>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tasty: any,
  { options: [base, ...extensions], part }: ComponentInput,
): C {
  let component = tasty(base);
  for (const extension of extensions) component = tasty(component, extension);
  return part ? component[part] : component;
}

/**
 * The element of `html`. Every framework writes a style with its own spaces. The
 * cases have no children, so anything next to the element is a mistake.
 */
function readElement(html: string) {
  const [, tag, rest = ''] = /^<([\w-]+)([^>]*)>(?:<\/\1>)?$/.exec(html) ?? [
    '',
    html,
  ];
  const attributes: Record<string, string> = {};
  for (const [, name, value = ''] of rest.matchAll(
    /([^\s=]+)(?:="([^"]*)")?/g,
  )) {
    // A browser takes the first of two.
    attributes[name] ??=
      name === 'style'
        ? value.replace(/\s*([:;])\s*/g, '$1').replace(/;$/, '')
        : value;
  }
  const { class: className, ...others } = attributes;
  return { tag, className, attributes: others };
}

/** Nothing may change the options, which all instances share, or the props. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/**
 * Checks one case. `render` returns the HTML of the element. On a server it
 * renders once, for the collector, which has to get the CSS. In a browser it
 * renders twice, with `before` and then with `props`, and the page has to get
 * the CSS.
 *
 * After each case, call `resetConfig()`, and in a browser `destroy()` too.
 */
export async function checkComponentCase(
  { config, out, ...input }: ComponentCase,
  render: (
    input: ComponentInput,
    collector: ServerStyleCollector,
  ) => string | Promise<string>,
): Promise<void> {
  if (config) configure(config);

  const collector = new ServerStyleCollector();
  const expected = new ServerStyleCollector();
  const isServer = typeof document === 'undefined';
  const readPage = () => (isServer ? '' : getCSSText());

  const element = readElement(await render(deepFreeze(input), collector));
  // Read it now: the next call writes what is missing.
  const pageCSS = readPage();
  const { className } = computeStylesWith(out.styles, undefined, {
    getCollector: () => (isServer ? expected : null),
  });

  expect(element).toEqual({
    tag: out.tag ?? 'div',
    // Without a class, no empty attribute.
    className:
      [out.className, className].filter(Boolean).join(' ') || undefined,
    attributes: out.attributes ?? {},
  });
  expect(collector.getCSS()).toBe(expected.getCSS());
  expect(pageCSS).toBe(readPage());
}
