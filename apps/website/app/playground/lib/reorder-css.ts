import { CSS_TEXT } from './prettify-css';

export interface CssSections {
  elements: string;
  tokens: string;
  utility: string;
}

/** Definitions that rules use by name. */
const UTILITY = /^@(property|keyframes|counter-style|font-face|function)\b/;
/** The types that Tasty infers, one or many in a layer. */
const INFERRED = /^(@layer[^{;]*?)\s*\{\s*(@property\b[^]*)\}$/;
/** A brace, or what can have one that is not of a rule. */
const PIECE = new RegExp(`${CSS_TEXT}|[{}]`, 'gi');

/**
 * Split generated CSS into three categories:
 * - elements: component class rules (.t0, .t1, …)
 * - tokens: :root and body declarations (design tokens)
 * - utility: @property, @keyframes and other definitions
 *
 * Elements and utility come newest first, so a user editing the example sees
 * their fresh styles at the top of the panel, not under those of the config and
 * HMR leftovers.
 */
export function splitCSS(css: string): CssSections {
  const elements: string[] = [];
  const tokens: string[] = [];
  const utility: string[] = [];
  const inferred = new Map<string, string[]>();
  let newestInferred = 0;

  for (const block of splitBlocks(css)) {
    const [, layer, types] = INFERRED.exec(block) ?? [];

    if (types) {
      // The server writes one block for a layer, the browser one for each type.
      inferred.set(layer, [
        ...(inferred.get(layer) ?? []),
        ...splitBlocks(types),
      ]);
      newestInferred = utility.length;
    } else if (UTILITY.test(block)) {
      utility.push(block);
    } else if (
      block.startsWith(':root') ||
      block.startsWith('body') ||
      block.startsWith('html') ||
      (block.startsWith('@media') && /\s:root[\s:{[)]/m.test(block))
    ) {
      tokens.push(block);
    } else {
      elements.push(block);
    }
  }

  const layers = Array.from(
    inferred,
    ([layer, types]) => `${layer} {\n  ${types.reverse().join('\n  ')}\n}`,
  );
  utility.splice(newestInferred, 0, ...layers);

  return {
    elements: elements.reverse().join('\n'),
    tokens: tokens.join('\n'),
    utility: utility.reverse().join('\n'),
  };
}

function splitBlocks(css: string): string[] {
  const blocks: string[] = [];
  let depth = 0;
  let start = 0;

  for (const { 0: piece, index } of css.matchAll(PIECE)) {
    if (piece === '{') depth++;
    if (piece === '}' && --depth === 0) {
      blocks.push(css.slice(start, index + 1).trim());
      start = index + 1;
    }
  }

  const rest = css.slice(start).trim();

  return rest ? [...blocks, rest] : blocks;
}
