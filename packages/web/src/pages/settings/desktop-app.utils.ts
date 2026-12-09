import type { DataFolderUsage, DesktopUpdateState } from "@my-ai-slaves/shared";

// ── Desktop app ─────────────────────────────────────────────────────────────

type DataItem = DataFolderUsage["items"][number];

/** The five biggest non-empty top-level items (the server lists them biggest first). */
export function topDataItems(usage: DataFolderUsage | undefined): DataItem[] {
  return usage?.items.filter((i) => i.bytes > 0).slice(0, 5) ?? [];
}

/** An item's bar width as a share of the whole folder (at least 2%). */
export function usageBarWidth(bytes: number, total: number | undefined): string {
  return `${Math.max(2, Math.round((bytes / Math.max(1, total ?? 1)) * 100))}%`;
}

/** Downloading or installing: no other update action until it's done. */
export function updateInProgress(status: DesktopUpdateState["status"]): boolean {
  return status === "downloading" || status === "installing";
}

/** The line under the app's version: what the updater is doing or found. */
export function updateLine(
  checking: boolean,
  status: DesktopUpdateState["status"],
  update: DesktopUpdateState | null,
  checked: string,
): string {
  if (checking) return "Checking for updates…";
  switch (status) {
    case "latest":
      return `This is the latest version${checked ? ` (${checked})` : ""}.`;
    case "available":
      return update?.rosetta
        ? `The Apple Silicon build of version ${update.newVersion} is ready to install.`
        : `Version ${update?.newVersion} is available.`;
    case "manual":
      return `Version ${update?.newVersion} is available, but has no checksum to verify it, so it can't install from the app.`;
    case "downloading":
      return `Downloading ${update?.newVersion}… ${update?.percent ?? 0}%`;
    case "installing":
      return "Installing; the app restarts in a moment.";
    case "error":
      return update?.error ?? "The last check failed.";
    default:
      return "Checks on launch and every 6 hours.";
  }
}
