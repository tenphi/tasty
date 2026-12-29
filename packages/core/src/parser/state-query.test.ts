import { describe, expect, it } from 'vitest';

import { describeQueryProblem, readStateQuery } from './state-query';

const query = (state: string) => readStateQuery(state)?.query;

describe('readStateQuery', () => {
  it.each([
    ['@media(hover)', { type: 'feature', name: 'hover' }],
    ['@media( print )', { type: 'feature', name: 'print' }],
    [
      '@media(prefers-contrast: more)',
      { type: 'feature', name: 'prefers-contrast', value: 'more' },
    ],
    [
      '@media(min-w: 40x)',
      { type: 'feature', name: 'min-width', value: '40x' },
    ],
    [
      '@media(-webkit-min-device-pixel-ratio: 1.5)',
      {
        type: 'feature',
        name: '-webkit-min-device-pixel-ratio',
        value: '1.5',
      },
    ],
    ['@(orientation)', { type: 'feature', name: 'orientation' }],
  ])('reads the feature of %s', (state, expected) => {
    expect(query(state)).toEqual(expected);
  });

  it.each([
    ['@media(w<600px)', undefined, ['<', '600px']],
    ['@media(600px >= width)', ['>=', '600px'], undefined],
    ['@media(400px <= w < 600px)', ['<=', '400px'], ['<', '600px']],
    ['@media(600px > w >= 400px)', ['>', '600px'], ['>=', '400px']],
    ['@media(w = 0)', undefined, ['=', '0']],
    ['@media(w < calc(10px + 2px))', undefined, ['<', 'calc(10px + 2px)']],
    ['@(card, w < .5x)', undefined, ['<', '.5x']],
  ])('reads the range of %s', (state, before, after) => {
    const bound = (pair?: string[]) =>
      pair && { operator: pair[0], value: pair[1] };

    expect(query(state)).toEqual({
      type: 'range',
      name: 'width',
      before: bound(before),
      after: bound(after),
    });
  });

  it.each([
    '@media(aspect-ratio > 16/9)',
    '@media(1 / 1 < aspect-ratio < 2 / 1)',
    '@media(resolution >= 2x)',
    '@media(8 <= color <= 10)',
    // Only lint knows the names of features.
    '@media(1px < widht < 2px)',
  ])('reads %s as a range', (state) => {
    expect(query(state)?.type).toBe('range');
  });

  it.each([
    ['@($compact)', { name: 'compact' }],
    ['@($variant = danger)', { name: 'variant', value: 'danger' }],
    ['@($label="a, b")', { name: 'label', value: '"a, b"' }],
    ['@($size=$other)', { name: 'size', value: '$other' }],
    ['@($size=min(1x, 2x))', { name: 'size', value: 'min(1x, 2x)' }],
  ])('reads the style query %s', (state, expected) => {
    expect(readStateQuery(state)).toEqual({
      container: undefined,
      query: { type: 'style', ...expected },
    });
  });

  it('reads the name of a container', () => {
    expect(readStateQuery('@(card, w < 1px)')?.container).toBe('card');
    expect(readStateQuery('@(card, $a=1)')?.container).toBe('card');
    expect(readStateQuery('@(scroll-state(snapped, inline))')).toEqual({
      container: undefined,
      query: { type: 'function', text: 'scroll-state(snapped, inline)' },
    });
  });

  it('reads the queries of @supports()', () => {
    expect(query('@supports(at-rule(@scope))')?.type).toBe('function');
    for (const state of ['@supports($, :has(*))', '@supports( $ ,:has(*))']) {
      expect(query(state)).toEqual({ type: 'selector', selector: ':has(*)' });
    }
    // A declaration is plain CSS: `h` is no height, and `2x` no length.
    expect(query('@supports(font:1em "a & b", serif)')).toEqual({
      type: 'declaration',
      text: 'font: 1em "a & b", serif',
    });
  });

  it('reads groups', () => {
    const width = {
      type: 'range',
      name: 'width',
      after: { operator: '<', value: '1px' },
    };

    expect(query('@media((w < 1px))')).toEqual(width);
    expect(query('@media(not (w < 1px))')).toEqual({
      type: 'group',
      join: 'not',
      parts: [width],
    });
    expect(
      query('@($a=1 and 2)') && query('@(($a=1) or style(--b) or (w < 1px))'),
    ).toEqual({
      type: 'group',
      join: 'or',
      parts: [
        { type: 'style', name: 'a', value: '1' },
        { type: 'function', text: 'style(--b)' },
        width,
      ],
    });
    expect(
      query('@supports((a: b) and (not ((c: d) or (e: f))))'),
    ).toMatchObject({
      join: 'and',
      parts: [{ text: 'a: b' }, { join: 'not', parts: [{ join: 'or' }] }],
    });
  });
});

describe('describeQueryProblem', () => {
  it.each([
    ['@media()', '"@media()" is empty'],
    ['@( )', '"@( )" is empty'],
    ['@media(w <)', 'a value is missing after "w <"'],
    ['@media(w < 600)', 'a length needs a unit: w < 600px'],
    ['@media(400 < w < 600px)', 'a length needs a unit: 400px < w < 600px'],
    ['@media(min-width: 600)', 'a length needs a unit: min-width: 600px'],
    [
      '@media(is < 40x)',
      '"is" is the size of a container: @(is < 40x). For the screen, write "w"',
    ],
    [
      '@media((bs < 40x) and (hover))',
      '"bs" is the size of a container: @(bs < 40x). For the screen, write "h"',
    ],
    [
      '@media(min-inline-size: 40x)',
      '"inline-size" is the size of a container: @(inline-size < 40x). For the screen, write "w"',
    ],
    ['@media(w < $is)', 'a query can\'t read "$is". Write its value'],
    ['@media(w is 40x)', 'cannot read "w is 40x"'],
    ['@media(w == 600px)', 'write "=" instead of "=="'],
    ['@media(w < $bp)', 'a query can\'t read "$bp". Write its value'],
    [
      '@media(w < calc($bp + 1px))',
      'a query can\'t read "$bp". Write its value',
    ],
    ['@media($bp)', 'a query can\'t read "$bp". Write its value'],
    ['@media(!print)', 'write !@media(…) to negate it'],
    ['@media(not print)', 'write !@media(…) to negate it'],
    [
      '@media(w < 600px & hover)',
      'to combine queries, write @media(…) & @media(…)',
    ],
    [
      '@media(screen and (w < 600px))',
      'to combine queries, write @media(…) & @media(…)',
    ],
    [
      '@media(w < 600px, print)',
      'to combine queries, write @media(…) | @media(…)',
    ],
    [
      '@media((a) and (b) or (c))',
      'to combine queries, write @media(…) & @media(…)',
    ],
    ['@media(hover=none)', 'write "hover: none"'],
    ['@media((print) and (hover))', undefined],
    ['@media(w < h)', 'cannot read "w < h"'],
    ['@media(400px < w > 600px)', 'cannot read "400px < w > 600px"'],
    ['@media(1px < w < 2px < 3px)', 'cannot read "1px < w < 2px < 3px"'],
    ['@(card)', 'a container name needs a condition: @(card, w < 400px)'],
    ['@(card,)', 'a container name needs a condition: @(card, w < 400px)'],
    ['@(card, side)', 'cannot read "side"'],
    [
      '@(w < 400px, h > 200px)',
      '"w < 400px" is not a container name. To combine queries, write @(…) & @(…)',
    ],
    [
      '@($a, $b)',
      '"$a" is not a container name. To combine queries, write @(…) & @(…)',
    ],
    [
      '@(card, w < 400px, h < 200px)',
      'to combine queries, write @(card, …) & @(card, …)',
    ],
    ['@(card, !$size)', 'write !@(card, …) to negate it'],
    ['@($size >= 2x)', 'a style query has only "=", as in @($size=2x)'],
    ['@($size=)', 'a value is missing after "$size="'],
    ['@($size==2x)', 'write "=" instead of "=="'],
    ['@supports(display)', '"display" needs a value'],
    ['@supports(display=grid)', 'write "display: grid"'],
    ['@supports(:has(*))', 'write @supports($, :has(*))'],
    ['@supports($,)', undefined],
  ])('describes %s', (state, problem) => {
    expect(readStateQuery(state)).toBeUndefined();
    if (problem) expect(describeQueryProblem(state)).toBe(problem);
  });
});
