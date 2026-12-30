import { checkInDevBuild, warnOnceInDevBuild } from './warnings';

/** Warns about a `$name` or `#name` key whose property CSS can't read. */
export function checkTokenKey(key: string): void {
  checkInDevBuild(() => {
    // Another key, or a name with only what CSS takes.
    if (/^(?![$#])|^.([\w\u0080-\uffff-]|\\.)+$/.test(key)) return;

    warnOnceInDevBuild(
      `token-key:${key}`,
      `The key "${key}" sets nothing: CSS can't read its name. ` +
        (/^[$#]{2}[\w-]+$/.test(key)
          ? `Write "${key.slice(1)}".`
          : 'Use letters, digits, "-" and "_".'),
    );
  });
}
