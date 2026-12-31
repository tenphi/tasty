import type { StateReader } from './state-key';
import {
  readStateExpression,
  stateArgument,
  stateType,
  tokenizeStateKey,
} from './state-key';

function tokens(key: string): string[] {
  return tokenizeStateKey(key, vi.fn()).map((token) => token.value);
}

/** Read a key into text that shows how its operators bind. */
function read(key: string): { result: string; notes: string[] } {
  const notes: string[] = [];
  const reader: StateReader<string> = {
    state: ({ value }) => value,
    and: (left, right) => `(${left} & ${right})`,
    or: (left, right) => `(${left} | ${right})`,
    xor: (left, right, operands) => {
      notes.push(`xor ${operands}`);
      return `(${left} ^ ${right})`;
    },
    not: (operand) => `!${operand}`,
    missing: (next, previous) => {
      notes.push(`missing ${previous?.value ?? '-'} ${next?.value ?? '-'}`);
      return '?';
    },
    unclosed: (open) => notes.push(`unclosed ${open.start}`),
    unexpected: (rest) =>
      notes.push(`unexpected ${rest.map((token) => token.value).join(' ')}`),
  };
  const result = readStateExpression(tokenizeStateKey(key, vi.fn()), reader);
  return { result, notes };
}

describe('tokenizeStateKey', () => {
  it('reads operators and states with their positions', () => {
    expect(tokenizeStateKey('a & !@media(w < 1px),b', vi.fn())).toEqual([
      { value: 'a', start: 0 },
      { value: '&', start: 2 },
      { value: '!', start: 4 },
      { value: '@media(w < 1px)', start: 5 },
      { value: '|', start: 20 },
      { value: 'b', start: 21 },
    ]);
  });

  it.each([
    '@media(w < calc(10px + 2px))',
    '@(card, w < calc(10px + (2px * 2)))',
    '@supports(selector(:has(:is(a, b))))',
    ':nth-child(2n+1 of :is(.a, .b))',
    ':has(:is(:not(:where(:hover))))',
    '@own(a & (b | (c & (d | e))))',
    '[title="a (b], c"]',
    ':is([title=")"], .a)',
    'title="a, b"',
    "title='a, b'",
    'open=""',
    String.raw`.sm\:flex`,
  ])('keeps %s whole', (state) => {
    expect(tokens(state)).toEqual([state]);
  });

  it('reports each character it cannot read', () => {
    const unread: [string, number][] = [];
    tokenizeStateKey('1a & $', (char, index) => unread.push([char, index]));

    expect(unread).toEqual([
      ['1', 0],
      ['$', 5],
    ]);
  });

  it('reads an unclosed state as a name and a group', () => {
    expect(tokens(':is(a')).toEqual([':is', '(', 'a']);
  });
});

describe('readStateExpression', () => {
  it.each([
    ['a | b ^ c & !d', '(a | (b ^ (c & !d)))'],
    ['a & b | c ^ !d', '((a & b) | (c ^ !d))'],
    ['a ^ b & c ^ d', '((a ^ (b & c)) ^ d)'],
    ['(a | b) & c', '((a | b) & c)'],
    ['!(a & b), c', '(!(a & b) | c)'],
  ])('binds the operators of %j', (key, result) => {
    expect(read(key)).toMatchObject({ result, notes: expect.any(Array) });
  });

  it('counts the operands of an XOR chain', () => {
    expect(read('a ^ b ^ c | d ^ e').notes).toEqual([
      'xor 2',
      'xor 3',
      'xor 2',
    ]);
  });

  it.each([
    ['', 'missing - -'],
    ['a &', 'missing & -'],
    ['a & | b', 'missing & |'],
    ['()', 'missing ( )'],
    ['a & (b', 'unclosed 4'],
    ['a b & c', 'unexpected b & c'],
  ])('says what is wrong with %j', (key, note) => {
    expect(read(key).notes).toEqual([note]);
  });
});

describe('stateType', () => {
  it.each([
    ['@starting', '@starting'],
    ['@media:print', '@media:'],
    ['@media(w < 1px)', '@media('],
    ['@supports(display: grid)', '@supports('],
    ['@root(dark)', '@root('],
    ['@parent(dark)', '@parent('],
    ['@own(dark)', '@own('],
    ['@(w < 1px)', '@('],
    ['@mobile', '@alias'],
    ['@Media(w < 1px)', '@Media('],
    [':is(.a)', ':'],
    ['.active', '.'],
    ['[open]', '['],
    ['size=large', 'key='],
    ['hovered', 'key'],
  ])('%s is %s', (state, type) => {
    expect(stateType(state)).toBe(type);
  });

  it('reads what is between the parentheses', () => {
    expect(stateArgument('@own(a & (b))')).toBe('a & (b)');
    expect(stateArgument('@()')).toBe('');
  });
});
