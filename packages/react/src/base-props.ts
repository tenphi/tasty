/** The props that every `tasty()` component takes. */
import type { AllHTMLAttributes, ComponentType } from 'react';

import type {
  CSSProperties,
  Mods,
  Styles,
  TagName,
  TastyThemeNames,
  Tokens,
} from '@tastyle/core';

type ThemeNameKey = Extract<keyof TastyThemeNames, string>;
type ThemeName = [ThemeNameKey] extends [never] ? string : ThemeNameKey;

type Caps =
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'F'
  | 'G'
  | 'H'
  | 'I'
  | 'J'
  | 'K'
  | 'L'
  | 'M'
  | 'N'
  | 'O'
  | 'P'
  | 'Q'
  | 'R'
  | 'S'
  | 'T'
  | 'U'
  | 'V'
  | 'W'
  | 'X'
  | 'Y'
  | 'Z';

export interface BasePropsWithoutChildren<
  K extends TagName = TagName,
> extends Pick<AllHTMLAttributes<HTMLElement>, 'className' | 'role' | 'id'> {
  /** The HTML tag or React component to render as */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  as?: K | ComponentType<any>;
  /** QA ID for e2e testing. An alias for `data-qa` attribute. */
  qa?: string;
  /** QA value for e2e testing. An alias for `data-qaval` attribute. */
  qaVal?: string | number;
  /** Inner element name */
  element?: `${Caps}${string}`;
  /** The style map */
  styles?: Styles;
  /** The list of element modifiers **/
  mods?: Mods;
  /** Whether the element is hidden. Sets `hidden` and `data-hidden`; a component `as` also gets `isHidden` itself */
  isHidden?: boolean;
  /** Whether the element is disabled. Sets `disabled` and `data-disabled`; a component `as` also gets `isDisabled` itself */
  isDisabled?: boolean;
  /** Whether the element is checked. Sets `checked` and `data-checked`; a component `as` also gets `isChecked` itself */
  isChecked?: boolean;
  /** The CSS style map */
  style?:
    | CSSProperties
    | (CSSProperties & Record<string, string | number | null | undefined>);
  /** User-defined theme for the element. Mapped to `data-theme` attribute. Augment `TastyThemeNames` to register project-specific themes for autocomplete. */
  theme?: ThemeName | (string & {});
  /** CSS custom property tokens rendered as inline styles */
  tokens?: Tokens;
}

export interface BaseProps<K extends TagName = TagName>
  extends
    BasePropsWithoutChildren<K>,
    Pick<AllHTMLAttributes<HTMLElementTagNameMap[K]>, 'children'> {}

export interface AllBaseProps<K extends TagName = TagName>
  extends
    BaseProps<K>,
    Omit<
      AllHTMLAttributes<HTMLElementTagNameMap[K]>,
      | 'style'
      | 'disabled'
      | 'hidden'
      | 'css'
      | 'content'
      | 'translate'
      | 'as'
      | 'form'
      | 'bgcolor'
      | 'background'
      | 'align'
      | 'border'
      | 'color'
      | 'height'
      | 'size'
      | 'width'
      | 'prefix'
    > {}
