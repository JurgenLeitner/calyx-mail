/**
 * Local storage monitoring and cleanup. See STORAGE.md.
 *
 * Calyx never stores mailbox data itself. Everything measured here is either
 * Chromium engine data for the Proton web page (cache, cookies, local storage,
 * IndexedDB) or small app files (preferences, logs).
 *
 * Chromium cannot enforce one hard cap across all storage types, so the
 * allowance is a *managed soft limit*: the HTTP cache is capped at startup via
 * --disk-cache-size, caches are cleaned automatically when the total goes over
 * the allowance, and the user is told if it still cannot be met.
 */

import fs from "node:fs";
import path from "node:path";
import type {Session, WebContents} from "electron";

import type {StorageBreakdown, StorageClearKind, StorageReport} from "../shared/ipc.js";
import {httpCacheBudgetMB, type Prefs} from "../shared/prefs.js";
import {createLogger} from "./logger.js";

const log = createLogger("storage");
const MB = 1024 * 1024;

const ENGINE_CACHE_DIRS = ["GPUCache", "DawnGraphiteCache", "DawnWebGPUCache", "GrShaderCache", "ShaderCache", "Code Cache"];
const PENDING_FILE = "pending-cleanup.json";

const emptyBreakdown = (): StorageBreakdown => ({
    httpCache: 0,
    codeCache: 0,
    gpuCache: 0,
    siteDataIndexedDb: 0,
    siteDataLocalStorage: 0,
    siteDataSessionStorage: 0,
    siteDataCookies: 0,
    serviceWorker: 0,
    temp: 0,
    previewTemp: 0,
    logs: 0,
    crashReports: 0,
    preferences: 0,
    other: 0,
});

/** Map a path (relative to the data dir, split into segments) to a category. Exported for tests. */
export const classify = (segments: string[]): keyof StorageBreakdown => {
    const has = (s: string) => segments.includes(s);
    const last = segments[segments.length - 1] ?? "";
    if (has("Crashpad") || has("crashDumps")) return "crashReports";
    if (segments[0] === "Preview Temp") return "previewTemp";
    if (has("logs")) return "logs";
    if (segments.length === 1 && last === "preferences.json") return "preferences";
    if (has("Cache") || has("Cache_Data")) return "httpCache";
    if (has("Code Cache")) return "codeCache";
    if (["GPUCache", "DawnGraphiteCache", "DawnWebGPUCache", "GrShaderCache", "ShaderCache", "Shared Dictionary"].some(has)) return "gpuCache";
    if (has("IndexedDB")) return "siteDataIndexedDb";
    if (has("Local Storage")) return "siteDataLocalStorage";
    if (has("Session Storage")) return "siteDataSessionStorage";
    if (/^Cookies(-journal)?$/.test(last)) return "siteDataCookies";
    if (has("Service Worker")) return "serviceWorker";
    if (has("blob_storage") || has("Temp") || last.endsWith(".tmp")) return "temp";
    return "other";
};

const walk = async (root: string, visit: (rel: string[], size: number) => void): Promise<void> => {
    const stack: string[] = [root];
    while (stack.length) {
        const dir = stack.pop()!;
        let entries: fs.Dirent[];
        try {
            entries = await fs.promises.readdir(dir, {withFileTypes: true});
        } catch {
            continue;
        }
        for (const entry of entries) {
            const full = path.join(dir, entry.name);
            if (entry.isSymbolicLink()) continue;
            if (entry.isDirectory()) {
                stack.push(full);
            } else if (entry.isFile()) {
                try {
                    const st = await fs.promises.stat(full);
                    visit(path.relative(root, full).split(path.sep), st.size);
                } catch {
                    /* file vanished */
                }
            }
        }
    }
};

export const dirSize = async (root: string): Promise<number> => {
    let total = 0;
    await walk(root, (_rel, size) => (total += size));
    return total;
};

const rmQuiet = (p: string): void => {
    try {
        fs.rmSync(p, {recursive: true, force: true, maxRetries: 2});
    } catch (e) {
        log.warn("could not remove", path.basename(p), (e as Error).message);
    }
};

/**
 * Runs before Chromium opens its directories (i.e. before app "ready").
 * - Always removes local crash dumps (they could contain process memory).
 * - Removes engine caches if a cleanup was scheduled in the previous session.
 */
export const runStartupCleanup = (dataDir: string): void => {
    // Chromium's paged-out blobs (decrypted downloads can land here briefly); never needed across runs.
    rmQuiet(path.join(dataDir, "Partitions", "proton", "blob_storage"));
    rmQuiet(path.join(dataDir, "blob_storage"));
    rmQuiet(path.join(dataDir, "Crashpad", "reports"));
    rmQuiet(path.join(dataDir, "Crashpad", "pending"));
    rmQuiet(path.join(dataDir, "Crashpad", "completed"));
    rmQuiet(path.join(dataDir, "crashDumps"));
    // Attachment-preview temporary files left by a crash or forced termination.
    rmQuiet(path.join(dataDir, "Preview Temp"));

    const marker = path.join(dataDir, PENDING_FILE);
    if (!fs.existsSync(marker)) return;
    for (const base of [dataDir, path.join(dataDir, "Partitions", "proton")]) {
        for (const d of ENGINE_CACHE_DIRS) rmQuiet(path.join(base, d));
        rmQuiet(path.join(base, "blob_storage"));
    }
    rmQuiet(marker);
    log.info("scheduled engine-cache cleanup completed");
};

const scheduleEngineCacheCleanup = (dataDir: string): void => {
    try {
        fs.writeFileSync(path.join(dataDir, PENDING_FILE), JSON.stringify({requestedAt: Date.now()}), "utf8");
    } catch (e) {
        log.warn("could not schedule cleanup", e);
    }
};

export interface StorageDeps {
    dataDir: string;
    installDir: string;
    protonSession: () => Session;
    shellSession: () => Session;
    protonContents: () => WebContents | null;
    prefs: () => Prefs;
    previews: () => {openViewers: number; inMemoryBytes: number};
    clearPreviews: () => void;
}

export class StorageManager {
    private installSizeCache: number | null = null;
    private lastReport: StorageReport | null = null;
    private timer: NodeJS.Timeout | null = null;
    private warnedThisSession = false;

    constructor(private readonly deps: StorageDeps) {}

    /** Count Proton encrypted-search databases (`ES:<userID>:DB`) by name only. */
    private async searchIndexCount(): Promise<number> {
        const wc = this.deps.protonContents();
        if (!wc || wc.isDestroyed()) return 0;
        try {
            const url = new URL(wc.getURL());
            if (url.hostname !== "mail.proton.me") return 0;
            const count = await wc.executeJavaScriptInIsolatedWorld(
                1001,
                [{code: "indexedDB.databases ? indexedDB.databases().then(d => d.filter(x => /^ES:.*:DB$/.test(x.name || '')).length) : 0"}],
                false,
            );
            return typeof count === "number" ? count : 0;
        } catch {
            return 0;
        }
    }

    async report(): Promise<StorageReport> {
        const {dataDir, installDir} = this.deps;
        const breakdown = emptyBreakdown();
        let total = 0;
        await walk(dataDir, (rel, size) => {
            breakdown[classify(rel)] += size;
            total += size;
        });
        if (this.installSizeCache === null) this.installSizeCache = await dirSize(installDir);
        const prefs = this.deps.prefs();
        const allowanceBytes = prefs.storage.allowanceMB * MB;
        const searchIndexDatabases = await this.searchIndexCount();
        this.lastReport = {
            measuredAt: Date.now(),
            dataDir,
            total,
            breakdown,
            allowanceBytes,
            httpCacheBudgetBytes: httpCacheBudgetMB(prefs.storage.allowanceMB) * MB,
            searchIndexPresent: searchIndexDatabases > 0,
            searchIndexDatabases,
            installSize: this.installSizeCache,
            installDir,
            overAllowance: total > allowanceBytes,
            previews: this.deps.previews(),
        };
        return this.lastReport;
    }

    async clear(kind: StorageClearKind): Promise<void> {
        const proton = this.deps.protonSession();
        const shellSession = this.deps.shellSession();
        switch (kind) {
            case "cache":
                await proton.clearCache();
                await shellSession.clearCache();
                await proton.clearCodeCaches({}).catch(() => undefined);
                await proton.clearStorageData({storages: ["shadercache", "cachestorage"]}).catch(() => undefined);
                break;
            case "temp":
                rmQuiet(path.join(this.deps.dataDir, "Crashpad", "reports"));
                rmQuiet(path.join(this.deps.dataDir, "Crashpad", "pending"));
                rmQuiet(path.join(this.deps.dataDir, "Crashpad", "completed"));
                // GPU/code caches are held open by Chromium; remove them on next start.
                scheduleEngineCacheCleanup(this.deps.dataDir);
                break;
            case "search":
                // Proton's optional message-content search index lives in mail.proton.me IndexedDB.
                await proton.clearStorageData({origin: "https://mail.proton.me", storages: ["indexdb"]});
                break;
            case "previews":
                this.deps.clearPreviews();
                break;
            case "logs":
                for (const f of ["calyx.log", "calyx.log.1"]) {
                    try {
                        fs.writeFileSync(path.join(this.deps.dataDir, "logs", f), "");
                    } catch {
                        /* ignore */
                    }
                }
                break;
        }
    }

    /**
     * Automatic management: if over the allowance, clear caches; if still over,
     * schedule engine-cache cleanup for next start and return a warning message.
     */
    async enforce(): Promise<string | null> {
        const prefs = this.deps.prefs();
        let r = await this.report();
        if (!r.overAllowance) return null;
        if (prefs.storage.autoCleanup) {
            log.info("over allowance; clearing caches");
            await this.clear("cache");
            r = await this.report();
            if (!r.overAllowance) return null;
            scheduleEngineCacheCleanup(this.deps.dataDir);
        }
        const used = Math.round(r.total / MB);
        const searchHint = r.searchIndexPresent
            ? " Proton's message-content search index is present and is likely the main contributor."
            : "";
        return `Calyx is using ${used} MB, above your ${prefs.storage.allowanceMB} MB storage allowance.${searchHint} Open Storage settings for details.`;
    }

    startMonitoring(onWarning: (message: string) => void): void {
        const tick = async () => {
            try {
                const warning = await this.enforce();
                if (warning && !this.warnedThisSession) {
                    this.warnedThisSession = true;
                    onWarning(warning);
                }
            } catch (e) {
                log.warn("storage monitor failed", e);
            }
        };
        setTimeout(tick, 45_000);
        this.timer = setInterval(tick, 15 * 60_000);
    }

    stop(): void {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
    }

    get last(): StorageReport | null {
        return this.lastReport;
    }
}
