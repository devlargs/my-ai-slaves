/** Opens a link in the browser (the desktop app hands it to the system browser). */
export function openUrl(url: string): void {
  window.open(url, "_blank", "noopener,noreferrer");
}
