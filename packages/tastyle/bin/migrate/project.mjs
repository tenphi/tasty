/** The files that `tastyle migrate` works on: those that git knows. */
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TextDecoder } from 'node:util';

/** History, and what a tool writes from other files. */
const SKIPPED =
  /(^|\/)(CHANGELOG[^/]*|package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|harnesspm\.lock\.json|\.pnp\.[^/]+)$|(^|\/)\.yarn\/|\.min\.[^/]+$|\.(map|tsbuildinfo)$/i;
const MAX_SIZE = 2_000_000;

/** Why the command cannot run in a folder. */
export class ProjectError extends Error {}

/**
 * @param {string} folder
 * @returns {{
 *   root: string,
 *   paths: string[],
 *   large: string[],
 *   repositories: string[],
 *   uncommitted: string[],
 * }} `paths` are from `root`, the root of the repository. `large` are those of
 *   files that are too big to read. `repositories` are other repositories inside
 *   of it, such as submodules.
 */
export function openProject(folder) {
  if (!lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) {
    throw new ProjectError(`${folder} is not a folder`);
  }
  const git = (...args) => {
    try {
      return execFileSync('git', args, {
        cwd: folder,
        encoding: 'utf8',
        maxBuffer: 1 << 30,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      const reason = error.stderr?.trim() || error.message;
      throw new ProjectError(
        `it needs a git repository, so that you can review and undo what it changes. In a folder without one, run git init and commit first. Git says: ${reason}`,
      );
    }
  };
  const root = git('rev-parse', '--show-toplevel').trim();
  const listed = git(
    'ls-files',
    '-coz',
    '--exclude-standard',
    '--full-name',
    '--',
    '.',
  );

  const paths = [];
  const large = [];
  const repositories = [];
  // A path with a merge conflict is listed once for each side.
  for (const path of new Set(listed.split('\0'))) {
    if (!path || SKIPPED.test(path)) continue;
    // A symlink is skipped: git lists the file it points to as well.
    const stat = lstatSync(join(root, path), { throwIfNoEntry: false });
    if (stat?.isDirectory()) repositories.push(path);
    else if (stat?.isFile()) (stat.size < MAX_SIZE ? paths : large).push(path);
  }

  // `tastyle migrate > report.txt` makes an empty file before this runs.
  const isEmpty = (path) =>
    lstatSync(join(root, path), { throwIfNoEntry: false })?.size === 0;
  const status = git('status', '--porcelain', '--ignore-submodules', '--', '.');
  const uncommitted = status
    .split('\n')
    .map((line) => ({ isNew: line.startsWith('??'), path: line.slice(3) }))
    .filter(({ isNew, path }) => path && !(isNew && isEmpty(path)))
    .map(({ path }) => path);
  return { root, paths, large, repositories, uncommitted };
}

/**
 * The text of a file, or null when it is not in UTF-8, such as an image. It
 * could not be written back as it was.
 */
export function readText(path) {
  const bytes = readFileSync(path);
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  } catch {
    return null;
  }
}
