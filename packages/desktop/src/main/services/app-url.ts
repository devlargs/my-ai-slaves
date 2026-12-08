// Pure URL checks for the main process (no electron import, so tests can load it).

/** True for the app's own page: http on localhost / 127.0.0.1 at the server's port. */
export function isAppUrl(url: string, port: number): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "http:" && (u.host === `localhost:${port}` || u.host === `127.0.0.1:${port}`);
  } catch {
    return false;
  }
}

/** Only web and mail links may leave the app for the system's browser or mail app. */
export function isExternalUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:" || protocol === "mailto:";
  } catch {
    return false;
  }
}
