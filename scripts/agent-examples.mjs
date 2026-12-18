import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Read the examples from the same guides in a checkout or a packed install. */
export function agentExamples(root, page, languages = ['js', 'tsx']) {
  const source = readFileSync(join(root, 'docs', 'agent', page), 'utf8');
  return [...source.matchAll(/^```(\w+)\r?\n([\s\S]*?)^```/gm)]
    .filter((match) => languages.includes(match[1]))
    .map((match) => match[2]);
}
