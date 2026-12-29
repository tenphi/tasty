import { stripComments } from './string';

describe('stripComments', () => {
  it.each([
    ['1x 2x', '1x 2x'],
    ['1x /* a */ 2x', '1x  2x'],
    ['1x/* a *//* b */2x', '1x2x'],
    ['/* a * / ** b **/1x', '1x'],
    ['/**/1x/***/', '1x'],
    ['/* a /* b */ 1x */', ' 1x */'],
    ['1x /* open', '1x /* open'],
    ['/* a */1x /*/', '1x /*/'],
    ['"/* a */" /* b */ \'/* c */\'', '"/* a */"  \'/* c */\''],
    ['"/* a \\" */" /* b */1x', '"/* a \\" */" 1x'],
    ["/* it's */1x /* b */", '1x '],
    ['URL(/a/*b*/c.png)/* d */ 1x', 'URL(/a/*b*/c.png) 1x'],
    ['url("/*a*/"/* b */)', 'url("/*a*/")'],
    ['"/* open', '"/* open'],
    [String.raw`a\"b /* c */ d`, String.raw`a\"b  d`],
    ['curl(/* ) */ 2x)', 'curl( 2x)'],
  ])('reads %s as %s', (value, expected) => {
    expect(stripComments(value)).toBe(expected);
  });
});
