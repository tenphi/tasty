import { SheetManager } from './sheet-manager';
import type { StyleInjectorConfig, StyleRule } from './types';

function createStyleRule(selector: string, declarations: string): StyleRule {
  return {
    selector,
    declarations,
  };
}

describe('SheetManager', () => {
  let sheetManager: SheetManager;
  let config: StyleInjectorConfig;

  beforeEach(() => {
    config = {
      maxRulesPerSheet: 100,
    };
    sheetManager = new SheetManager(config);

    document.head
      .querySelectorAll('[data-tasty], [data-tasty-raw]')
      .forEach((el) => el.remove());
  });

  afterEach(() => {
    document.head
      .querySelectorAll('[data-tasty], [data-tasty-raw]')
      .forEach((el) => el.remove());
  });

  describe('getRegistry', () => {
    it('should create new registry for new root', () => {
      const registry = sheetManager.getRegistry(document);

      expect(registry).toBeDefined();
      expect(registry.sheets).toEqual([]);
      expect(registry.pinCounts).toBeInstanceOf(Map);
      expect(registry.rules).toBeInstanceOf(Map);
      expect(registry.pinCounts).toBeInstanceOf(Map);
    });

    it('should return same registry for same root', () => {
      const registry1 = sheetManager.getRegistry(document);
      const registry2 = sheetManager.getRegistry(document);

      expect(registry1).toBe(registry2);
    });

    it('should create different registries for different roots', () => {
      const registry1 = sheetManager.getRegistry(document);

      const shadowRoot = document
        .createElement('div')
        .attachShadow({ mode: 'open' });
      const registry2 = sheetManager.getRegistry(shadowRoot);

      expect(registry1).not.toBe(registry2);
    });
  });

  describe('createSheet', () => {
    it('should create style element sheet', () => {
      const registry = sheetManager.getRegistry(document);
      const sheet = sheetManager.createSheet(registry, document);

      expect(sheet.sheet).toBeInstanceOf(HTMLStyleElement);
      expect(sheet.ruleCount).toBe(0);
      expect(registry.sheets).toContain(sheet);
    });

    it('should create style element with proper attributes', () => {
      const registry = sheetManager.getRegistry(document);
      const sheet = sheetManager.createSheet(registry, document);

      expect(sheet.sheet).toBeInstanceOf(HTMLStyleElement);

      const styleElement = sheet.sheet;
      expect(styleElement.getAttribute('data-tasty')).toBe('');
      expect(document.head.contains(styleElement)).toBe(true);
    });

    it('should set nonce when provided', () => {
      const configWithNonce = {
        ...config,
        nonce: 'test-nonce',
      };
      const manager = new SheetManager(configWithNonce);

      const registry = manager.getRegistry(document);
      const sheet = manager.createSheet(registry, document);

      const styleElement = sheet.sheet;
      expect(styleElement.nonce).toBe('test-nonce');
    });
  });

  describe('shared style element creation', () => {
    it('applies the configured nonce and raw marker to raw CSS', () => {
      const manager = new SheetManager({
        ...config,
        nonce: 'raw-nonce',
      });
      manager.getRegistry(document);

      manager.setRawCSS(document, 'a', '.raw { color: red; }');
      const style = document.head.querySelector<HTMLStyleElement>(
        'style[data-tasty-raw]',
      );

      expect(style?.nonce).toBe('raw-nonce');
      expect(style?.textContent).toContain('.raw { color: red; }');

      manager.setRawCSS(document, 'a');
      expect(style?.textContent).toBe('');
      manager.cleanup(document);
    });
  });

  describe('insertRule', () => {
    it('should insert rule into style element', () => {
      const registry = sheetManager.getRegistry(document);
      const rules = [createStyleRule('.test', 'color: red;')];

      const ruleInfo = sheetManager.insertRule(
        registry,
        rules,
        'test',
        document,
      );

      expect(ruleInfo).not.toBeNull();
      expect(ruleInfo!.ruleIndex).toBe(0);
      expect(ruleInfo!.sheetIndex).toBe(0);
      expect(registry.sheets[0].ruleCount).toBe(1);
    });

    it('should insert multiple rules correctly', () => {
      const registry = sheetManager.getRegistry(document);
      const rules = [createStyleRule('.test', 'color: red;')];

      const ruleInfo = sheetManager.insertRule(
        registry,
        rules,
        'test',
        document,
      );

      expect(ruleInfo).not.toBeNull();
      expect(ruleInfo!.ruleIndex).toBe(0);

      const styleElement = registry.sheets[0].sheet;
      expect(styleElement.sheet?.cssRules.length).toBe(1);
    });

    it('merges matching rules in declaration order without merging distinct at-rules', () => {
      const manager = new SheetManager({
        ...config,
        forceTextInjection: true,
      });
      const registry = manager.getRegistry(document);

      const ruleInfo = manager.insertRule(
        registry,
        [
          createStyleRule('.test', 'color: red;'),
          createStyleRule('.test', 'background: blue;'),
          {
            selector: '.test',
            declarations: 'opacity: .5;',
            atRules: ['@media (min-width: 1px)'],
          },
        ],
        'test',
        document,
      );

      expect(ruleInfo?.indices).toEqual([0, 1]);
      expect(registry.sheets[0].textRules).toEqual([
        '.test { color: red; background: blue; }',
        '@media (min-width: 1px) { .test { opacity: .5; } }',
      ]);
    });

    it('should create new sheet when max rules exceeded', () => {
      const configWithLimit = { ...config, maxRulesPerSheet: 2 };
      const manager = new SheetManager(configWithLimit);

      const registry = manager.getRegistry(document);

      const first = manager.insertRule(
        registry,
        [createStyleRule('.rule1', 'color: red;')],
        'rule1',
        document,
      );
      manager.insertRule(
        registry,
        [createStyleRule('.rule2', 'color: blue;')],
        'rule2',
        document,
      );

      expect(registry.sheets.length).toBe(1);

      manager.insertRule(
        registry,
        [createStyleRule('.rule3', 'color: green;')],
        'rule3',
        document,
      );

      expect(registry.sheets.length).toBe(2);

      // The first sheet has room again, but its rules come before `.rule3`.
      manager.deleteRule(registry, first!);
      const last = manager.insertRule(
        registry,
        [createStyleRule('.rule4', 'color: gray;')],
        'rule4',
        document,
      );
      expect(last!.sheetIndex).toBe(1);
    });

    it.each([false, true])(
      'removes full sheets that lost all their rules (as text: %s)',
      (forceTextInjection) => {
        const manager = new SheetManager({
          maxRulesPerSheet: 2,
          forceTextInjection,
        });
        const registry = manager.getRegistry(document);
        const insert = (name: string) => {
          const rule = createStyleRule(`.${name}`, 'color: red;');
          const info = manager.insertRule(registry, [rule], name, document)!;
          registry.rules.set(name, info);
        };
        const classesOnPage = () =>
          manager.getCSSText(registry).match(/\.\w+/g);

        insert('kept');
        const old = Array.from({ length: 20 }, (_, i) => `old${i}`);
        old.forEach(insert);
        manager.deleteClasses(registry, old);
        ['a', 'b', 'c'].forEach(insert);

        // The one with `.kept`, a full one and the last one.
        expect(document.querySelectorAll('[data-tasty]')).toHaveLength(3);
        expect(classesOnPage()).toEqual(['.kept', '.a', '.b', '.c']);

        // The other rules are still found by the index of their sheet.
        manager.deleteClasses(registry, ['kept', 'b']);
        expect(classesOnPage()).toEqual(['.a', '.c']);

        manager.cleanup(document);
        expect(document.querySelector('[data-tasty]')).toBeNull();
      },
    );

    it('should append rules sequentially', () => {
      const registry = sheetManager.getRegistry(document);

      const rule1 = sheetManager.insertRule(
        registry,
        [createStyleRule('.rule1', 'color: red;')],
        'rule1',
        document,
      );
      const rule2 = sheetManager.insertRule(
        registry,
        [createStyleRule('.rule2', 'color: blue;')],
        'rule2',
        document,
      );
      const rule3 = sheetManager.insertRule(
        registry,
        [createStyleRule('.rule3', 'color: green;')],
        'rule3',
        document,
      );

      expect(rule1!.ruleIndex).toBe(0);
      expect(rule2!.ruleIndex).toBe(1);
      expect(rule3!.ruleIndex).toBe(2);

      sheetManager.deleteRule(registry, rule2!);

      const rule4 = sheetManager.insertRule(
        registry,
        [createStyleRule('.rule4', 'color: yellow;')],
        'rule4',
        document,
      );
      expect(rule4!.ruleIndex).toBe(2);
    });
  });

  describe('deleteRule', () => {
    it('should delete rule and update rule count', () => {
      const registry = sheetManager.getRegistry(document);

      const rule1 = sheetManager.insertRule(
        registry,
        [createStyleRule('.rule1', 'color: red;')],
        'rule1',
        document,
      );
      const _rule2 = sheetManager.insertRule(
        registry,
        [createStyleRule('.rule2', 'color: blue;')],
        'rule2',
        document,
      );

      const sheet = registry.sheets[0];
      expect(sheet.ruleCount).toBe(2);

      sheetManager.deleteRule(registry, rule1!);

      expect(sheet.ruleCount).toBe(1);
    });

    it('should handle deletion of non-existent rule gracefully', () => {
      const registry = sheetManager.getRegistry(document);

      const fakeRule = {
        className: 'fake',
        ruleIndex: 999,
        sheetIndex: 999,
        cssText: ['.fake { color: red; }'],
      };

      expect(() => sheetManager.deleteRule(registry, fakeRule)).not.toThrow();
    });

    it('should correctly adjust indices after non-contiguous deletions', () => {
      const registry = sheetManager.getRegistry(document);

      const rules = [];
      for (let i = 0; i < 8; i++) {
        const rule = sheetManager.insertRule(
          registry,
          [createStyleRule(`.rule${i}`, `order: ${i};`)],
          `rule${i}`,
          document,
        );
        rules.push(rule);
        registry.rules.set(`class${i}`, rule!);
      }

      expect(rules[0]!.indices).toEqual([0]);
      expect(rules[4]!.indices).toEqual([4]);
      expect(rules[7]!.indices).toEqual([7]);

      sheetManager.deleteRule(registry, rules[1]!);
      sheetManager.deleteRule(registry, rules[3]!);
      sheetManager.deleteRule(registry, rules[5]!);

      expect(rules[0]!.indices).toEqual([0]);
      expect(rules[0]!.ruleIndex).toBe(0);

      expect(rules[2]!.indices).toEqual([1]);
      expect(rules[2]!.ruleIndex).toBe(1);

      expect(rules[4]!.indices).toEqual([2]);
      expect(rules[4]!.ruleIndex).toBe(2);

      expect(rules[6]!.indices).toEqual([3]);
      expect(rules[6]!.ruleIndex).toBe(3);

      expect(rules[7]!.indices).toEqual([4]);
      expect(rules[7]!.ruleIndex).toBe(4);

      expect(registry.sheets[0].ruleCount).toBe(5);
    });

    it('should correctly adjust indices for rules with multiple CSS declarations', () => {
      const registry = sheetManager.getRegistry(document);

      const rule1 = sheetManager.insertRule(
        registry,
        [
          createStyleRule('.rule1', 'color: red;'),
          createStyleRule('.rule1:hover', 'color: blue;'),
        ],
        'rule1',
        document,
      );
      registry.rules.set('class1', rule1!);

      const rule2 = sheetManager.insertRule(
        registry,
        [createStyleRule('.rule2', 'color: green;')],
        'rule2',
        document,
      );
      registry.rules.set('class2', rule2!);

      const rule3 = sheetManager.insertRule(
        registry,
        [
          createStyleRule('.rule3', 'color: yellow;'),
          createStyleRule('.rule3:active', 'color: orange;'),
        ],
        'rule3',
        document,
      );
      registry.rules.set('class3', rule3!);

      expect(rule1!.indices).toEqual([0, 1]);
      expect(rule2!.indices).toEqual([2]);
      expect(rule3!.indices).toEqual([3, 4]);

      sheetManager.deleteRule(registry, rule1!);

      expect(rule2!.indices).toEqual([0]);
      expect(rule2!.ruleIndex).toBe(0);

      expect(rule3!.indices).toEqual([1, 2]);
      expect(rule3!.ruleIndex).toBe(1);

      expect(registry.sheets[0].ruleCount).toBe(3);
    });
  });

  describe('deleteRule in text-injection mode', () => {
    // In text mode rules are appended to <style>.textContent, which cannot be
    // edited rule-by-rule the way CSSOM can. Deletion has to rebuild the text —
    // if it only went through CSSOM, disposed rules would keep applying and
    // every new injection would layer on top of them.
    let textSheetManager: SheetManager;

    beforeEach(() => {
      textSheetManager = new SheetManager({
        maxRulesPerSheet: 100,
        forceTextInjection: true,
      });
    });

    it('should remove the rule text from the style element', () => {
      const registry = textSheetManager.getRegistry(document);

      const rule1 = textSheetManager.insertRule(
        registry,
        [createStyleRule('.rule1', 'color: red;')],
        'rule1',
        document,
      );
      textSheetManager.insertRule(
        registry,
        [createStyleRule('.rule2', 'color: blue;')],
        'rule2',
        document,
      );

      const sheet = registry.sheets[0];
      expect(sheet.textMode).toBe(true);
      expect(sheet.sheet!.textContent).toContain('color: red');

      textSheetManager.deleteRule(registry, rule1!);

      expect(sheet.sheet!.textContent).not.toContain('color: red');
      // The surviving rule keeps its text
      expect(sheet.sheet!.textContent).toContain('color: blue');
      expect(sheet.ruleCount).toBe(1);
      expect(sheet.textRules).toHaveLength(1);
    });

    it('should keep ruleCount and textRules in sync across deletions', () => {
      const registry = textSheetManager.getRegistry(document);

      const rules = [];
      for (let i = 0; i < 5; i++) {
        const rule = textSheetManager.insertRule(
          registry,
          [createStyleRule(`.rule${i}`, `order: ${i};`)],
          `rule${i}`,
          document,
        );
        // Registered so index adjustment reaches them, as in the CSSOM tests
        registry.rules.set(`rule${i}`, rule!);
        rules.push(rule);
      }

      const sheet = registry.sheets[0];
      expect(sheet.ruleCount).toBe(5);
      expect(sheet.textRules).toHaveLength(5);

      textSheetManager.deleteRule(registry, rules[1]!);
      textSheetManager.deleteRule(registry, rules[3]!);

      expect(sheet.ruleCount).toBe(3);
      expect(sheet.textRules).toHaveLength(3);
      expect(sheet.textRules).toEqual([
        expect.stringContaining('order: 0'),
        expect.stringContaining('order: 2'),
        expect.stringContaining('order: 4'),
      ]);
      expect(sheet.sheet!.textContent).not.toContain('order: 1');
      expect(sheet.sheet!.textContent).not.toContain('order: 3');
    });

    it('should adjust surviving rule indices after deletion', () => {
      const registry = textSheetManager.getRegistry(document);

      const rule1 = textSheetManager.insertRule(
        registry,
        [
          createStyleRule('.rule1', 'color: red;'),
          createStyleRule('.rule1:hover', 'color: pink;'),
        ],
        'rule1',
        document,
      );
      registry.rules.set('class1', rule1!);

      const rule2 = textSheetManager.insertRule(
        registry,
        [createStyleRule('.rule2', 'color: green;')],
        'rule2',
        document,
      );
      registry.rules.set('class2', rule2!);

      expect(rule1!.indices).toEqual([0, 1]);
      expect(rule2!.indices).toEqual([2]);

      textSheetManager.deleteRule(registry, rule1!);

      expect(rule2!.indices).toEqual([0]);
      expect(rule2!.ruleIndex).toBe(0);

      // A subsequent insertion lands after the surviving rule, not on top of it
      const rule3 = textSheetManager.insertRule(
        registry,
        [createStyleRule('.rule3', 'color: teal;')],
        'rule3',
        document,
      );

      expect(rule3!.indices).toEqual([1]);
      expect(registry.sheets[0].textRules).toEqual([
        expect.stringContaining('color: green'),
        expect.stringContaining('color: teal'),
      ]);
    });

    it('should empty the style element once every rule is deleted', () => {
      const registry = textSheetManager.getRegistry(document);

      const rule = textSheetManager.insertRule(
        registry,
        [createStyleRule('.only', 'color: red;')],
        'only',
        document,
      );

      textSheetManager.deleteRule(registry, rule!);

      const sheet = registry.sheets[0];
      expect(sheet.sheet!.textContent).toBe('');
      expect(sheet.ruleCount).toBe(0);
      expect(sheet.textRules).toEqual([]);
    });

    it('should remove keyframes text on delete', () => {
      const registry = textSheetManager.getRegistry(document);

      const result = textSheetManager.insertKeyframes(
        registry,
        { from: { opacity: 0 }, to: { opacity: 1 } },
        'fade',
        document,
      );

      const sheet = registry.sheets[0];
      expect(sheet.sheet!.textContent).toContain('@keyframes fade');

      textSheetManager.deleteKeyframes(registry, result!.info);

      expect(sheet.sheet!.textContent).not.toContain('@keyframes fade');
      expect(sheet.ruleCount).toBe(0);
    });
  });

  describe('pin tracking', () => {
    it('should keep a rule that has no pins', () => {
      const registry = sheetManager.getRegistry(document);

      const rules = [createStyleRule('.test', 'color: red;')];
      const ruleInfo = sheetManager.insertRule(
        registry,
        rules,
        'test',
        document,
      );
      const className = 'test-class';

      registry.rules.set(className, ruleInfo!);
      registry.pinCounts.set(className, 1);

      registry.pinCounts.set(className, 0);

      expect(registry.rules.has(className)).toBe(true);
      expect(registry.pinCounts.get(className)).toBe(0);
    });

    it('should let an unpinned rule be pinned again', () => {
      const registry = sheetManager.getRegistry(document);

      const rules = [createStyleRule('.test', 'color: red;')];
      const ruleInfo = sheetManager.insertRule(
        registry,
        rules,
        'test',
        document,
      );
      const className = 'test-class';

      registry.rules.set(className, ruleInfo!);
      registry.pinCounts.set(className, 1);

      registry.pinCounts.set(className, 0);

      registry.pinCounts.set(className, 1);

      expect(registry.pinCounts.get(className)).toBe(1);
      expect(registry.rules.has(className)).toBe(true);
    });
  });

  describe('getCSSText', () => {
    it('should return CSS text from all sheets', () => {
      const manager = new SheetManager(config);

      const registry = manager.getRegistry(document);

      manager.insertRule(
        registry,
        [createStyleRule('.rule1', 'color: red;')],
        'rule1',
        document,
      );
      manager.insertRule(
        registry,
        [createStyleRule('.rule2', 'color: blue;')],
        'rule2',
        document,
      );

      const cssText = manager.getCSSText(registry);

      expect(cssText).toContain('.rule1');
      expect(cssText).toContain('color: red');
      expect(cssText).toContain('.rule2');
      expect(cssText).toContain('color: blue');
    });
  });

  describe('cleanup', () => {
    it('should remove all sheets and clear registry', () => {
      const manager = new SheetManager(config);

      const registry = manager.getRegistry(document);

      manager.insertRule(
        registry,
        [createStyleRule('.test', 'color: red;')],
        'test',
        document,
      );

      expect(document.head.querySelectorAll('[data-tasty]').length).toBe(1);

      manager.cleanup(document);

      expect(document.head.querySelectorAll('[data-tasty]').length).toBe(0);

      const newRegistry = manager.getRegistry(document);
      expect(newRegistry).not.toBe(registry);
    });

    it('keeps the styles of a shadow root whose host is out of the page', () => {
      const manager = new SheetManager(config);
      const root = document.createElement('div').attachShadow({ mode: 'open' });
      manager.createSheet(manager.getRegistry(root), root);

      expect([...manager.getActiveRoots()]).toEqual([root]);
      expect(root.adoptedStyleSheets).toHaveLength(1);

      manager.cleanup(root);

      expect([...manager.getActiveRoots()]).toEqual([]);
      expect(root.adoptedStyleSheets).toHaveLength(0);
    });
  });
});

// ---------------------------------------------------------------------------
// Adopted-mode tests (ShadowRoot with real constructable stylesheets)
// ---------------------------------------------------------------------------
describe('SheetManager (adopted mode)', () => {
  let manager: SheetManager;
  let shadowRoot: ShadowRoot;
  let host: HTMLDivElement;

  beforeEach(() => {
    manager = new SheetManager({ maxRulesPerSheet: 100 });

    host = document.createElement('div');
    document.body.appendChild(host);
    shadowRoot = host.attachShadow({ mode: 'open' });
  });

  afterEach(() => {
    manager.cleanup(shadowRoot);
    host.remove();
  });

  it('auto-selects adopted mode for ShadowRoot', () => {
    const registry = manager.getRegistry(shadowRoot);
    expect(registry.injectionMode).toBe('adopted');
  });

  it('uses style-element mode for Document', () => {
    const registry = manager.getRegistry(document);
    expect(registry.injectionMode).toBe('style-element');
  });

  it('falls back to style-element when forceTextInjection is set', () => {
    const forced = new SheetManager({
      maxRulesPerSheet: 100,
      forceTextInjection: true,
    });
    const registry = forced.getRegistry(shadowRoot);
    expect(registry.injectionMode).toBe('style-element');
  });

  it('falls back to style-element without adoptedStyleSheets, as in jsdom', () => {
    const { prototype } = ShadowRoot;
    const name = 'adoptedStyleSheets';
    const adopted = Object.getOwnPropertyDescriptor(prototype, name)!;
    delete (prototype as Partial<ShadowRoot>)[name];
    onTestFinished(() => {
      Object.defineProperty(prototype, name, adopted);
    });

    const element = document.createElement('p');
    element.className = 't0';
    shadowRoot.append(element);
    manager.insertRule(
      manager.getRegistry(shadowRoot),
      [createStyleRule('.t0', 'top: 1px')],
      't0',
      shadowRoot,
    );
    manager.setRawCSS(shadowRoot, 'raw', '.t0 { left: 2px }');
    expect(getComputedStyle(element).top).toBe('1px');
    expect(getComputedStyle(element).left).toBe('2px');

    manager.cleanup(shadowRoot);
    expect(getComputedStyle(element).top).toBe('auto');
  });

  it('createSheet pushes a constructable sheet to adoptedStyleSheets', () => {
    const registry = manager.getRegistry(shadowRoot);
    manager.createSheet(registry, shadowRoot);

    expect(registry.sheets.length).toBe(1);
    expect(registry.sheets[0].constructableSheet).toBeInstanceOf(CSSStyleSheet);
    expect(shadowRoot.adoptedStyleSheets.length).toBe(1);
  });

  it('insertRule inserts via constructable sheet', () => {
    const registry = manager.getRegistry(shadowRoot);

    const ruleInfo = manager.insertRule(
      registry,
      [createStyleRule('.t0', 'color: red;')],
      't0',
      shadowRoot,
    );

    expect(ruleInfo).not.toBeNull();
    expect(ruleInfo!.ruleIndex).toBe(0);

    const sheet = registry.sheets[0].constructableSheet!;
    expect(sheet.cssRules.length).toBe(1);
    expect(sheet.cssRules[0].cssText).toContain('.t0');
  });

  it('deleteRule removes from constructable sheet', () => {
    const registry = manager.getRegistry(shadowRoot);

    const rule = manager.insertRule(
      registry,
      [createStyleRule('.t1', 'color: blue;')],
      't1',
      shadowRoot,
    );

    manager.deleteRule(registry, rule!);
    expect(registry.sheets[0].ruleCount).toBe(0);
  });

  it('getCSSText reads from constructable sheets', () => {
    const registry = manager.getRegistry(shadowRoot);

    manager.insertRule(
      registry,
      [createStyleRule('.t2', 'display: flex;')],
      't2',
      shadowRoot,
    );

    const cssText = manager.getCSSText(registry);
    expect(cssText).toContain('.t2');
    expect(cssText).toContain('display: flex');
  });

  it('cleanup clears adoptedStyleSheets', () => {
    const registry = manager.getRegistry(shadowRoot);
    manager.createSheet(registry, shadowRoot);

    expect(shadowRoot.adoptedStyleSheets.length).toBe(1);

    manager.cleanup(shadowRoot);

    expect(shadowRoot.adoptedStyleSheets.length).toBe(0);
  });

  it('raw CSS injects into a separate constructable sheet in adopted mode', () => {
    manager.getRegistry(shadowRoot);

    manager.setRawCSS(shadowRoot, 'a', 'body { margin: 0; }');

    expect(shadowRoot.adoptedStyleSheets.length).toBe(1);
    const rawSheet = shadowRoot.adoptedStyleSheets[0];
    expect(rawSheet.cssRules.length).toBeGreaterThan(0);

    manager.setRawCSS(shadowRoot, 'a');

    expect(rawSheet.cssRules.length).toBe(0);
  });

  it('getRawCSSText returns raw content in adopted mode', () => {
    manager.getRegistry(shadowRoot);
    manager.setRawCSS(shadowRoot, 'a', '.reset { padding: 0; }');

    const text = manager.getRawCSSText(shadowRoot);
    expect(text).toContain('.reset { padding: 0; }');
  });

  it('keeps the raw CSS sheet after the ones before and after it', () => {
    const registry = manager.getRegistry(shadowRoot);

    const first = manager.createSheet(registry, shadowRoot);
    manager.setRawCSS(shadowRoot, 'a', '.raw { color: red; }');
    const second = manager.createSheet(registry, shadowRoot);

    const sheets = shadowRoot.adoptedStyleSheets;
    expect(sheets).toHaveLength(3);
    expect(sheets[0]).toBe(first.constructableSheet);
    expect(sheets[1]).toBe(second.constructableSheet);
    expect(sheets[2].cssRules[0]?.cssText).toContain('.raw');
  });
});
