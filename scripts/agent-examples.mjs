import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Read the examples from the same guides in a checkout or a packed install. */
export function agentExamples(root, page, languages = ['js', 'tsx']) {
  return markdownExamples(join(root, 'docs', 'agent', page), languages);
}

export function markdownExamples(file, languages) {
  const source = readFileSync(file, 'utf8');
  return [...source.matchAll(/^```(\w+)\r?\n([\s\S]*?)^```/gm)]
    .filter((match) => languages.includes(match[1]))
    .map((match) => match[2]);
}
