import { GUEST_THEME_KEY, THEME_COOKIE } from "./theme";

/**
 * The theme applied before first paint (`cacheable-public-surface.md` §7.3). It is a static string,
 * so it is identical in every cached artifact; a client island would flash the wrong theme, and
 * putting the value in the shell would destroy cacheability. The cookie is what the script reads.
 *
 * The `dangerouslySetInnerHTML` payload is a constant, never interpolated — there is no user input
 * on this path, so there is no injection surface.
 */
export const THEME_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=([^;]*)/);var t=m?decodeURIComponent(m[1]):null;if(t!=="light"&&t!=="dark"){t=null;}if(!t){try{t=localStorage.getItem("${GUEST_THEME_KEY}");}catch(e){}}if(t!=="light"&&t!=="dark"){t="dark";}if(t==="dark"){document.documentElement.classList.add("dark");}}catch(e){}})();`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />;
}
