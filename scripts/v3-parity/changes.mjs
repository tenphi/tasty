/**
 * What v4 renders in another way than 3.27.1 on purpose, as changes to the
 * code of one side. With them, both sides render the same.
 *
 * Each entry is `[from, to]`: every `from` in the built code of the side
 * becomes `to`, both plain text. The entries apply in order. A comment says why
 * v4 differs.
 */

/** Gives 3.27.1 what v4 does in another way. */
export const publishedChanges = [];

/** Takes from the current build what 3.27.1 can't have. */
export const currentChanges = [];
