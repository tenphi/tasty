import { statSync } from 'node:fs';

/** A file's modification stamp, or `'missing'` when it does not exist. */
export function version(filename: string): string {
  try {
    const stat = statSync(filename);
    return `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
  } catch {
    return 'missing';
  }
}

/** The stamps of a program's files, and when they were last compared. */
export interface FileStamps {
  versions: Map<string, string>;
  checkedAt: number;
}

/** How long other files' stamps are trusted between two comparisons. */
export const RECHECK_MS = 1000;

/**
 * The files whose stamps changed. Comparing them all costs a `stat` per file
 * in the program, node_modules included: 18,000 in a large app, which made it
 * most of the cost of linting a file. So other files are compared at most
 * once a second, and a change to one shows up within that second. The linted
 * file is compared every time, so saving or checking it out is seen at once.
 */
export function changedFiles(stamps: FileStamps, filename: string): string[] {
  const now = Date.now();
  if (now - stamps.checkedAt < RECHECK_MS) {
    const previous = stamps.versions.get(filename);
    return previous !== undefined && version(filename) !== previous
      ? [filename]
      : [];
  }
  stamps.checkedAt = now;
  return [...stamps.versions]
    .filter(([file, stamp]) => version(file) !== stamp)
    .map(([file]) => file);
}
