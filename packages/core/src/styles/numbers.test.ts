/** Where a number can be. `numbers-browser.test.ts` has the properties. */
import { renderStyles } from '../pipeline';
import { formatKeyframesCSS } from '../ssr/format-keyframes';
import type { Styles } from '../styles/types';

function declarations(styles: Styles): string[] {
  return renderStyles(styles).rules.map((rule) => rule.declarations);
}

describe('a number', () => {
  it('has its unit in every state, and zero needs none', () => {
    expect(declarations({ flexBasis: { _: 200, hovered: 0 } }).sort()).toEqual([
      'flex-basis: 0;',
      'flex-basis: 200px;',
    ]);
    expect(declarations({ border: { _: 1, hovered: 0 } }).sort()).toEqual([
      'border: 0 solid var(--border-color);',
      'border: 1px solid var(--border-color);',
    ]);
  });

  it('has its unit in a step of keyframes', () => {
    expect(
      formatKeyframesCSS('grow', { to: { flexBasis: 200, flexGrow: 2 } }),
    ).toBe('@keyframes grow { to { flex-basis: 200px; flex-grow: 2 } }');
  });

  it('has its unit under the CSS name of a property too', () => {
    expect(declarations({ 'padding-inline': 8, 'z-index': 8 })).toEqual([
      'padding-inline: 8px;',
      'z-index: 8;',
    ]);
  });

  // Such as `.1 + .2 - .3`, where a drag or a spring ends.
  it('keeps its place when JavaScript writes it with an exponent', () => {
    const left = 5e-17;

    expect(declarations({ inset: `${left}px auto auto 20px` })).toEqual([
      'inset: 5e-17px auto auto 20px;',
    ]);
    expect(declarations({ padding: `${left}x 2x` })).toEqual([
      'padding: 4e-16px 16px;',
    ]);
    expect(declarations({ $left: `${left}x` })).toEqual(['--left: 4e-16px;']);
  });

  it('stays as it is in a custom property', () => {
    expect(declarations({ $size: 8 })).toEqual(['--size: 8;']);
  });
});
