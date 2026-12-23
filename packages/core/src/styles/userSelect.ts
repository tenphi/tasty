import { parseStyle } from '../utils/styles';
import type { StyleValue } from '../utils/styles';

import { createHandler } from './create-handler';

interface UserSelectStyleProps {
  userSelect?: StyleValue;
}

/**
 * Emit `user-select` together with `-webkit-user-select`.
 *
 * Safari before 27.3 reads only the prefixed property, so `user-select` alone
 * does nothing there. Both declarations are emitted for every engine, because
 * the output never depends on the browser that runs it. Engines that read both
 * treat the prefixed one as an alias, so the pair stays consistent.
 *
 * The prefixed declaration comes first, so the standard one wins wherever the
 * two would disagree.
 */
function handleUserSelect({ userSelect }: UserSelectStyleProps) {
  if (userSelect == null || userSelect === false) return null;

  const value = parseStyle(userSelect).output;

  if (!value) return null;

  return {
    '-webkit-user-select': value,
    'user-select': value,
  };
}

export const userSelectStyle = createHandler(['userSelect'], handleUserSelect);
