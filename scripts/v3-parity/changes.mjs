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
    '\t\t\tif (registered.has(cssName)) continue;\n\t\t\tregistered.add(cssName);\n\t\t\tresults.push({ name: cssName, css: formatPropertyCSS(token, localProps[token]), isDefined: true });\n\t\t}\n\t}\n\tconst resolver',
  ],
  // In a CSS file it comes after the types that other calls show: the last rule
  // of a property applies.
  [
    'for (const prop of properties) cssWriter.add(prop.css, prop.css, sourceFile);',
    'for (const prop of properties) cssWriter.add((prop.isDefined ? "@property:" : "") + prop.css, prop.css, sourceFile, prop.isDefined);',
  ],
  ['add(key, css, source) {', 'add(key, css, source, isLast = false) {'],
  ['\t\t\tcss,\n\t\t\tsource\n', '\t\t\tcss,\n\t\t\tsource,\n\t\t\tisLast\n'],
  [
    'of this.cssBlocks.values()) if',
    'of [...this.cssBlocks.values()].sort((a, b) => a.isLast - b.isLast)) if',
  ],

  // An error in the styles of `tastyStatic()` points at the value, not the call.
  [
    'return (_node, message) => path.buildCodeFrameError(message);',
    'return (node, message) => node.loc ? path.hub.buildError(node, message, SyntaxError) : path.buildCodeFrameError(message);',
  ],

  // The `colorSpace` option is gone. It had no effect but a warning.
  ['if (config.colorSpace)', 'if (false)'],
  // `resetConfig()` drops the state aliases and the units too, as the reset of
  // the compiler did. In 3.27.1 a configuration got those of the one before.
  [
    'function resetConfig() {\n\tresetStylesGeneratedState();',
    `import { H as clearGlobalPredefinedStates, S as clearParseCache } from "./style-engine-DfCtzJUU.js";
import { g as CUSTOM_UNITS, x as getGlobalParser } from "./dsl-DK7Yy3Gm.js";
function resetConfig() {
	clearGlobalPredefinedStates();
	clearParseCache();
	getGlobalParser().setUnits(CUSTOM_UNITS);
	resetStylesGeneratedState();`,
  ],
  // A keyframes step is a styles object. A CSS string is ignored.
  [
    'const FUNCTION_KEY = "@function";',
    'import { a as warnOnceDev } from "./shared-utils-1IjbL3_W.js";\nconst FUNCTION_KEY = "@function";',
  ],
  [
    'rules.push(`${key} { ${value.trim()} }`);',
    'const ignored = Object.entries(steps).filter((step) => typeof step[1] === "string").map((step) => `${step[0]} { ${step[1]} }`).join(" "); const message = `Keyframes ignore this: ${ignored}. A step is an object of styles, not a CSS string, and each style has one value, without states: { opacity: 0.4 }.`; warnOnceDev(message, message);',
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
  // A sub-element leaves out its class and its style too.
  [
    'if (elementProps["data-theme"] === void 0) delete elementProps["data-theme"];',
    'for (const key of ["data-theme", "className", "style"]) if (elementProps[key] === void 0) delete elementProps[key];',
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

  // Strings, URLs and names keep their case, because CSS reads them with it.
  // Only functions, units and hex colors are lowercased. tenphi/tasty#597.
  [
    'const folded = src.toLowerCase();\n\tif (folded === src || !src.includes("$") && !src.includes("#") && !src.includes("--")) return folded;',
    String.raw`if (src.toLowerCase() === src) return src;
	return src.replace(/"(?:\\[^]|[^"\\])*"?|'(?:\\[^]|[^'\\])*'?|(url\((?:\\[^]|[^"'()\\])*)|(\$\$?|##?)([a-z_\u0080-\uffff][\w\-\u0080-\uffff]*)|--[\w-]*|(\d\w*)|(?:\\[^]|[a-z_\u0080-\uffff])(?:\\[^]|[\w\-\u0080-\uffff])*(\()?/gi, (piece, url, sigil, name = "", number, call) => {
		if (url) return "url(" + url.slice(4);
		const isHex = sigil?.[0] === "#" && RE_HEX.test(name.toLowerCase());
		if (isHex || number || call) return piece.toLowerCase();
		return sigil ? sigil + normalizeDslName(name) : piece;
	});
	const folded = src;`,
  ],
  // A word can be a keyword, for the buckets, or a name, for the output.
  [
    'if (VALUE_KEYWORDS.has(token)) return {\n\t\tbucket: 1,\n\t\tprocessed: token\n\t};\n\tif (token === "transparent" || token === "currentcolor" || isColorKeyword(token)) return {\n\t\tbucket: 0,\n\t\tprocessed: token\n\t};\n\treturn {\n\t\tbucket: 2,\n\t\tprocessed: token\n\t};',
    `const word = token.startsWith("--") ? token : token.toLowerCase();
	return {
		bucket: VALUE_KEYWORDS.has(word) ? 1 : word === "transparent" || word === "currentcolor" || isColorKeyword(word) ? 0 : 2,
		processed: word,
		written: CSS_WIDE_KEYWORDS.has(word) ? word : token
	};`,
  ],
  [
    'const pushToken = (bucket, processed) => {',
    'const pushToken = (bucket, processed, written = processed) => {',
  ],
  [
    'currentPart.values[currentPart.values.length - 1] += ` ${processed}`;\n\t\t\t\tcurrentPart.all[currentPart.all.length - 1] += ` ${processed}`;',
    'currentPart.values[currentPart.values.length - 1] += ` ${written}`;\n\t\t\t\tcurrentPart.all[currentPart.all.length - 1] += ` ${written}`;',
  ],
  ['currentPart.all.push(processed);', 'currentPart.all.push(written);'],
  [
    'const { bucket, processed } = classify(',
    'const { bucket, processed, written } = classify(',
  ],
  ['pushToken(bucket, processed);', 'pushToken(bucket, processed, written);'],
  // `preset` and `transition` look for keywords in what is as written now. The
  // name of a preset follows the rule of `$name`. In a transition, `maxHeight`
  // is `max-height`, and a zero has a unit.
  ['PRESET_MODIFIERS.has(t)', 'PRESET_MODIFIERS.has(t.toLowerCase())'],
  ['nameMods.includes(token)', 'nameMods.includes(token.toLowerCase())'],
  [
    '"inherit" : nameToken || "inherit";',
    '"inherit" : normalizeDslName(nameToken) || "inherit";',
  ],
  [
    'const modTokens = isModOnly ? nameTokens : modPart?.all ?? [];',
    'const modTokens = (isModOnly ? nameTokens : modPart?.all ?? []).map((t) => t.toLowerCase());',
  ],
  [
    'const tokens = group.all;\n\t\tlet name = tokens[0];',
    'const tokens = group.all.map((token, index) => token.includes("--") ? token : !index && /[a-z][A-Z]/.test(token) ? toSnakeCase(token) : token === "0" ? "0s" : token.toLowerCase());\n\t\tlet name = tokens[0];',
  ],
  // A number in `lineHeight` is a ratio, as in CSS.
  ['toCSS(lineHeight, true)', 'toCSS(lineHeight, false)'],
  // A number has the unit that the property needs.
  [
    'const processed = parseStyle(styleValue);',
    'const processed = parseStyle(typeof styleValue === "number" && styleValue && !/^--|^flex$|-clamp|count|grow|shrink|order$|opacity|index|weight|grid/.test(finalCssStyle) ? styleValue + "px" : styleValue);',
  ],
  [
    'parseStyle(value).output;',
    'parseStyle(typeof value === "number" && value ? value + "px" : value).output;',
  ],
  // What looks like a comment in a string or a URL is none.
  [
    'let out = "";\n\tlet from = 0;\n\tfor (;;) {\n\t\tconst open = src.indexOf("/*", from);',
    String.raw`return src.replace(/"(?:\\[^]|[^"\\])*"?|'(?:\\[^]|[^'\\])*'?|(?<![\w-])url\((?:\\[^]|[^"'()\\])*|(\/\*[^]*?\*\/)|\/\*[^]*/gi, (piece, comment) => comment ? "" : piece);
	let out = "";
	let from = 0;
	for (;;) {
		const open = src.indexOf("/*", from);`,
  ],
  // A name that starts with a digit reads as a number with a unit in a value,
  // so it is lowercased like one where it is defined too.
  [
    'const lower = first.toLowerCase();',
    'if (first >= "0" && first <= "9") return name.replace(/^\\w+/, (word) => word.toLowerCase());\n\tconst lower = first.toLowerCase();',
  ],
  // The names in `@property`, `@function` and style queries follow the rule of
  // `$name` too, so they meet the token.
  [
    'import { E as parseStyle, Q as RE_RAW_UNIT,',
    'import { E as parseStyle, J as normalizeDslName, Q as RE_RAW_UNIT,',
  ],
  [
    'let cssName;\n\tif (token.startsWith("#"))',
    'let cssName;\n\tif (/^[$#]/.test(token)) name = normalizeDslName(name);\n\tif (token.startsWith("#"))',
  ],
  [
    'if (token.startsWith("$$")) return `--${token.slice(2)}`;\n\tif (token.startsWith("$")) return `--${token.slice(1)}`;\n\tif (token.startsWith("--")) return token;\n\treturn `--${token}`;',
    'if (token.startsWith("--")) return token;\n\treturn `--${normalizeDslName(token.replace(/^\\$\\$?/, ""))}`;',
  ],
  [
    'if (token.startsWith("$")) return `--${token.slice(1)}`;\n\tif (token.startsWith("--")) return token;\n\treturn `--${token}`;',
    'if (token.startsWith("--")) return token;\n\treturn `--${normalizeDslName(token.replace(/^\\$/, ""))}`;',
  ],
  [
    'if (token.startsWith("#")) cssName = `--${token.slice(1)}-color`;\n\t\t\telse if (token.startsWith("$")) cssName = `--${token.slice(1)}`;',
    'if (/^[$#]/.test(token)) cssName = getEffectiveDefinition(token, {}).cssName;',
  ],
  [
    'value.length > 0 ? property.trim() : property,',
    'normalizeDslName(property.trim()),',
  ],
  // A color mix written by hand fades in any case.
  ['\\* 100%\\)),\\s*transparent\\)$/;', '\\* 100%\\)),\\s*transparent\\)$/i;'],
  // Functions and units are called in lower case, so they are kept by that name.
  [
    'this.opts.functions = functions;',
    'this.opts.functions = Object.fromEntries(Object.entries(functions).map(([name, fn]) => [name.startsWith("--") ? name : name.toLowerCase(), fn]));',
  ],
  [
    'this.opts.units = units;',
    'this.opts.units = Object.fromEntries(Object.entries(units).map(([name, unit]) => [name.toLowerCase(), typeof unit === "string" ? foldDslCase(unit) : unit]));',
  ],
  [
    '(?:\\d*\\.\\d+|\\d+)([a-z][a-z0-9]*)\\b/g;',
    '(?:\\d*\\.\\d+|\\d+)([a-z][a-z0-9]*)\\b/gi;',
  ],
  [
    'hasOwnProperty.call(units, unit)',
    'hasOwnProperty.call(units, unit.toLowerCase())',
  ],

  // Every handler knows its keywords in any case.
  [
    'function extractCSSWideKeyword(group) {',
    `function foldKeyword(value) {
	const word = String(value).toLowerCase();
	return CSS_WIDE_KEYWORDS.has(word) ? word : value;
}
function extractCSSWideKeyword(group) {`,
  ],
  [
    'if (typeof value === "string" && CSS_WIDE_KEYWORDS.has(value)) {',
    'value = foldKeyword(value);\n\t\tif (typeof value === "string" && CSS_WIDE_KEYWORDS.has(value)) {',
  ],
  [
    'if (typeof outline === "string" && CSS_WIDE_KEYWORDS.has(outline))',
    'outline = foldKeyword(outline);\n\t\tif (typeof outline === "string" && CSS_WIDE_KEYWORDS.has(outline))',
  ],
  [
    'if (typeof scrollbar === "string" && CSS_WIDE_KEYWORDS.has(scrollbar))',
    'scrollbar = foldKeyword(scrollbar);\n\tif (typeof scrollbar === "string" && CSS_WIDE_KEYWORDS.has(scrollbar))',
  ],
  [
    'if (CSS_WIDE_KEYWORDS.has(fade))',
    'fade = foldKeyword(fade);\n\tif (CSS_WIDE_KEYWORDS.has(fade))',
  ],
  [
    'if (CSS_WIDE_KEYWORDS.has(shadow))',
    'shadow = foldKeyword(shadow);\n\tif (CSS_WIDE_KEYWORDS.has(shadow))',
  ],
  [
    'if (isKeyword(str)) return [str];',
    'if (isKeyword(str.toLowerCase())) return [str.toLowerCase()];',
  ],
  ['display.includes(', 'display.toLowerCase().includes('],
  ['flow.includes(', 'flow.toLowerCase().includes('],
  [
    'textOverflow === true || textOverflow === "initial"',
    'textOverflow === true || textOverflow.toLowerCase() === "initial"',
  ],
  [
    'result === "scroll" || result === "auto"',
    '/^(scroll|auto)$/i.test(result)',
  ],
  ['font === "monospace"', 'String(font).toLowerCase() === "monospace"'],

  // A state with `undefined` turns off the states below it, so a map with one
  // has other CSS, and another class, than a map without it.
  [
    'for (const key of Object.keys(obj)) if (obj[key] !== void 0) {\n\t\t\tif (result.length > 1)',
    'for (const key of Object.keys(obj)) {\n\t\t\tif (result.length > 1)',
  ],
  [
    '} else sv = JSON.stringify(v);',
    '} else sv = JSON.stringify(v, (_, value) => value ?? null);',
  ],
  [
    'const ivs = JSON.stringify(innerObj[ik]);',
    'const ivs = JSON.stringify(innerObj[ik], (_, value) => value ?? null);',
  ],

  // The default state is `_` and the fallback floor is `__`, before `''` and
  // `_`. The warnings about them name the new keys.
  [
    'combines the fallback "_" with other state logic. "_" can only be used on its own as a map-wide fallback floor.',
    'combines "_" or "__" with other states. "_" (the default state) and "__" (the fallback floor) can only be used on their own.',
  ],
  [
    'defines both a "_" fallback and a "" default with no other states. The "" default is redundant (always superseded by "_"); the "_" value is used and the "" default is ignored.',
    'has a fallback floor ("__") and a default state ("_"), and no other states. The default is redundant: the "__" value is used and the "_" value is ignored.',
  ],
  ['the default state "${defaultEntry.stateKey}"', 'the default state "_"'],
  [
    'A bare default ("") must be the first key, otherwise it overrides the states above it. It has been moved to the first position. Define default states first.',
    'Write it first. Tasty has moved it to the front, because it applies only when no other state does.',
  ],

  // A CSS-wide keyword, such as `inherit`, works in every style. It was dropped,
  // or put into a shorthand next to other values, which browsers reject, and
  // `border: 'inherit top'` changed all four sides.
  [
    'function extractCSSWideKeyword(group) {',
    `const needsLonghands = (sides) => sides.some((side) => side !== sides[0]) && sides.some((side) => CSS_WIDE_KEYWORDS.has(side));
function extractCSSWideKeyword(group) {`,
  ],
  [
    'textOverflow.toLowerCase() === "initial") {\n\t\tresult["text-overflow"] = "initial";',
    'CSS_WIDE_KEYWORDS.has(foldKeyword(textOverflow))) {\n\t\tresult["text-overflow"] = textOverflow === true ? "initial" : foldKeyword(textOverflow);',
  ],
  [
    'return `${resolveCustomProperties(font)}, ${SANS_FONT}`;',
    'return CSS_WIDE_KEYWORDS.has(foldKeyword(font)) ? foldKeyword(font) : `${resolveCustomProperties(font)}, ${SANS_FONT}`;',
  ],
  [
    '{ [finalCssStyle]: parseColor(styleValue).color ?? "" }',
    '{ [finalCssStyle]: CSS_WIDE_KEYWORDS.has(foldKeyword(styleValue)) ? foldKeyword(styleValue) : parseColor(styleValue).color ?? "" }',
  ],
  [
    'if (useLonghand) return {\n\t\t[dirProp("top")]',
    'if (useLonghand || needsLonghands(Object.values(dirs))) return {\n\t\t[dirProp("top")]',
  ],
  [
    'if (useLonghand) return {\n\t\t\t[`${cssProperty}-start`]: edges.start',
    'if (useLonghand || needsLonghands([edges.start, edges.end])) return {\n\t\t\t[`${cssProperty}-start`]: edges.start',
  ],
  [
    'if (keyword) {\n\t\tconst corners = cornerIndices(mods);',
    'if (keyword && cornerIndices(mods).length) {\n\t\tconst corners = cornerIndices(mods);',
  ],
  [
    'if (useLonghand) return {\n\t\t[RADIUS_LONGHANDS[0]]',
    'if (useLonghand || needsLonghands([0, 1, 2, 3].map((i) => values[i] || values[i % 2] || values[0]))) return {\n\t\t[RADIUS_LONGHANDS[0]]',
  ],
  [
    'return {\n\t\tmodFlags,\n\t\twidth,',
    'return {\n\t\tkeyword: extractCSSWideKeyword(group),\n\t\tmodFlags,\n\t\twidth,',
  ],
  [
    'return `${value.width} ${value.style} ${value.color}`;',
    'return value.keyword ?? `${value.width} ${value.style} ${value.color}`;',
  ],
  [
    'extractCSSWideKeyword(group);\n\t\tif (keyword) {',
    'null;\n\t\tif (keyword) {',
  ],
  [
    'result.outline = `${outlinePart',
    'result.outline = extractCSSWideKeyword(outlinePart) ?? `${outlinePart',
  ],

  // An image in `fill` or `backgroundColor` gives a warning, not a declaration
  // that browsers reject. `fill: 'none'` is transparent for the same reason.
  [
    'if (!isMix && !(groups[0]?.colors.length > 1)) return false;',
    'const isImage = /^\\s*(?!--)(url|[\\w-]*(image-set|cross-fade|gradient))\\(/i.test(value);\n\tif (!isImage && !isMix && !(groups[0]?.colors.length > 1)) return false;',
  ],
  [
    "(isMix ? 'Write",
    "(isImage ? 'Write an image in the `image` style.' : isMix ? 'Write",
  ],
  [
    'if (hasSeveralColors("fill", fill, groups)) return null;',
    'if (hasSeveralColors("fill", fill, groups)) return null;\n\t\tif (/^\\s*none\\s*$/i.test(fill)) return { "background-color": "transparent" };',
  ],

  // `animationName: 'Reverse'` finds its keyframes. Only `animation` can't have
  // a name that is a keyword of its own.
  [
    'const KEYFRAMES_KEY = "@keyframes";',
    `const KEYFRAMES_KEY = "@keyframes";
const isShorthandKeyword = (word) => /^(auto|normal|running|paused|(alternate-)?reverse|alternate|forwards|backwards|both|infinite|linear|ease(-in)?(-out)?|step-(start|end))$/i.test(word);`,
  ],
  [
    'extractAnimationNamesFromStyleValue(styles.animationName, names);',
    `{
		extractAnimationNamesFromStyleValue(styles.animationName, names);
		for (const word of JSON.stringify(styles.animationName).split(/[^\\w-]+/)) if (isShorthandKeyword(word)) names.add(word);
	}`,
  ],
  [
    'function replaceAnimationNames(declarations, nameMap, usedNames) {',
    'function replaceAnimationNames(declarations, allNames, usedNames) {\n\tlet nameMap = allNames;',
  ],
  [
    'const prefix = part.slice(0, colonIdx + 1);\n\t\t\tlet value',
    'nameMap = new Map([...allNames].filter(([name]) => prop === "animation-name" || !isShorthandKeyword(name)));\n\t\t\tconst prefix = part.slice(0, colonIdx + 1);\n\t\t\tlet value',
  ],
  [
    'for (const [original, replacement] of nameMap) {',
    'for (const [original, replacement] of nameMap) {\n\t\t\tif (prop === "animation" && /^(reverse|infinite)$/i.test(original)) continue;',
  ],

  // Of two rules with one name, a server render has the one that the browser
  // has: the last `@keyframes`, the first `@counter-style` or `@function`. It
  // was the other way around. Development gives a warning.
  [
    'export { warnOnceDev as a,',
    `function warnNameConflict(css, kept) {
	const rule = css.split(/\\s*[({]/, 1)[0];
	warnOnceDev(\`name-conflict:\${rule}\`, \`There are two different "\${rule}" rules, and the \${kept} one applies to the whole page. Give each its own name.\`);
}
export { warnNameConflict, warnOnceDev as a,`,
  ],
  [
    '// src/ssr/collector.ts\n',
    'import { warnNameConflict } from "./shared-utils-1IjbL3_W.js";\n',
  ],
  [
    'if (!this.keyframeRules.has(name)) this.keyframeRules.set(name, css);',
    `const existing = this.keyframeRules.get(name);
		if (existing === css) return;
		if (existing !== void 0) warnNameConflict(css, "last");
		this.keyframeRules.set(name, css);
		this.flushedKeyframeKeys.delete(name);`,
  ],
  [
    'flushedCounterStyleKeys = /* @__PURE__ */ new Set();',
    'flushedCounterStyleKeys = /* @__PURE__ */ new Set();\n\tweakRules = new Set();',
  ],
  [
    'Rules.set(name, css);\n\t\t\treturn;',
    'Rules.set(name, css);\n\t\t\tif (options?.weak) this.weakRules.add(css);\n\t\t\treturn;',
  ],
  [
    'if (options?.weak || existing === css) return;',
    `if (options?.weak) return;
		const isExistingWeak = this.weakRules.delete(existing);
		if (existing === css) return;
		if (!isExistingWeak) return warnNameConflict(css, "first");`,
  ],
  [
    'import { a as warnOnceDev, i as warn, n as isSelector, o as isDevEnv,',
    'import { warnNameConflict, a as warnOnceDev, i as warn, n as isSelector, o as isDevEnv,',
  ],
  [
    'const existingIsStrong = registry.injectedCounterStyles.get(name);',
    'const css = formatCounterStyleRule(name, descriptors);\n\t\tconst existingIsStrong = registry.injectedCounterStyles.get(name);\n\t\tif (!isWeak && existingIsStrong && registry[name] !== css) warnNameConflict(css, "first");',
  ],
  [
    'registry.injectedCounterStyles.set(name, !isWeak);',
    'registry.injectedCounterStyles.set(name, !isWeak);\n\t\t\tregistry[name] = css;',
  ],
  [
    'const existingIsStrong = registry.injectedFunctions.get(cssName);',
    'const css = formatFunctionRule(name, definition);\n\t\tconst existingIsStrong = registry.injectedFunctions.get(cssName);\n\t\tif (!isWeak && existingIsStrong && registry[cssName] !== css) warnNameConflict(css, "first");',
  ],
  [
    'registry.injectedFunctions.set(cssName, !isWeak);',
    'registry.injectedFunctions.set(cssName, !isWeak);\n\t\t\tregistry[cssName] = css;',
  ],

  // In Server Components too, the first `@counter-style` with a name stays.
  [
    'const key = `__cs:${name}:${JSON.stringify(descriptors)}`;',
    'const key = `__cs:${name}`;',
  ],
  [
    'const key = `__cs:${options?.name ?? ""}:${serializedContent}`;',
    'const key = `__cs:${options?.name ?? `:${serializedContent}`}`;',
  ],
  // `useKeyframes()` skips a factory with equal deps in every render. Only the
  // browser did.
  [
    'if (isFactory && deps && opts?.name && clientState) {\n\t\tconst cached = clientState.factoryDeps',
    'const factoryDeps = (clientState ?? target.collector ?? target.cache).factoryDeps ??= new Map();\n\tif (deps && opts?.name) {\n\t\tconst cached = factoryDeps',
  ],
  [
    'if (!steps || Object.keys(steps).length === 0) return "";',
    'if (!steps || Object.keys(steps).length === 0) return "";\n\tif (deps && opts?.name) factoryDeps.set(opts.name, { deps, name: opts.name });',
  ],

  // The class of `tastyStatic()` styles that animate a local or configured
  // `@keyframes` depends on its steps. Two animations shared a class before.
  [
    'extractAnimationNamesFromStyles, u as hasLocalKeyframes, v as',
    'extractAnimationNamesFromStyles, f as replaceAnimationNames, u as hasLocalKeyframes, v as',
  ],
  [
    'function extractChunks(styles) {',
    'function extractChunks(styles, nameMap = new Map()) {',
  ],
  ['= extractChunks(styles);', '= extractChunks(styles, nameMap);'],
  ['= extractChunks(mergedStyles);', '= extractChunks(mergedStyles, nameMap);'],
  [
    'const className = generateClassName(cacheKey);\n\t\tconst selector',
    `const usedNames = new Set();
		for (const rule of renderResult.rules) replaceAnimationNames(rule.declarations, nameMap, usedNames);
		const animations = Array.from(usedNames, (name) => \`\${name}=\${nameMap.get(name)}\`).sort().join(",");
		const className = generateClassName(animations ? \`\${cacheKey}\\0kf:\${animations}\` : cacheKey);
		const selector`,
  ],

  // With the polyfill, a class and the name of keyframes depend on the functions
  // of the styles. Two components shared them before.
  [
    '\tif (reusable) {\n\t\tif (perStyles === void 0) {',
    `	const functions = styles["@function"];
	if (functions && isFunctionsPolyfillEnabled()) key += \`\\0fn:\${JSON.stringify(functions)}\`;
	if (reusable) {
		if (perStyles === void 0) {`,
  ],
  [
    'import { M as handlerInputs, T as getStyleHandlers, j as scanAnimationNames } from',
    'import { M as handlerInputs, T as getStyleHandlers, j as scanAnimationNames, q as isFunctionsPolyfillEnabled } from',
  ],
  [
    'function resolveKeyframesName(authored, steps) {\n\treturn `${authored}-${hashString(JSON.stringify(steps))}`;',
    `function resolveKeyframesName(authored, steps, styles) {
	const functions = styles["@function"];
	const key = functions && isFunctionsPolyfillEnabled() ? \`\\0fn:\${JSON.stringify(functions)}\` : "";
	return \`\${authored}-\${hashString(JSON.stringify(steps) + key)}\`;`,
  ],
  [
    'function resolveKeyframesNames(used) {',
    'function resolveKeyframesNames(used, styles) {',
  ],
  [
    'resolveKeyframesName(authored, steps));',
    'resolveKeyframesName(authored, steps, styles));',
  ],
  ['= resolveKeyframesNames(used);', '= resolveKeyframesNames(used, styles);'],
  [
    'resolveKeyframesNames(rscUsedKf)',
    'resolveKeyframesNames(rscUsedKf, styles)',
  ],
  ['resolveKeyframesNames(ssrKf)', 'resolveKeyframesNames(ssrKf, resolved)'],
  ['resolveKeyframesNames(usedKf)', 'resolveKeyframesNames(usedKf, resolved)'],

  // `@property` and `@font-face` go to the document: a browser reads neither from
  // a shadow root.
  [
    'const root = options?.root || document;\n\t\tconst registry = this.sheetManager.getRegistry(root);\n\t\tconst userDefinition',
    'const root = document;\n\t\tconst registry = this.sheetManager.getRegistry(root);\n\t\tconst userDefinition',
  ],
  [
    'const root = options?.root || document;\n\t\tconst registry = this.sheetManager.getRegistry(root);\n\t\tconst hash',
    'const root = document;\n\t\tconst registry = this.sheetManager.getRegistry(root);\n\t\tconst hash',
  ],
  [
    'const resolver = registry.propertyTypeResolver;',
    'registry = this.sheetManager.getRegistry(document);\n\t\tconst resolver = registry.propertyTypeResolver;',
  ],

  // A collector has one rule for a property, by its CSS name: the configured
  // one, else the first, as in the browser. 3.27.1 wrote one for each key, and
  // the last one won. tenphi/tasty#602.
  [
    'collectProperty(name, css) {',
    'collectProperty(name, css) {\n\t\tname = css.split(" ", 2)[1];',
  ],

  // The server and `tastyStatic()` write the `@property` rules that the browser
  // writes: also for the types that configured tokens and global styles show,
  // and in Server Components. The definitions of a style come before the types.
  // tenphi/tasty#604.
  [
    '// src/properties/property-type-resolver.ts\n',
    `export function inferProperties(resolver, rules, isDefined, define) {
	for (const { declarations } of rules) if (declarations) resolver.scanDeclarations(declarations, isDefined, (name, syntax, initialValue) => define(name, \`@property \${name} { syntax: "\${syntax}"; inherits: true; initial-value: \${initialValue}; }\`));
}
export function renderConfiguredRules(renderStyles, tokens, globalStyles) {
	return Object.entries({ ":root": tokens ?? {}, ...globalStyles }).flatMap(([selector, styles]) => renderStyles(styles, selector));
}
`,
  ],
  [
    'import { warnNameConflict } from "./shared-utils-1IjbL3_W.js";\n',
    `import { warnNameConflict } from "./shared-utils-1IjbL3_W.js";
import { w as PropertyTypeResolver, inferProperties, renderConfiguredRules } from "./css-definitions-BMemXTAo.js";
`,
  ],
  [
    'const tokenStyles = getGlobalConfigTokens();',
    'const tokenStyles = getGlobalConfigTokens();\n\t\tthis.collectTypes(renderConfiguredRules(renderStyles, tokenStyles, getGlobalStyles()));',
  ],
  [
    'collectProperty(name, css) {',
    `propertyTypeResolver = new PropertyTypeResolver();
	collectTypes(rules) {
		if (getRuntimeConfigState()?.autoPropertyTypes === false) return;
		inferProperties(this.propertyTypeResolver, rules, (name) => this.propertyRules.has(name), (name, css) => this.collectProperty(name, css, true));
	}
	collectProperty(name, css) {`,
  ],
  [
    'scanAndEmitAutoProperties(rules, styles, (name, css) => {\n\t\tcollector.collectProperty(`__auto:${name}`, css);\n\t});',
    'collector.collectTypes(rules);',
  ],
  // In Server Components, a rule comes before the first class that needs it.
  [
    '// src/ssr/collect-auto-properties.ts\n',
    `import { inferProperties, renderConfiguredRules } from "./css-definitions-BMemXTAo.js";
function getTypesRSC(rscCache) {
	if (!rscCache.types) {
		const types = rscCache.types = { rules: new Map(), inferred: new Set(), configured: new Set(getEffectivePropertiesByName().keys()), resolver: new PropertyTypeResolver() };
		inferProperties(types.resolver, renderConfiguredRules(renderStyles, getGlobalConfigTokens(), getGlobalStyles()), (name) => types.configured.has(name), (name) => types.configured.add(name));
	}
	return rscCache.types;
}
function takePropertyRSC(rscCache, name) {
	const key = \`__property:\${name}\`;
	if (rscCache.emittedKeys.has(key)) return [];
	rscCache.emittedKeys.add(key);
	return [getTypesRSC(rscCache).rules.get(name)];
}
function takeTypesRSC(rscCache, rules) {
	if (getConfig().autoPropertyTypes === false) return [];
	const types = getTypesRSC(rscCache);
	const names = new Set();
	inferProperties(types.resolver, rules, (name) => {
		if (types.rules.has(name)) names.add(name);
		return types.rules.has(name) || types.configured.has(name);
	}, (name, css) => {
		types.rules.set(name, css);
		types.inferred.add(name);
		names.add(name);
	});
	return [...names].flatMap((name) => takePropertyRSC(rscCache, name));
}
`,
  ],
  [
    'const css = formatRules(rules, className);\n\t\t\tif (css) cssParts.push(css);',
    'const css = formatRules(rules, className);\n\t\t\tcssParts.push(...takeTypesRSC(rscCache, rules));\n\t\t\tif (css) cssParts.push(css);',
  ],
  [
    'rscCache.internalsEmitted = true;\n',
    `for (const [token, definition] of Object.entries(extractLocalProperties(styles) ?? {})) {
		const css = formatPropertyCSS(token, definition);
		const name = css.split(" ", 2)[1];
		const { rules, inferred } = getTypesRSC(rscCache);
		if (css && inferred.delete(name)) rscCache.emittedKeys.delete(\`__property:\${name}\`), rules.delete(name);
		if (css && !rules.has(name)) rules.set(name, css);
	}
`,
  ],
  [
    'const key = `__prop:${token}`;\n\t\tif (!rscCache.emittedKeys.has(key)) {\n\t\t\trscCache.emittedKeys.add(key);\n\t\t\tconst css = formatPropertyCSS(token, definition);\n\t\t\tif (css) parts.push(css);\n\t\t}',
    'const css = formatPropertyCSS(token, definition);\n\t\tif (css) parts.push(...takePropertyRSC(rscCache, css.split(" ", 2)[1]));',
  ],
  // A definition wins over a type that a value showed before it.
  [
    'collectProperty(name, css) {\n\t\tname = css.split(" ", 2)[1];',
    `collectProperty(name, css, isInferred) {
		name = css.split(" ", 2)[1];
		const inferred = this.inferredProperties ??= new Set();
		if (isInferred && !this.propertyRules.has(name)) inferred.add(name);
		else if (!isInferred && inferred.delete(name)) {
			this.propertyRules.set(name, css);
			this.flushedPropertyKeys.delete(name);
		}`,
  ],
  [
    'syntax,\n\t\t\t\t\tinherits: true,\n\t\t\t\t\tinitialValue,\n\t\t\t\t\troot',
    'syntax,\n\t\t\t\t\tinherits: true,\n\t\t\t\t\tinitialValue,\n\t\t\t\t\troot,\n\t\t\t\t\tisInferred: true',
  ],
  [
    'this.insertPropertyRule(registry, root, cssName, definition, name);',
    'this.insertPropertyRule(registry, root, cssName, definition, name, options?.isInferred);',
  ],
  [
    'insertPropertyRule(registry, root, cssName, definition, cacheKey) {\n\t\tif (registry.injectedProperties.has(cssName)) return;',
    `insertPropertyRule(registry, root, cssName, definition, cacheKey, isInferred) {
		const inferred = registry.inferredProperties ??= new Map();
		if (registry.injectedProperties.has(cssName) && (isInferred || !inferred.has(cssName))) return;
		if (inferred.has(cssName)) this.sheetManager.deleteGlobalRule(registry, inferred.get(cssName));
		inferred.delete(cssName);
		if (isInferred) inferred.set(cssName, \`property:\${cacheKey}\`);`,
  ],
  // `tastyStatic()` took no types from the tokens and the global styles, and
  // from keyframes only the local ones, animated or not, after the values.
  [
    '// src/zero/extractor.ts\n',
    'import { inferProperties, renderConfiguredRules } from "./css-definitions-BMemXTAo.js";\n',
  ],
  [
    'extractConfigProperties(config.normalized.properties)',
    'extractConfigProperties(config.normalized.properties, config)',
  ],
  [
    '?.normalized.properties ?? {}) {',
    '?.normalized.properties ?? {}, config) {',
  ],
  [
    '\t\t\tname: cssName,\n\t\t\tcss\n\t\t});\n\t}\n\treturn results;',
    `			name: cssName,
			css
		});
	}
	if (config && config.source.autoPropertyTypes !== false) {
		const { tokens, globalStyles } = config.normalized;
		inferProperties(new PropertyTypeResolver(), renderConfiguredRules(renderStyles, tokens, globalStyles), (name) => results.some((rule) => rule.name === name), (name, css) => results.push({ name, css }));
	}
	return results;`,
  ],
  [
    'autoPropertyTypes: sourceConfig.autoPropertyTypes,',
    'autoPropertyTypes: sourceConfig.autoPropertyTypes,\n\t\tkeyframes: config.normalized.keyframes,',
  ],
  [
    'registered.has(name);\n\tconst chunkMap = ',
    `registered.has(name);
	const keyframes = { ...options?.keyframes, ...extractLocalKeyframes(styles) };
	for (const name of extractAnimationNamesFromStyles(styles)) if (keyframes[name]) scanKeyframeSteps(keyframes[name], resolver, isPropertyDefined, registerProperty);
	const chunkMap = `,
  ],
  [
    'if (localKf) for (const steps of Object.values(localKf)) scanKeyframeSteps(steps, resolver, isPropertyDefined, registerProperty);',
    '',
  ],
  // Compiled code has no id for its CSS: with the selector as the id, the page
  // kept only the first of two calls with one selector.
  ['[t.stringLiteral(id), t.stringLiteral(css)]', '[t.stringLiteral(css)]'],
  // A style that can reset another one is in its chunk, and next to `all` or
  // `grid` everything is in one. In two chunks, the first class on the page lost.
  // The class of a sub-element depends on the order of its styles, as its CSS.
  // tenphi/tasty#601.
  [
    '\t"shadow",\n\t"fade"\n];',
    '\t"shadow",\n\t"boxShadow",\n\t"fade",\n\t"mask"\n];',
  ],
  ['\t"wordBreak",\n\t"wordWrap",\n', '\t"wordBreak",\n'],
  [
    '\t...LOGICAL_SIZE_HANDLER_STYLES,\n\t"flexBasis",',
    '\t...LOGICAL_SIZE_HANDLER_STYLES,\n\t"logical",\n\t"minLogical",\n\t"maxLogical",\n\t"flexBasis",',
  ],
  [
    '\t"textOverflow",\n\t"overflow",\n\t"whiteSpace",\n\t"flow",\n\t"gap",\n\t"rowGap",\n\t"columnGap",\n',
    '\t"textOverflow",\n\t"lineClamp",\n\t"boxOrient",\n\t"overflow",\n\t"wordWrap",\n\t"whiteSpace",\n\t"textWrap",\n\t"flow",\n\t"flexDirection",\n\t"flexFlow",\n\t"flexWrap",\n\t"gridAutoFlow",\n\t"gap",\n\t"rowGap",\n\t"columnGap",\n\t"gridGap",\n\t"gridRowGap",\n\t"gridColumnGap",\n',
  ],
  ['\t"gridAreas",\n\t"gridAutoFlow",\n', '\t"gridAreas",\n'],
  [
    '\t"left",\n\t...LOGICAL_SCROLL_MARGIN_STYLES,',
    '\t"left",\n\t"scrollMargin",\n\t"scrollPadding",\n\t...LOGICAL_SCROLL_MARGIN_STYLES,',
  ],
  [
    'function assignStyleChunk(styleName, chunk) {',
    String.raw`function dropVendorPrefix(name) {
	return name.replace(/^-\w+-/, "").replace(/-(\w)/g, (_, letter) => letter.toUpperCase());
}
function dropLastWord(name) {
	return name.replace(/[A-Z]?[^A-Z]*$/, "");
}
function getStyleChunk(name) {
	let chunk = STYLE_TO_CHUNK.get(name);
	let start = dropVendorPrefix(name);
	while (!chunk && start) {
		chunk = STYLE_TO_CHUNK.get(start);
		start = dropLastWord(start);
	}
	STYLE_TO_CHUNK.set(name, chunk ??= CHUNK_NAMES.MISC);
	return chunk;
}
function assignStyleChunk(styleName, chunk) {`,
  ],
  [
    'STYLE_TO_CHUNK.get(key) ?? CHUNK_NAMES.MISC;',
    'styles.all || styles.grid ? CHUNK_NAMES.MISC : getStyleChunk(key);',
  ],
  [
    'for (const key of Object.keys(obj).sort()) if (obj[key] !== void 0) {',
    'for (const key of Object.keys(obj)) if (obj[key] !== void 0) {',
  ],
  // In a chunk, a style wins over the one that its name starts with, in every
  // state: its rules come later, and don't merge into one before the others. So
  // does a logical style over the physical ones, except for sizes: `width` wins
  // over `inlineSize`, also in a sub-element. A plain CSS property also wins
  // over a style of Tasty that writes it, which no corpus has.
  [
    '\treturn queue;\n}',
    `	for (const queued of queue) Object.assign(queued, { level: 0, rules: [] });
	const sorted = [];
	const visit = (queued) => {
		if (queued.shorthands) return;
		queued.shorthands = [];
		for (const own of queued.handler.handles) {
			if (styles[own] === void 0 || /^[$#]/.test(own)) continue;
			let name = dropVendorPrefix(own);
			const names = [];
			while (name !== "all") names.push(name = dropLastWord(name) || "all");
			const axis = /^(block|inline)([A-Z].*)/.exec(own);
			if (/^(min|max)?(width|height)$/i.test(own)) names.push("inlineSize", "minInlineSize", "maxInlineSize", "blockSize", "minBlockSize", "maxBlockSize");
			else if (axis) {
				const base = axis[2][0].toLowerCase() + axis[2].slice(1);
				names.push(base, ...["Top", "Right", "Bottom", "Left"].map((side) => base === "inset" ? side.toLowerCase() : base + side));
			}
			for (const name of names) {
				const shorthand = styles[name] !== void 0 && queue.find(({ handler }) => handler.handles.includes(name));
				if (!shorthand || shorthand === queued) continue;
				visit(shorthand);
				queued.shorthands.push(shorthand.rules);
				shorthand.level ||= 1;
				queued.level = Math.max(queued.level, shorthand.level + 1);
			}
		}
		sorted.push(queued);
	};
	queue.forEach(visit);
	return sorted;
}`,
  ],
  [
    '\tfor (const { handler, inputs, styleMap, stateMaps } of handlerQueue) {\n',
    '\tconst family = -1 - allRules.length;\n\tfor (const { handler, inputs, styleMap, stateMaps, level, rules } of handlerQueue) {\n',
  ],
  [
    '\t\tconst source = allRules.length;\n',
    '\t\tconst source = level ? family : allRules.length;\n',
  ],
  [
    `			if (hasFloors) for (const cssRule of cssRules) {
				cssRule.floors = rule.floors;
				cssRule.source = source;
			}
			allRules.push(...cssRules);
		}
	}
`,
    `			if (level || hasFloors) for (const cssRule of cssRules) {
				cssRule.floors = rule.floors - (level * 2 + (cssRule.startingStyle ? 1 : 0)) * 1e3;
				cssRule.source = source;
				rules.push([rule.condition, cssRule]);
			}
			allRules.push(...cssRules);
		}
	}
	for (const { shorthands, rules } of handlerQueue) {
		const outerRules = shorthands.flat();
		if (!outerRules.some(([outer, { order }]) => rules.some(([inner, rule]) => order > rule.order && simplifyCondition(and(outer, inner)).kind !== "false"))) continue;
		const after = Math.max(...outerRules.map(([, { order }]) => order));
		for (const [, rule] of rules) rule.order += after;
	}
`,
  ],
  [
    '\t\t\torder: rule.order\n\t\t};',
    '\t\t\torder: rule.order + (group.startingStyle ? 1e6 : 0)\n\t\t};',
  ],
  [
    'const normal = [];\n\tconst starting = [];\n\tfor (const rule of allRules) (rule.startingStyle ? starting : normal).push(rule);\n\tconst rules = assignLayers(dropRepeatedRules(stableSortByOrder(normal))).concat(assignLayers(dropRepeatedRules(stableSortByOrder(starting))));',
    'const rules = assignLayers(dropRepeatedRules(stableSortByOrder(allRules)));',
  ],
  [
    'join("|||") : rule.selector}|${rule.rootPrefix || ""}`;',
    'join("|||") : rule.selector}|${rule.rootPrefix || ""}|${rule.startingStyle || ""}`;',
  ],
  [
    '|${rule.declarations}|${rule.atRules?.join("|") ?? ""}|${rule.rootPrefix || ""}`;',
    '|${rule.declarations}|${rule.atRules?.join("|") ?? ""}|${rule.rootPrefix || ""}|${rule.startingStyle || ""}`;',
  ],
  ['if (floors && rule.source !== void 0) {', 'if (rule.source !== void 0) {'],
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

  // A class name is a hash of the styles with their state keys, and compiled
  // code has these keys too. Write both as 3.27.1 does, to compare them. In
  // compiled code, a key with an object names a style, not a state.
  [
    'result += `${JSON.stringify(key)}:${stringifyValue(obj[key])}`;',
    'result += `${JSON.stringify(key === "_" ? "" : key === "__" ? "_" : key)}:${stringifyValue(obj[key])}`;',
  ],
  [
    'const properties = Object.entries(value).map(([key, val]) => t.',
    'const properties = Object.entries(value).map(([key, val]) => [val?.constructor === Object ? key : key === "_" ? "" : key === "__" ? "_" : key, val]).map(([key, val]) => t.',
  ],
  // The scenarios keep the keys of Tasty 3 on both sides, which gives a warning.
  ['warnOnceInDevBuild("old-default-state"', 'void ("old-default-state"'],
  // The scenarios compile several files into one CSS file, without a bundler that
  // could lose rules. 3.27.1 has no warning about it.
  ['if (injectImport) warnAboutEarlyRead(this, entry);', ''],
];
