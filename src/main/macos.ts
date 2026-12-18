// macOS conventions: an application menu (without it Cmd+C/V/X/A/Z, Cmd+Q and
// Cmd+H do nothing), and the menu-bar "template" icon.
import {Menu, nativeImage, type MenuItemConstructorOptions} from "electron";
import path from "node:path";

import {APP_NAME, RESOURCES_ROOT} from "./constants.js";

export interface MacMenuHandlers {
    about: () => void;
    settings: () => void;
    checkUpdates: () => void;
    reload: () => void;
    show: () => void;
}

export const installMacMenu = (h: MacMenuHandlers): void => {
    const template: MenuItemConstructorOptions[] = [
        {
            label: APP_NAME,
            submenu: [
                {label: `About ${APP_NAME}`, click: h.about},
                {label: "Check for Updates…", click: h.checkUpdates},
                {type: "separator"},
                // Cmd+, is handled by the window's own shortcut handler first; this is for the menu.
                {label: "Settings…", accelerator: "Cmd+,", click: h.settings},
                {type: "separator"},
                {role: "services"},
                {type: "separator"},
                {role: "hide"},
                {role: "hideOthers"},
                {role: "unhide"},
                {type: "separator"},
                {role: "quit"},
            ],
        },
        {role: "editMenu"},
        {
            label: "View",
            submenu: [{label: "Reload", accelerator: "Cmd+R", click: h.reload}, {type: "separator"}, {role: "togglefullscreen"}],
        },
        {
            role: "window",
            submenu: [{role: "minimize"}, {role: "zoom"}, {role: "close"}, {type: "separator"}, {label: `Show ${APP_NAME}`, click: h.show}, {role: "front"}],
        },
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
};

/** Monochrome menu-bar icon; macOS tints it for light/dark menu bars. */
export const macTrayImage = (): Electron.NativeImage => {
    const image = nativeImage.createFromPath(path.join(RESOURCES_ROOT, "icons", "trayTemplate.png"));
    image.setTemplateImage(true);
    return image;
};
