/**
 * What v4 renders in another way than 3.27.1 on purpose, as changes to the
 * code of one side. With them, both sides render the same.
 *
 * Each entry is `[from, to]`: every `from` in the built code of the side
 * becomes `to`, both plain text. The entries apply in order. A comment says why
 * v4 differs.
 */

/** Gives 3.27.1 what v4 does in another way. */
export const publishedChanges = [
  // Generated names differ, so that 3.27.1 and v4 can be on one page: another
  // hash, which also tells `2rem` from `40em`, more digits for the names of
  // `tastyStatic()`, and other letters in the names of keyframes and counter
  // styles.
  ['let hash = 5381;', 'let hash = 2166136261;'],
  [
    'hash = (hash << 5) + hash + str.charCodeAt(i) | 0;',
    'hash = Math.imul(hash ^ str.charCodeAt(i), 16777619);',
  ],
  ['.digest("hex").slice(0, 6)', '.digest("hex").slice(0, 8)'],
  ['return `${prefix}k${suffix}`;', 'return `${prefix}kf${suffix}`;'],
  ['return `${prefix}c${suffix}`;', 'return `${prefix}cs${suffix}`;'],
  // Those names are a hash of the rule everywhere, as they were in Server
  // Components. A counter gave the same name to different keyframes of two
  // `TastyRegistry` on a page.
  [
    'target.collector.allocateKeyframeName(opts?.name)',
    'opts?.name ?? makeKeyframeName(getNamePrefix(), hashString(JSON.stringify(steps)))',
  ],
  [
    'target.collector.allocateCounterStyleName(options?.name)',
    'options?.name ?? makeCounterStyleName(getNamePrefix(), hashString(JSON.stringify(descriptors)))',
  ],
  [
    '} else actualName = makeKeyframeName(this.namePrefix, String(registry.keyframesCounter++));',
    '} else actualName = makeKeyframeName(this.namePrefix, hashString(contentHash));',
  ],
  ['String(clientCounterStyleCounter++)', 'hashString(serializedContent)'],

  // A fill is one color, so nothing paints or transitions a second one.
  [
    '\t"#tasty-second-fill": {\n\t\tinherits: false,\n\t\tinitialValue: "transparent"\n\t},\n',
    '',
  ],
  [
    '\tfill: [\n\t\t"background-color",\n\t\t"background-image",\n\t\tSECOND_FILL_COLOR_PROPERTY\n\t],\n',
    '\tfill: ["background-color"],\n',
  ],
  [',\n\t\tSECOND_FILL_COLOR_PROPERTY', ''],
  [
    '\t\tconst { groups } = parseStyle(colorValue);\n',
    `\t\tconst { groups } = parseStyle(colorValue);
		if (hasSeveralColors("fill", fill, groups)) return null;
`,
  ],
  // `backgroundColor`, `backgroundImage`, `background` and the longhands are
  // plain CSS. `fill` and `image` are two handlers, which give way to them.
  [
    '\tif (background) return { background: parseStyle(background).output || background };\n',
    '\tif (background || backgroundColor != null || backgroundImage != null) return null;\n',
  ],
  [
    `const fillStyle = createHandler([
	"fill",
	"backgroundColor",
	"image",
	"backgroundImage",
	"backgroundPosition",
	"backgroundSize",
	"backgroundRepeat",
	"backgroundAttachment",
	"backgroundOrigin",
	"backgroundClip",
	"background"
], handleFill);
`,
    `function hasSeveralColors(name, value, groups) {
	const isMix = groups.length > 1;
	if (!isMix && !(groups[0]?.colors.length > 1)) return false;
	warnOnceDev(\`colors:\${name}:\${value}\`, \`\${name}="\${value}" is ignored: a background is one color. \` + (isMix ? 'Write "#dark 4%, #surface" as "#surface+#dark.04", and any other mix as "color-mix(in srgb, #dark $weight, #surface)".' : 'To paint the second color over the first, join them with a plus and give the second an opacity: "#surface+#dark.04".'));
	return true;
}
const backgroundColorStyle = createHandler(["backgroundColor"], (props) => hasSeveralColors("backgroundColor", props.backgroundColor, parseStyle(props.backgroundColor).groups) ? null : createStyle("backgroundColor")(props));
const fillStyle = createHandler(["fill"], (props) => handleFill(props), ["backgroundColor", "background"]);
const imageStyle = createHandler(["image"], (props) => handleFill(props), ["backgroundImage", "background"]);
`,
  ],
  [
    '\t\tfillStyle,\n',
    '\t\tbackgroundColorStyle,\n\t\tfillStyle,\n\t\timageStyle,\n',
  ],
  [
    '\tdefineStyleAlias("gridAreas", "grid-template-areas");\n',
    `	defineStyleAlias("gridAreas", "grid-template-areas");
	defineStyleAlias("background");
	defineStyleAlias("backgroundImage");
`,
  ],
  // The order of the names is in the cache key of `renderStyles()`: `background`
  // resets the longhands before it, and the CSS can't depend on who came first.
  [
    'const keys = Object.keys(obj).sort();\n\tconst parts = [];',
    'const keys = Object.keys(obj);\n\tconst parts = [];',
  ],
  ['Object.keys(innerObj).sort()', 'Object.keys(innerObj)'],

  // Classes of `tastyStatic()` keep `@starting-style`: without it, the start of
  // a transition overrides the style itself. tenphi/tasty#596.
  [
    '.join(", ")} { ${rule.declarations} }`;',
    '.join(", ")} { ${rule.startingStyle ? `@starting-style { ${rule.declarations} }` : rule.declarations} }`;',
  ],

  // `tastyStatic()` writes the rule of a property that a style defines. Before,
  // the definition only kept the property from being registered by its value.
  [
    '\t\t\tregistered.add(cssName);\n\t\t}\n\t}\n\tconst resolver',
    '\t\t\tif (registered.has(cssName)) continue;\n\t\t\tregistered.add(cssName);\n\t\t\tresults.push({ name: cssName, css: formatPropertyCSS(token, localProps[token]) });\n\t\t}\n\t}\n\tconst resolver',
  ],

  // The `colorSpace` option is gone. It had no effect but a warning.
  ['if (config.colorSpace)', 'if (false)'],
  // A keyframes step is a styles object. A CSS string is ignored.
  [
    'const FUNCTION_KEY = "@function";',
    'import { a as warnOnceDev } from "./shared-utils-1IjbL3_W.js";\nconst FUNCTION_KEY = "@function";',
  ],
  [
    'rules.push(`${key} { ${value.trim()} }`);',
    'const ignored = Object.entries(steps).filter((step) => typeof step[1] === "string").map((step) => `${step[0]} { ${step[1]} }`).join(" "); const message = `Keyframes steps written as CSS strings are ignored: ${ignored}. Write a styles object for each, such as { opacity: 0.4 }.`; warnOnceDev(message, message);',
  ],
  ['allDeclarations.push(value.trim());', ''],
  // The page of a server render works as it should, so there is no warning.
  [
    'warnOnce("ssr-globals-skip", "[Tasty] SSR styles detected — skipping client-side global CSS injection to avoid duplicates.");',
    '',
  ],
  // Each color that can't be read has its own warning, not only the first ten.
  ['const MAX_COLOR_WARNINGS = 10;', 'const MAX_COLOR_WARNINGS = Infinity;'],
  // The prefix was there twice.
  ['warn("[Tasty] batchInjection', 'warn("batchInjection'],
  // A browser has to reject a selector for another browser.
  [
    'if (process.env.NODE_ENV !== "production") console.warn("[Tasty] Browser rejected CSS rule:", singleRule',
    'if (!/:-(moz|webkit|ms)-/.test(sel)) console.warn("[Tasty] Browser rejected CSS rule:", singleRule',
  ],
  [
    'if (!(fullRule.startsWith("@property ")',
    'if (!/:-(moz|webkit|ms)-/.test(rule.selector) && !(fullRule.startsWith("@property ")',
  ],

  // `ref` is a prop now, and only there when an element has one. 3.27.1 always
  // set it, which put `"ref":"$undefined"` on every element that Server
  // Components send to the browser.
  ['\t\t\tref\n\t\t}', '\t\t\t...(ref && { ref })\n\t\t}'],
  // An element sends no undefined props in the payload of Server Components,
  // where each one is a word.
  [
    'const el = createElement(type, elementProps);',
    'if (typeof document === "undefined") for (const key in elementProps) if (elementProps[key] === undefined) delete elementProps[key]; const el = createElement(type, elementProps);',
  ],
  // React keeps one tag for each class, and useStyles() is in the list.
  [
    'Each tasty() element inlines all of its CSS, and configured globals (tokens, @property defaults such as --gap, globalStyles, @font-face) and the CSS of useGlobalStyles(), useRawCSS(), useKeyframes() and the other style functions are not emitted.',
    'Configured globals (tokens, @property defaults such as --gap, globalStyles, @font-face) and the CSS of useStyles(), useGlobalStyles(), useRawCSS() and the other style functions are not emitted.',
  ],
  // Core gives this warning for every framework, so it names no React package.
  [
    'runWithCollector() from @tenphi/tasty/ssr elsewhere.',
    'runWithCollector() elsewhere.',
  ],
];

/** Takes from the current build what 3.27.1 can't have. */
export const currentChanges = [
  // In Server Components every element has the styles of its classes, in tags
  // that React moves to the head, and is one component with them. Put the CSS
  // before the first element that needs it, as 3.27.1 does, to compare its text.
  // tenphi/tasty#599.
  [
    'if (nonce || !href) inPlace.push(style);',
    'if (true) inPlace.push(style);',
  ],
  ['key: "tasty",', ''],
  [
    'return createStyledElement(type, elementProps, inlineStyles);',
    'const styleTags = renderInlineStyles(inlineStyles); if (styleTags.length) return createElement(Fragment, null, ...styleTags, createElement(type, elementProps));',
  ],
];
