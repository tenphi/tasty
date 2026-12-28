/**
 * What the tests of one value say about each other: `size=big` and `size^=b`
 * can hold together, `size=big` and `size=small` can't.
 *
 * A test is that of a CSS attribute selector, or of a style query, which only
 * has `=`.
 */
export interface ValueTest {
  /** Without a value, the test is that there is one: `[data-size]`. */
  value?: string;
  /** `=` when left out. */
  operator?: '=' | '^=' | '$=' | '*=';
}

/** Whether one value passes: `size=big`. */
export function isExactTest(
  test: ValueTest,
): test is ValueTest & { value: string } {
  return test.value !== undefined && (test.operator ?? '=') === '=';
}

/** In CSS, `[size^=""]`, `[size$=""]` and `[size*=""]` match nothing. */
function isImpossible(test: ValueTest): boolean {
  return test.value === '' && !isExactTest(test);
}

function passes(value: string, test: ValueTest): boolean {
  if (test.value === undefined) return true;
  if (isImpossible(test)) return false;

  switch (test.operator) {
    case '^=':
      return value.startsWith(test.value);
    case '$=':
      return value.endsWith(test.value);
    case '*=':
      return value.includes(test.value);
    default:
      return value === test.value;
  }
}

/** Whether no value passes both tests. */
export function testsConflict(a: ValueTest, b: ValueTest): boolean {
  if (isImpossible(a) || isImpossible(b)) return true;
  if (isExactTest(a)) return !passes(a.value, b);
  if (isExactTest(b)) return !passes(b.value, a);

  // Two beginnings, or two ends: one must be a part of the other.
  return (
    (a.operator === '^=' || a.operator === '$=') &&
    a.operator === b.operator &&
    !passes(a.value!, b) &&
    !passes(b.value!, a)
  );
}

/** Whether every value that passes `a` passes `b` too. */
export function testImplies(a: ValueTest, b: ValueTest): boolean {
  if (b.value === undefined || isImpossible(a)) return true;
  if (a.value === undefined) return false;

  return (
    (isExactTest(a) || a.operator === b.operator || b.operator === '*=') &&
    passes(a.value, b)
  );
}
