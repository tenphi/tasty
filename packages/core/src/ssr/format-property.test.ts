/** The browser says which `@property` rules it takes. */
import { configure, resetConfig } from '../config';
import type { PropertyDefinition } from '../injector/types';
import { disableDevWarnings, enableDevWarnings } from '../test/dev-env';
import { resetStyleWarnings } from '../utils/warnings';

import { formatPropertyRule } from './format-property';

/** The initial value of the property on the page, or `null` with no rule. */
function register(definition: PropertyDefinition): string | null {
  const tag = document.createElement('style');
  tag.textContent = formatPropertyRule('--probe', definition);
  document.head.append(tag);
  const isTaken = tag.sheet!.cssRules.length === 1;
  const value = getComputedStyle(document.documentElement).getPropertyValue(
    '--probe',
  );
  tag.remove();
  return isTaken ? value : null;
}

const color = (initialValue: string) => ({ syntax: '<color>', initialValue });
const length = (initialValue?: string) => ({
  syntax: '<length>',
  initialValue,
});

describe('formatPropertyRule()', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    enableDevWarnings();
    resetStyleWarnings();
    warn = vi.spyOn(console, 'warn').mockReturnValue(undefined);
  });
  afterEach(() => {
    disableDevWarnings();
    resetConfig();
    vi.restoreAllMocks();
  });

  it.each<[PropertyDefinition, string]>([
    [color('#fff'), 'rgb(255, 255, 255)'],
    [color('#3366FF80'), 'rgba(51, 102, 255, 0.5)'],
    [color('light-dark(#fff, #000)'), 'rgb(255, 255, 255)'],
    [color('okhsl(0 0% 100%)'), 'rgb(255, 255, 255)'],
    [length('2x'), '16px'],
    [length('10vw'), `${window.innerWidth / 10}px`],
    [{ syntax: '<number>', initialValue: 0 }, '0'],
    [{ syntax: '*', initialValue: '1em' }, '1em'],
    [{ syntax: '*' }, ''],
  ])('writes a rule that the browser takes for %j', (definition, value) => {
    expect(register(definition)).toBe(value);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each<[PropertyDefinition, string]>([
    [{ initialValue: '1px' }, 'it has no `syntax`'],
    [length(), 'it has no `initialValue`'],
    [length('$gap'), 'its `initialValue` can be no token'],
    [color('#surface'), 'its `initialValue` can be no token'],
    [{ syntax: '*', initialValue: '$gap' }, 'can be no token'],
    [length('1em'), 'no relative length'],
    [length('(1px + 2rem)'), 'no relative length'],
  ])('warns about a rule that the browser ignores: %j', (definition, text) => {
    expect(register(definition)).toBeNull();
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(
        /^\[Tasty\] Browsers ignore "@property --probe \{ .* \}": /,
      ),
    );
    expect(warn.mock.calls[0][0]).toContain(text);
  });

  it('keeps a CSS unit that the app changed', () => {
    configure({
      units: {
        px: (n) => `${n / 16}rem`,
        ms: (n) => `calc(${n}ms * var(--speed, 1))`,
      },
    });

    expect(register(length('8px'))).toBe('8px');
    expect(register({ syntax: '<time>', initialValue: '80ms' })).toBe('0.08s');
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns about a unit that is a relative length', () => {
    configure({ units: { x: '.5rem' } });

    expect(register(length('2x'))).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
  });
});
