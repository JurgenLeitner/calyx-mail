# Storage behaviour

Calyx behaves like webmail: **Proton is the only place your mail lives.**
Calyx itself stores no message, no attachment, no mailbox database and no index.

## Where data lives

| Build | Application data folder |
|---|---|
| Windows (installer) | `%APPDATA%\Calyx` |
| Windows (portable) | `Calyx-data\` next to the portable `.exe` |
| Linux | `~/.config/Calyx` |

Installation files (Windows ≈ 310 MB installed / 108 MB installer, mostly the
Chromium engine) are measured and reported separately and are **not** counted
towards the storage allowance. User downloads saved to your chosen folder are
never counted and are never stored inside the data folder.

## What is in the data folder

| Mechanism | Investigated behaviour | Calyx policy |
|---|---|---|
| Chromium HTTP cache (`Partitions/proton/Cache`) | Proton's JS/CSS/fonts/images. API responses with mail are `no-store`/private and encrypted end-to-end anyway. | Capped at startup with `--disk-cache-size` = 35 % of allowance (16–256 MB). Auto-cleared when over allowance. |
| Code cache (`Code Cache`) | Compiled JS for faster start, a few hundred KB. | Counted under engine caches; cleared with cache. |
| GPU / shader caches | ~10 MB by default. | **Disabled** (`--disable-gpu-shader-disk-cache`); residue cleared on demand at next start. |
| Cookies (`Network/Cookies`) | Proton session cookies (encrypted, see SECURITY.md). | Required; never auto-cleared. |
| Local Storage / Session Storage | Proton's persisted-session blob, UI flags. Small. | Required; never auto-cleared. |
| IndexedDB (`IndexedDB/https_mail.proton.me_0…`) | Proton keeps small app state here. **Proton's optional "Search message content" index (`ES:<user>:DB`) lives here and can grow to hundreds of MB.** It is off by default in Proton. | Reported separately; detected by database name; clearable. Calyx's "Allow a local content-search index" is **off by default** and you are warned if an index appears while it is off. |
| Service worker caches | Not used by Proton Mail at the time of writing (0 B measured). | Monitored; cleared with cache. |
| Temporary files / blob storage | Transient; attachment downloads stream to your chosen folder, not here. | Cleared on demand / next start. |
| Attachment previews (`Preview Temp/`) | Viewer files are kept **in memory only**. The folder is used only for the rare disk fallback (deleted immediately after reading) and for *Open in another app* copies. | Access-restricted (Windows ACL: you + SYSTEM; 0700 on Linux). Per-viewer copies deleted when the viewer closes, the whole folder at quit and again at every start (crash recovery). Shown in Settings → Storage → *Attachment previews*. |
| Logs (`logs/`) | Calyx's own sanitised log, ≤ 512 KB. | Clearable. |
| Crash dumps (`Crashpad/`) | Could contain process memory. | No uploads; **deleted at every start**. |
| Application updates | Calyx has no auto-updater (no background downloads). | Updates are installed manually from releases. |
| `preferences.json` | Settings only, ~1 KB. | — |
| `keychain-note.json` | macOS only: the version whose Keychain note was shown. | — |

## Allowance

Settings → Storage offers 100 MB, 250 MB (default), 500 MB, 1 GB or a custom
value. Chromium cannot enforce one hard cap across all of its storage types,
so the allowance is a **managed soft limit**, not a guaranteed hard limit:

1. The HTTP cache is hard-capped by Chromium at 35 % of the allowance (applied
   at the next start after a change).
2. Calyx measures the data folder 45 s after start and every 15 minutes
   (a quick directory walk, no file contents read).
3. If the total exceeds the allowance and *Automatic cleanup* is on, caches are
   cleared; graphics/code caches still held open are removed on the next start.
4. If the allowance still cannot be met (normally only because Proton's
   optional content-search index is large), a title-bar chip and a toast explain
   why and link to Storage settings. Sign-in data is never removed automatically.

## Attachment previews

* Retrieved from Proton only when you open one, decrypted by Proton, passed to
  Calyx as an in-memory blob and held in main-process memory while its viewer is
  open (up to 200 MB per file). Closing the viewer drops the buffer, revokes all
  `blob:` URLs and, when no viewers are left, clears the in-memory preview session.
* Proton's attachment API responses are forced to `Cache-Control: no-store`, so the
  encrypted attachment is not kept in the HTTP cache either.
* A permanent copy is made **only** when you press Download and confirm a location
  (or have chosen a fixed download folder). Files are written as
  `name.calyx-partial` and renamed when complete.
* **Measured** (automated, 2026-12-18, Windows 11): opening and closing a 6 MB
  attachment five times grew the profile by 972 bytes (Chromium bookkeeping); no
  attachment bytes were found in any profile file afterwards; the temp folder was
  empty after closing, removed at quit, and removed at the next start after a
  forced kill.

**Limitations — read this.** Calyx does not and cannot guarantee forensic erasure.
* The operating system may page memory, including attachment contents, to the
  page file / swap, or into a hibernation file. Use full-disk encryption (BitLocker,
  LUKS) if that matters to you.
* Deleted temporary files are unlinked, not overwritten; on SSDs overwriting would
  not be reliable anyway.
* **Chromium blob paging.** When memory is tight, Chromium may write parts of large
  in-page blobs to `Partitions/proton/blob_storage` while they exist. Proton's
  download helper keeps the decrypted blob for about 40 s; Calyx releases it as soon
  as it has copied the bytes, so Chromium deletes those pieces once the page's memory
  is next cleaned up (usually within seconds, not guaranteed to be immediate), and
  Calyx clears the folder at every start. Found on GitHub's macOS test machines
  (2–3 MB still present right after five 6 MB previews in 3 of 6 runs). The test now
  requires the pieces to be gone within 120 s and records how long they stayed.
  The folder is inside your private data folder; full-disk encryption covers it.
* Apps you open a file in (*Open in another app*) and files you download are outside
  Calyx's control: those apps may keep recent-file lists, thumbnails or caches.

## Measurements (Windows 11, Electron 45.8.1, 2026-12-17)

Measured with throw-away synthetic profiles on Proton's public sign-in page.
Signed-in measurements must be recorded by the owner (see docs/TESTING.md).

| Scenario | Total data | Notes |
|---|---|---|
| Installer / portable download | 108 MB / 98 MB | not counted |
| Installed size | 310 MB | `Calyx.exe` alone is 240 MB (Chromium) |
| First launch, sign-in page, before shader-cache change | 20.3 MB | 10.8 MB HTTP cache, 10.1 MB GPU cache |
| First launch, sign-in page, shader cache disabled | ≈ 10 MB | 9.4 MB HTTP cache, 90 KB GPU |
| After "Clear cache" | 1.4 MB | session-free profile |
| Signed in — first login / navigation / many messages / attachments / restart / extended use | *to be recorded* | expected: HTTP cache grows to the cap (≤ 88 MB at 250 MB allowance); site data stays < 5 MB unless Proton content search is enabled |
