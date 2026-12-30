import type { LanguageRegistration, ThemedToken } from 'shiki/core';
import { createHighlighterCoreSync } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import tsx from 'shiki/langs/tsx.mjs';
import typescript from 'shiki/langs/typescript.mjs';
import tastyGrammar from './tasty.tmLanguage.json';
import { tastyCodeTheme } from './shiki-theme';

const tastyLang = {
  ...tastyGrammar,
  name: 'tasty',
  injectTo: ['source.tsx', 'source.ts'],
} as unknown as LanguageRegistration;

const highlighter = createHighlighterCoreSync({
  themes: [tastyCodeTheme],
  langs: [tsx, typescript, tastyLang],
  engine: createJavaScriptRegexEngine(),
});

export function tokenizeCode(code: string, lang: 'tsx' | 'typescript') {
  try {
    return highlighter.codeToTokens(code, { lang, theme: 'tasty-code' });
  } catch {
    return { tokens: [] as ThemedToken[][] };
  }
}
