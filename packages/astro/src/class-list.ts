/**
 * The script that tells the browser which classes have CSS on the page, so that
 * an island doesn't write it again.
 *
 * `<ClientRouter />` replaces the page and keeps `window`, so the list has to
 * end with its page. The script itself sees to that: the client entry loads with
 * the first island, which can be on a later page. The attribute makes the router
 * run the script also when the last page had the same classes.
 *
 * @param attributes - More attributes, each with a space before it
 */
export function createClassListScript(
  classNames: string[],
  attributes: string,
): string {
  const list = classNames.map((name) => `"${name}"`).join(',');
  return `<script data-astro-rerun${attributes}>(window.__TASTY__=window.__TASTY__||(document.addEventListener("astro:after-swap",()=>{window.__TASTY__=[]}),[])).push(${list})</script>`;
}
