/** Tiny DOM helpers and the typed bridge to the main process. */

import type {AppAction, InvokeChannel} from "../shared/ipc.js";
import {setIcon, type IconName} from "./icons.js";

interface Bridge {
    invoke: (channel: InvokeChannel, ...args: unknown[]) => Promise<unknown>;
    on: (channel: string, listener: (payload: unknown) => void) => () => void;
}

declare global {
    interface Window {
        calyx: Bridge;
    }
}

export const bridge = (): Bridge => window.calyx;

export const invoke = <T>(channel: InvokeChannel, ...args: unknown[]): Promise<T> => bridge().invoke(channel, ...args) as Promise<T>;

export const action = (a: AppAction): Promise<void> => invoke<void>("app:action", a);

type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown> & {class?: string; on?: Partial<Record<keyof HTMLElementEventMap, (e: Event) => void>>; icon?: IconName};

export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null = null, ...children: Child[]): HTMLElementTagNameMap[K] => {
    const el = document.createElement(tag);
    if (props) {
        for (const [k, v] of Object.entries(props)) {
            if (v === undefined || v === null || v === false) continue;
            if (k === "class") el.className = String(v);
            else if (k === "on") {
                for (const [ev, fn] of Object.entries(v as Record<string, (e: Event) => void>)) el.addEventListener(ev, fn);
            } else if (k === "icon") {
                const span = document.createElement("span");
                span.className = "i";
                setIcon(span, v as IconName);
                el.append(span.firstElementChild ?? span);
            } else if (k === "style" && typeof v === "object") {
                for (const [prop, val] of Object.entries(v as Record<string, string>)) el.style.setProperty(prop, val);
            } else if (k in el && typeof v !== "string") {
                (el as unknown as Record<string, unknown>)[k] = v;
            } else {
                el.setAttribute(k, v === true ? "" : String(v));
            }
        }
    }
    for (const c of children) {
        if (c === null || c === undefined || c === false) continue;
        el.append(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return el;
};

export const formatBytes = (n: number): string => {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};
