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
  ])('reads %s as %s', (value, expected) => {
    expect(stripComments(value)).toBe(expected);
  });
});
