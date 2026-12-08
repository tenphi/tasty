import { renderStyles } from '../pipeline';

import { styleHandlers } from './index';
import { userSelectStyle } from './userSelect';

describe('userSelectStyle', () => {
  it('emits the prefixed declaration before the standard one', () => {
    const result = userSelectStyle({ userSelect: 'none' });

    expect(result).toEqual({
      '-webkit-user-select': 'none',
      'user-select': 'none',
    });
    expect(Object.keys(result!)).toEqual([
      '-webkit-user-select',
      'user-select',
    ]);
  });

  it.each(['auto', 'text', 'all', 'contain', 'inherit'])(
    'passes %s through to both declarations',
    (value) => {
      expect(userSelectStyle({ userSelect: value })).toEqual({
        '-webkit-user-select': value,
        'user-select': value,
      });
    },
  );

  it('resolves custom properties in both declarations', () => {
    expect(userSelectStyle({ userSelect: '$selection' })).toEqual({
      '-webkit-user-select': 'var(--selection)',
      'user-select': 'var(--selection)',
    });
  });

  it.each([undefined, null, false, true, ''])(
    'writes nothing for %s',
    (value) => {
      expect(userSelectStyle({ userSelect: value })).toBeNull();
    },
  );

  it('is exposed through styleHandlers', () => {
    expect(styleHandlers.userSelect.__lookupStyles).toEqual(['userSelect']);
    expect(styleHandlers.userSelect({ userSelect: 'none' })).toEqual({
      '-webkit-user-select': 'none',
      'user-select': 'none',
    });
  });
});

describe('userSelect through the pipeline', () => {
  it('renders both declarations in one rule', () => {
    const rules = renderStyles({ userSelect: 'none' }, '.x');

    expect(rules).toHaveLength(1);
    expect(rules[0].declarations).toBe(
      '-webkit-user-select: none; user-select: none;',
    );
  });

  it('keeps the pair together under every state', () => {
    const rules = renderStyles(
      { userSelect: { '': 'text', disabled: 'none' } },
      '.x',
    );

    const byValue = Object.fromEntries(
      rules.map((rule) => [rule.declarations, rule.selector]),
    );

    expect(rules).toHaveLength(2);
    expect(byValue['-webkit-user-select: text; user-select: text;']).toContain(
      ':not([data-disabled])',
    );
    expect(
      byValue['-webkit-user-select: none; user-select: none;'],
    ).not.toContain(':not(');
  });
});
