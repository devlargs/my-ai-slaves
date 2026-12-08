import { shell } from "electron";
import { isExternalUrl } from "./app-url";

/** Opens a link in the system's browser (or mail app); anything else (file:, custom schemes) is ignored. */
export function openExternal(url: string): void {
  if (isExternalUrl(url)) void shell.openExternal(url);
}
