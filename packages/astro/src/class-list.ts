/**
 * The start of the script that tells the browser which classes have CSS on the
 * page, so that an island doesn't write it again. It gives the list of the page.
 *
 * `<ClientRouter />` replaces the page and keeps `window`, so the list has to
 * end with its page. The script itself sees to that: the client entry loads with
 * the first island, which can be on a later page.
 */
export const CLASS_LIST =
  '(window.__TASTY__=window.__TASTY__||(document.addEventListener("astro:after-swap",()=>{window.__TASTY__=[]}),[]))';
