import fs, {
  mkdtempSync,
  mkdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from './config.js';
import type { TastyValidationConfig } from './types.js';
import { version } from './version.js';

const roots: string[] = [];
function project() {
  const root = mkdtempSync(join(tmpdir(), 'tasty-style-functions-'));
  roots.push(root);
  writeFileSync(join(root, 'package.json'), '{}');
  return root;
}
function writeConfig(path: string, config: TastyValidationConfig | unknown) {
  writeFileSync(path, JSON.stringify(config));
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

function warnings() {
  return vi.spyOn(console, 'warn').mockImplementation(() => undefined);
}

describe('styleFunctions configuration', () => {
  it('defaults to an empty map', () => {
    expect(loadConfig(join(project(), 'component.ts')).styleFunctions).toEqual(
      {},
    );
  });

  it('merges extends and directory configs by name, replacing entire signatures', () => {
    const root = project();
    mkdirSync(join(root, 'src'));
    writeConfig(join(root, 'base.json'), {
      styleFunctions: {
        defineComponent: { argument: 0, kind: 'options', partial: true },
        mergeStyles: { argument: 'all', kind: 'styles', partial: true },
      },
    });
    writeConfig(join(root, 'tasty.config.json'), {
      extends: './base.json',
      importSources: ['@my-org/styling'],
      styleFunctions: {
        defineComponent: { argument: 1, kind: 'options' },
      },
    });
    writeConfig(join(root, 'src/tasty.config.json'), {
      styleFunctions: {
        resolveComponentStyles: { argument: 1, kind: 'styles' },
      },
    });

    const resolved = loadConfig(join(root, 'src/component.ts'));
    expect(resolved.importSources).toContain('@my-org/styling');
    expect(resolved.styleFunctions).toEqual({
      defineComponent: { argument: 1, kind: 'options' },
      mergeStyles: { argument: 'all', kind: 'styles', partial: true },
      resolveComponentStyles: { argument: 1, kind: 'styles' },
    });
  });
});

describe('protectedComponents configuration', () => {
  const ui = { source: '@my-org/ui', exclude: ['Text'] };
  const icons = { source: '@my-org/icons', allowedStyleProps: ['position'] };

  it('defaults to an empty list', () => {
    expect(
      loadConfig(join(project(), 'component.ts')).protectedComponents,
    ).toEqual([]);
  });

  it('appends entries along the extends chain, and false drops inherited ones', () => {
    const root = project();
    mkdirSync(join(root, 'src'));
    writeConfig(join(root, 'base.json'), { protectedComponents: [ui] });
    writeConfig(join(root, 'tasty.config.json'), {
      extends: './base.json',
      protectedComponents: [icons],
    });
    expect(loadConfig(join(root, 'component.ts')).protectedComponents).toEqual([
      ui,
      icons,
    ]);

    writeConfig(join(root, 'src/tasty.config.json'), {
      protectedComponents: false,
    });
    expect(
      loadConfig(join(root, 'src/component.ts')).protectedComponents,
    ).toEqual([]);
  });
});

describe('baseStyleProps configuration', () => {
  it('defaults to an empty list and merges along the extends chain', () => {
    const root = project();
    expect(loadConfig(join(root, 'component.ts')).baseStyleProps).toEqual([]);
    writeConfig(join(root, 'base.json'), { baseStyleProps: ['radius'] });
    writeConfig(join(root, 'tasty.config.json'), {
      extends: './base.json',
      baseStyleProps: ['shadow', 'radius'],
    });
    expect(loadConfig(join(root, 'other.ts')).baseStyleProps).toEqual([
      'radius',
      'shadow',
    ]);
  });
});

describe('requires', () => {
  it('loads a config whose range the installed plugin satisfies', () => {
    const root = project();
    writeConfig(join(root, 'tasty.config.json'), {
      requires: `>=${version}`,
      tokens: ['#brand'],
    });
    expect(loadConfig(join(root, 'component.ts')).tokens).toEqual(['#brand']);
  });

  it('fails naming the config, the range and the installed version', () => {
    const root = project();
    const path = join(root, 'tasty.config.json');
    writeConfig(path, { requires: '>=99.0.0' });
    expect(() => loadConfig(join(root, 'component.ts'))).toThrow(
      `tasty: ${path} requires @tastyle/eslint-plugin >=99.0.0, but ${version} is installed. Install a version in that range, or change the range.`,
    );
  });

  it('names a config that is not JSON, once for each file', () => {
    const root = project();
    const path = join(root, 'tasty.config.json');
    writeFileSync(path, '{ bad');
    for (const file of ['a.ts', 'b.ts']) {
      let error: unknown;
      try {
        loadConfig(join(root, file));
      } catch (thrown) {
        error = thrown;
      }
      const { message } = error as Error;
      expect(message).toContain(`tasty: ${path}: `);
      // As ESLint does.
      (error as Error).message = `Error while loading a rule: ${message}`;
      expect(message).not.toContain('Error while loading');
    }
  });

  it('checks every config in the extends chain', () => {
    const root = project();
    const base = join(root, 'base.json');
    writeConfig(base, { requires: '^0.1.0' });
    writeConfig(join(root, 'tasty.config.json'), {
      extends: './base.json',
      requires: `>=${version}`,
    });
    expect(() => loadConfig(join(root, 'component.ts'))).toThrow(
      `tasty: ${base} requires @tastyle/eslint-plugin ^0.1.0`,
    );
  });

  it('rejects a value that is not a semver range', () => {
    for (const requires of ['soon', '', '  ', 113, ['>=1.0.0']]) {
      const root = project();
      writeConfig(join(root, 'tasty.config.json'), { requires });
      expect(() => loadConfig(join(root, 'component.ts'))).toThrow(
        "'requires' must be a semver range",
      );
    }
  });
});

describe('config warnings', () => {
  it('lists unknown keys once per config, but not the VS Code extension keys', () => {
    const warn = warnings();
    const root = project();
    const path = join(root, 'tasty.config.json');
    writeConfig(path, {
      tokens: ['#brand'],
      protectedComponent: [],
      futureKey: true,
      presetDescriptions: { h1: 'Heading' },
      stateDescriptions: { '@dark': 'Dark theme' },
      setup: './src/tasty-setup.ts',
    });
    expect(loadConfig(join(root, 'component.ts')).tokens).toEqual(['#brand']);
    expect(warn.mock.calls).toEqual([
      [
        `[@tastyle/eslint-plugin] ${path}: ignoring unknown keys 'protectedComponent', 'futureKey'. The known keys are extends, requires, tokens, units, functions, states, presets, recipes, styles, baseStyleProps, importSources, ownedSources, styleFunctions, protectedComponents, presetDescriptions, stateDescriptions, setup. If the config was written for a newer version, upgrade @tastyle/eslint-plugin (${version} is installed).`,
      ],
    ]);

    // A reload of the same config says nothing new.
    utimesSync(path, new Date(), new Date(Date.now() + 1000));
    loadConfig(join(root, 'component.ts'));
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('warns when extends names nothing usable, and ignores it', () => {
    const warn = warnings();
    const cases: [unknown, string][] = [
      [['./base.json'], `not ["./base.json"]`],
      ['@my-org/missing', "names '@my-org/missing', which cannot be resolved"],
      ['@my-org/plain', "names '@my-org/plain', which has no tasty.config.*"],
    ];
    for (const [target, message] of cases) {
      const root = project();
      const pkg = join(root, 'node_modules/@my-org/plain');
      mkdirSync(pkg, { recursive: true });
      writeFileSync(join(pkg, 'package.json'), '{}');
      writeConfig(join(root, 'tasty.config.json'), {
        extends: target,
        tokens: ['#brand'],
      });
      expect(loadConfig(join(root, 'component.ts')).tokens).toEqual(['#brand']);
      expect(warn.mock.lastCall?.[0]).toContain(message);
    }
    expect(warn).toHaveBeenCalledTimes(cases.length);
  });

  it('fails when a relative extends is not a file, until it is created', () => {
    const root = project();
    writeConfig(join(root, 'tasty.config.json'), {
      extends: './missing.json',
      tokens: ['#brand'],
    });
    const failure = () => {
      try {
        loadConfig(join(root, 'component.ts'));
      } catch (error) {
        return error;
      }
    };
    const first = failure();
    expect(first).toBeInstanceOf(Error);
    expect((first as Error).message).toBe(
      `tasty: ${join(root, 'tasty.config.json')}: 'extends' points to ${join(root, 'missing.json')}, which is not a file.`,
    );
    // The failure is cached rather than reloaded for every rule and file.
    expect(failure()?.cause).toBe(first?.cause);

    writeConfig(join(root, 'missing.json'), { units: ['cols'] });
    const config = loadConfig(join(root, 'component.ts'));
    expect([config.tokens, config.units]).toEqual([['#brand'], ['cols']]);
  });

  it('resolves an extends that names a file inside a package', () => {
    const warn = warnings();
    const extend = (target: string) => {
      const root = project();
      const pkg = join(root, 'node_modules/@my-org/ui');
      mkdirSync(join(pkg, 'lint/strict'), { recursive: true });
      writeFileSync(join(pkg, 'package.json'), '{}');
      writeConfig(join(pkg, 'lint/tasty.json'), { tokens: ['#file'] });
      writeConfig(join(pkg, 'lint/strict/tasty.config.json'), {
        tokens: ['#dir'],
      });
      writeConfig(join(root, 'tasty.config.json'), { extends: target });
      return { pkg, tokens: loadConfig(join(root, 'component.ts')).tokens };
    };
    expect(extend('@my-org/ui/lint/tasty.json').tokens).toEqual(['#file']);
    expect(extend('@my-org/ui/lint/tasty').tokens).toEqual(['#file']);
    expect(extend('@my-org/ui/lint/strict').tokens).toEqual(['#dir']);
    expect(warn).not.toHaveBeenCalled();
    const { pkg, tokens } = extend('@my-org/ui/lint/missing');
    expect(tokens).toEqual([]);
    expect(warn.mock.lastCall?.[0]).toContain(
      `but ${join(pkg, 'lint/missing')} is not a config file`,
    );
  });

  it('warns about an extends cycle', () => {
    const warn = warnings();
    const root = project();
    const base = join(root, 'base.json');
    writeConfig(base, { extends: './tasty.config.json', units: ['cols'] });
    writeConfig(join(root, 'tasty.config.json'), {
      extends: './base.json',
      tokens: ['#brand'],
    });
    const config = loadConfig(join(root, 'component.ts'));
    expect([config.tokens, config.units]).toEqual([['#brand'], ['cols']]);
    expect(warn.mock.lastCall?.[0]).toContain(
      `${join(root, 'tasty.config.json')} is extended again by its own extends chain`,
    );
  });

  it('ignores known keys of the wrong shape', () => {
    const warn = warnings();
    const root = project();
    const path = join(root, 'tasty.config.json');
    writeConfig(path, {
      states: '@mobile',
      tokens: ['#brand', 1],
      units: false,
      presets: false,
      styleFunctions: ['component'],
    });
    const config = loadConfig(join(root, 'component.ts'));
    expect([
      config.states,
      config.tokens,
      config.units,
      config.presets,
    ]).toEqual([[], [], false, []]);
    expect(config.styleFunctions).toEqual({});
    expect(warn.mock.calls.map(([message]) => message)).toEqual([
      `[@tastyle/eslint-plugin] ${path}: ignoring 'tokens', which must be false or a list of names, not a list with a non-string entry.`,
      `[@tastyle/eslint-plugin] ${path}: ignoring 'states', which must be a list of names, not a string.`,
      `[@tastyle/eslint-plugin] ${path}: ignoring 'presets', which must be a list of names, not a boolean.`,
      `[@tastyle/eslint-plugin] ${path}: ignoring 'styleFunctions', which must be an object keyed by function name, not a list.`,
    ]);
  });

  it("names Tasty's runtime config when a file looks like one", () => {
    const warn = warnings();
    const root = project();
    const path = join(root, 'tasty.config.json');
    writeConfig(path, {
      tokens: { $gap: '8px' },
      globalStyles: { body: { margin: '0' } },
    });
    expect(loadConfig(join(root, 'component.ts')).tokens).toEqual([]);
    const hint =
      " It looks like Tasty's runtime config, which the ESLint plugin does not read.";
    expect(warn.mock.calls.map(([message]) => message)).toEqual([
      `[@tastyle/eslint-plugin] ${path}: ignoring unknown key 'globalStyles'.${hint}`,
      `[@tastyle/eslint-plugin] ${path}: ignoring 'tokens', which must be false or a list of names, not an object.${hint}`,
    ]);
  });

  it('ignores a config that is not an object', () => {
    const warn = warnings();
    const root = project();
    writeConfig(join(root, 'tasty.config.json'), ['#brand']);
    expect(loadConfig(join(root, 'component.ts')).tokens).toEqual([]);
    expect(warn.mock.lastCall?.[0]).toContain('the config must be an object');
  });

  it('says why a config does not load', () => {
    const warn = warnings();
    const root = project();
    const path = join(root, 'tasty.config.mjs');
    writeFileSync(
      path,
      "import { define } from './missing.mjs';\nexport default define({ tokens: ['#brand'] });",
    );
    expect(loadConfig(join(root, 'component.ts')).tokens).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.lastCall?.[0]).toMatch(
      /tasty\.config\.mjs does not load, so it is ignored: .*missing\.mjs/,
    );

    // The literal alone is enough.
    writeFileSync(
      path,
      "import './missing.mjs';\nexport default { tokens: ['#brand'] };",
    );
    utimesSync(path, new Date(), new Date(Date.now() + 10_000));
    expect(loadConfig(join(root, 'component.ts')).tokens).toEqual(['#brand']);
    expect(warn).toHaveBeenCalledOnce();
  });

  it.each(['5', "'#brand'", "() => ({ tokens: ['#brand'] })"])(
    'ignores a module that exports %s',
    (value) => {
      const warn = warnings();
      const root = project();
      const path = join(root, 'tasty.config.mjs');
      writeFileSync(path, `export default ${value};`);
      expect(loadConfig(join(root, 'component.ts')).tokens).toEqual([]);
      expect(warn.mock.calls).toEqual([
        [
          `[@tastyle/eslint-plugin] ${path}: the config must be an object. It is ignored.`,
        ],
      ]);
    },
  );
});

describe('config reloading', () => {
  let time = Date.now();
  // Two writes in one tick of the clock would have the same time.
  function write(root: string, name: string, content: string) {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    time += 1000;
    utimesSync(path, new Date(time), new Date(time));
  }

  it.each([
    [
      'an import on several lines',
      "import {\n  states,\n} from './states';\nexport default { states };",
    ],
    ['an export', "export { states } from './states';"],
    [
      'an import in another file',
      "import { states } from './lists';\nexport default { states };",
    ],
    [
      'the name of the compiled file',
      "import { states } from './states.js';\nexport default { states };",
    ],
    [
      'the index of a folder',
      "import { states } from './folder';\nexport default { states };",
    ],
    ['require()', "module.exports = { states: require('./states').states };"],
  ])('notices an edit of a file that comes through %s', (_, config) => {
    const root = project();
    const states = () => loadConfig(join(root, 'component.ts')).states;
    write(root, 'lists/index.ts', "export * from '../states';");
    write(root, 'folder/index.ts', "export * from '../states';");
    write(root, 'states.ts', "export const states = ['@a'];");
    write(root, 'tasty.config.ts', config);
    expect(states()).toEqual(['@a']);
    write(root, 'states.ts', "export const states = ['@b'];");
    expect(states()).toEqual(['@b']);
  });

  it.each([
    ['tasty.config.js', 'module.exports = { states: %s };'],
    ['states.json', '%s'],
    ['states.cjs', 'module.exports = %s;'],
  ])('notices an edit of %s, which Node keeps', (name, content) => {
    const root = project();
    const states = () => loadConfig(join(root, 'component.ts')).states;
    const edit = (list: string) =>
      write(root, name, content.replace('%s', list));
    edit('["@a"]');
    if (name !== 'tasty.config.js') {
      write(
        root,
        'tasty.config.ts',
        `import states from './${name}';\nexport default { states };`,
      );
    }
    expect(states()).toEqual(['@a']);
    edit('["@b"]');
    expect(states()).toEqual(['@b']);
  });

  // Types can lead to the whole app, and each file would be looked at again for
  // each file that is linted.
  it('does not follow an import of types', () => {
    const root = project();
    write(root, 'types.ts', 'export interface A {}');
    write(root, 'type.ts', "export default ['@a'];");
    write(
      root,
      'tasty.config.ts',
      "import type { A } from './types';\nimport type from './type';\nexport type { A } from './types';\nexport default { states: type };",
    );
    loadConfig(join(root, 'component.ts'));

    const stat = vi.spyOn(fs, 'statSync');
    syncBuiltinESMExports();
    try {
      expect(loadConfig(join(root, 'component.ts')).states).toEqual(['@a']);
      const paths = stat.mock.calls.map(([path]) => path);
      expect(paths).toContain(join(root, 'type.ts'));
      expect(paths).not.toContain(join(root, 'types.ts'));
    } finally {
      vi.restoreAllMocks();
      syncBuiltinESMExports();
    }
  });

  it('notices that a missing import is there now', () => {
    warnings();
    const root = project();
    const states = () => loadConfig(join(root, 'component.ts')).states;
    write(
      root,
      'tasty.config.ts',
      "import { states } from './states';\nexport default { states };",
    );
    expect(states()).toEqual([]);
    write(root, 'states.ts', "export const states = ['@a'];");
    expect(states()).toEqual(['@a']);
  });

  it('notices an edit made while the config loads', () => {
    const root = project();
    const states = () => loadConfig(join(root, 'src/component.ts')).states;
    write(root, 'tasty.config.json', '{ "states": ["@a"] }');
    // The nearest config is read last. This one edits the other one then.
    write(
      root,
      'src/tasty.config.mjs',
      `import { utimesSync, writeFileSync } from 'node:fs';
const path = ${JSON.stringify(join(root, 'tasty.config.json'))};
writeFileSync(path, '{ "states": ["@b"] }');
utimesSync(path, 1, 1);
export default {};`,
    );
    expect(states()).toEqual(['@a']);
    expect(states()).toEqual(['@b']);
  });
});
