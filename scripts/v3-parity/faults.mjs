/** Faults for the self-test, put into a build as it loads. */

/** Replaces a piece of the built code. */
export function withChange(side, from, to) {
  return { ...side, name: 'faulty', changes: [...side.changes, [from, to]] };
}

/** The components use one copy of core, and the server entry another one. */
export function withTwoCores(side) {
  const { core, ssr } = side.entries;
  return {
    ...side,
    name: 'faulty',
    entries: { ...side.entries, core: `${core}?copy`, ssr: `${ssr}?copy` },
  };
}
