import { app, Menu, shell } from "electron";
import { appState, logFile } from "../app-context";
import { changeDataFolder } from "../services/data-folder";
import { checkForUpdatesFromMenu } from "../services/update-prompts";

export function setAppMenu(): void {
  const isMac = process.platform === "darwin";
  const dataItems: Electron.MenuItemConstructorOptions[] = [
    {
      label: "Open Data Folder",
      accelerator: "CmdOrCtrl+Shift+D",
      click: () => appState.dataDir && void shell.openPath(appState.dataDir),
    },
    {
      label: "Change Data Folder…",
      click: () => appState.dataDir && void changeDataFolder(appState.mainWindow, appState.dataDir),
    },
    { label: "Open Server Log", click: () => void shell.openPath(logFile()) },
  ];
  const updateItem: Electron.MenuItemConstructorOptions = {
    label: "Check for Updates…",
    click: () => void checkForUpdatesFromMenu(),
  };
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: "about" },
              updateItem,
              { type: "separator" },
              { role: "services" },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ] as Electron.MenuItemConstructorOptions[],
          },
        ]
      : []),
    {
      label: "File",
      submenu: [...dataItems, ...(isMac ? [] : [{ type: "separator" as const }, updateItem, { type: "separator" as const }, { role: "quit" as const }])],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
