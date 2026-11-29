/**
 * What to call the machine the app runs on: "Mac" on macOS, "PC" on Windows, "computer" elsewhere.
 * The server passes `process.platform`; the web app passes what the browser reports (it runs on the
 * same machine, the server binds 127.0.0.1 only).
 */
export function localMachineName(platform: string): string {
  const p = platform.toLowerCase();
  // "darwin" contains "win", so macOS is checked first.
  if (p.includes("darwin") || p.includes("mac")) return "Mac";
  if (p.includes("win")) return "PC";
  return "computer";
}
