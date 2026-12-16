import { GUEST_THEME_KEY, THEME_COOKIE } from "./theme";
import { FONT_SCALE_PROPERTY, FONT_SCALE_STORAGE_KEY } from "./viewer-preferences";

/**
 * The theme + base font size applied before first paint (`cacheable-public-surface.md` §7.3). It is
 * a static string, so it is identical in every cached artifact; a client island would flash the
 * wrong theme, and putting the value in the shell would destroy cacheability. The cookie (theme)
 * and the localStorage mirror (font size) are what the script reads.
 *
 * `"system"` (a stored member preference) is resolved here through `prefers-color-scheme`, so the
 * class list only ever carries `dark` or nothing. The `dangerouslySetInnerHTML` payload is a
 * constant, never interpolated with user input, so there is no injection surface.
 */
export const THEME_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=([^;]*)/);var t=m?decodeURIComponent(m[1]):null;if(t!=="light"&&t!=="dark"&&t!=="system"){t=null;}if(!t){try{t=localStorage.getItem("${GUEST_THEME_KEY}");}catch(e){}}if(t!=="light"&&t!=="dark"&&t!=="system"){t="dark";}if(t==="system"){try{t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}catch(e){t="dark";}}if(t==="dark"){document.documentElement.classList.add("dark");}try{var f=localStorage.getItem("${FONT_SCALE_STORAGE_KEY}");if(f){document.documentElement.style.setProperty("${FONT_SCALE_PROPERTY}",f);}}catch(e){}}catch(e){}})();`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />;
}
