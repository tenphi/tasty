import { formatFunctionRule } from '../functions';
import { renderStyles } from '../pipeline';
import type { Styles } from '../styles/types';

import { processTokens } from './process-tokens';
import { resetStyleWarnings } from './warnings';

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  resetStyleWarnings();
  vi.stubEnv('NODE_ENV', 'development');
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {
    /* noop */
  });
});

afterEach(() => {
  warn.mockRestore();
  vi.unstubAllEnvs();
});

/** Every place that makes the name of a property from a key. */
const PLACES: [string, (key: string) => void][] = [
  ['styles', (key) => renderStyles({ [key]: '1px' } as Styles, '.t')],
  [
    'a sub-element',
    (key) => renderStyles({ Label: { [key]: '1px' } } as Styles, '.t'),
  ],
  ['the prop `tokens`', (key) => processTokens({ [key]: '1px' })],
  [
    'a variable of a function',
    (key) => formatFunctionRule('$$f', { [key]: '1px', result: '1px' }),
  ],
];

describe.each(PLACES)('a key in %s', (_, use) => {
  it.each([
    ['$$size', 'Write "$size". Two signs stand for the name of a property'],
    ['$a.b', 'A name has letters, digits, "-" and "_".'],
  ])('has a warning when CSS has no name for it: %s', (key, advice) => {
    use(key);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(
        `The key "${key}" sets nothing: CSS can't read its name. ${advice}`,
      ),
    );
  });

  it.each(['$size', '$a_b-c', '$2xl', '$ñ', String.raw`$x\.5`])(
    'has none: %s',
    (key) => {
      use(key);
      expect(warn).not.toHaveBeenCalled();
    },
  );
});

it('reads the key of a color in the same way', () => {
  processTokens({ '##theme': 'red', '#dark/50': 'red', '#dark': 'red' });

  expect(warn.mock.calls.flat()).toEqual([
    expect.stringContaining('Write "#theme"'),
    expect.stringContaining('The key "#dark/50" sets nothing'),
  ]);
});
