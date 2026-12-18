/**
 * Preload for the trusted shell page (calyx://app) only.
 * The Proton page has no preload and no access to this bridge.
 *
 * Sandboxed preloads cannot import local modules, so the channel allow-lists
 * are duplicated from src/shared/ipc.ts (a unit test keeps them in sync).
 */

import {contextBridge, ipcRenderer, type IpcRendererEvent} from "electron";

const INVOKE = new Set([
    "prefs:get",
    "prefs:set",
    "app:info",
    "app:action",
    "storage:report",
    "storage:clear",
    "diag:network",
    "badge:set",
    "app:open-link",
    "app:licence",
    "shortcuts:status",
    "shortcuts:set",
]);
const EVENTS = new Set(["shell:state", "shell:theme", "shell:toast"]);

contextBridge.exposeInMainWorld("calyx", {
    invoke: (channel: string, ...args: unknown[]): Promise<unknown> => {
        if (!INVOKE.has(channel)) return Promise.reject(new Error("channel not allowed"));
        return ipcRenderer.invoke(channel, ...args);
    },
    on: (channel: string, listener: (payload: unknown) => void): (() => void) => {
        if (!EVENTS.has(channel)) throw new Error("channel not allowed");
        const wrapped = (_e: IpcRendererEvent, payload: unknown) => listener(payload);
        ipcRenderer.on(channel, wrapped);
        return () => ipcRenderer.removeListener(channel, wrapped);
    },
});
