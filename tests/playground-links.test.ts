/**
 * The change of old playground links, with the `tastyle migrate` of this
 * repository, which the website gets with the next release. It runs in browsers,
 * so also without what the oldest one of the website lacks.
 */
import { vi } from 'vitest';

// CI runs these tests without the packages of the website.
vi.mock('lz-string', () => ({
  compressToEncodedURIComponent: encodeURIComponent,
  decompressFromEncodedURIComponent: decodeURIComponent,
}));

const lib = '../apps/website/app/playground/lib';
const { decodeHash, encodeHash, upgradeHash } = await import(
  `${lib}/hash-state.ts`
);

const TASTY = "import { tasty } from '@tenphi/tasty';\n";

/** Opens a link with this code, and returns the code of the address after it. */
async function open(code: string): Promise<string> {
  const { config, slug } = decodeHash('');
  const location = {
    href: `https://tasty.style/playground#${encodeHash({ slug, code, config })}`,
    get hash() {
      return new URL(this.href).hash;
    },
  };
  vi.stubGlobal('window', {
    location,
    history: {
      replaceState: (_state: unknown, _title: string, url: string) => {
        location.href = url;
      },
    },
  });
  await upgradeHash();
  return decodeHash(location.hash).code;
}

describe('an old playground link', () => {
  const { groupBy } = Map;

  beforeAll(() => {
    // Safari has it since 17.4.
    Reflect.deleteProperty(Map, 'groupBy');
  });
  afterAll(() => {
    Map.groupBy = groupBy;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('opens with code for Tasty 4, and says what is left to do', async () => {
    const code = `tasty({ styles: { paddingTop: '1x', fill: { '': '#purple' }, border: size } });`;

    expect(await open(TASTY + code)).toMatchInlineSnapshot(`
      "// This link is from before Tasty 4, and its code was changed as \`tastyle
      // migrate\` does. It leaves these places to you. The guide is
      // https://tasty.style/docs/upgrade.
      //
      // This value of border is set in another place. If it has a group for all
      // sides and one for some, as in '2bw dashed, 1bw top', the second group takes
      // what it leaves out from the first one now.
      // - size } });
      import { tasty } from '@tastyle/react';
      tasty({ styles: { padding: 0, paddingTop: '1x', fill: { _: '#purple' }, border: size } });"
    `);
  });

  it('says that code with an error is not changed', async () => {
    const code = `tasty({ styles: { fill: { '': '#purple' } } });\nconst x = {`;

    expect(await open(TASTY + code)).toMatchInlineSnapshot(`
      "// This link is from before Tasty 4, and its code has an error (Unexpected
      // token), so only the names of the packages were changed. The guide is
      // https://tasty.style/docs/upgrade.
      import { tasty } from '@tastyle/react';
      tasty({ styles: { fill: { '': '#purple' } } });
      const x = {"
    `);
  });

  it('opens as it is when the change fails', async () => {
    const report = vi.spyOn(console, 'error').mockReturnValue();
    vi.doMock(`${lib}/migrate-tasty-3.mjs`, () => ({
      migrateTasty3: () => {
        throw new Error('no');
      },
    }));
    expect(await open(TASTY)).toBe(TASTY);
    expect(report).toHaveBeenCalledOnce();
  });
});
