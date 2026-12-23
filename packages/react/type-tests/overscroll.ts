// Overscroll styles accept `chain`, without widening their other values.
import { tasty } from '../src/index';
import type { Styles } from '../src/index';

const direct = {
  overscrollBehavior: 'chain contain',
  overscrollBehaviorBlock: 'chain',
  overscrollBehaviorInline: 'chain',
  overscrollBehaviorX: 'chain',
  overscrollBehaviorY: 'chain',
} satisfies Styles;

const states = {
  overscrollBehaviorBlock: { '': 'auto', active: 'chain' },
  overscrollBehaviorInline: { '': 'contain', active: 'chain' },
  overscrollBehaviorX: { '': 'none', active: 'chain' },
  overscrollBehaviorY: {
    _: 'auto',
    '@supports(overscroll-behavior-y: chain)': 'chain',
  },
} satisfies Styles;

tasty({ styles: direct });
tasty({ styles: states });

// @ts-expect-error Longhands accept one keyword, not shorthand pairs.
const invalidBlock: Styles['overscrollBehaviorBlock'] = 'chain contain';
// @ts-expect-error Longhands retain their existing keyword restrictions.
const invalidInline: Styles['overscrollBehaviorInline'] = 'invalid';
// @ts-expect-error State maps retain their existing keyword restrictions.
const invalidX: Styles['overscrollBehaviorX'] = { active: 'invalid' };
// @ts-expect-error Longhands accept one keyword, not shorthand pairs.
const invalidY: Styles['overscrollBehaviorY'] = 'chain contain';
