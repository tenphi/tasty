import { checkInDevBuild, warnOnceInDevBuild } from './warnings';

/** Warns about a `$name` or `#name` key whose property CSS can't read. */
export function checkTokenKey(key: string): void {
  checkInDevBuild(() => {
    if (!/^[$#]/.test(key) || /^.(?:[\w\u0080-\uffff-]|\\.)+$/.test(key)) {
      return;
    }
    warnOnceInDevBuild(
      `token-key:${key}`,
      `The key "${key}" sets nothing: CSS can't read its name. ` +
        (/^[$#]{2}[\w-]+$/.test(key)
          ? `Write "${key.slice(1)}". Two signs stand for the name of a ` +
            'property in a value, such as `transition`.'
          : 'A name has letters, digits, "-" and "_".'),
    );
  });
}
