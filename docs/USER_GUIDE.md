# Calyx — user guide

## First start
1. Calyx opens Proton's sign-in page. Sign in as usual (password, then 2FA if
   enabled). "Keep me signed in" keeps you signed in across restarts.
2. Proton Mail appears inside Calyx with the **Linen** (light) or **Dusk** (dark)
   theme, following your system setting.

Everything you do — reading, sending, moving, labelling, deleting — happens on
Proton's servers exactly as in the browser and shows up in Proton's web and mobile apps.

## The window
* **Title bar**: sidebar toggle · Calyx · current folder · unread count ·
  status chips · back · reload · light/dark · settings · window buttons.
* **Status chips** (only when relevant): *Safe mode*, *Basic styling*
  (Proton changed its layout; colours still apply), *Storage* (over allowance).

## Keyboard shortcuts
| Action | Keys |
|---|---|
| Settings | Ctrl , |
| Toggle folder sidebar | Ctrl Shift B |
| Switch light / dark | Ctrl Shift L |
| Reload | Ctrl R / F5 |
| Interface size | Ctrl + / Ctrl − / Ctrl 0 |
| Back | Alt ← |
| Full screen | F11 |
| Safe mode on/off | Ctrl Alt Shift S |

Proton's own shortcuts (N new message, / search, R reply, A reply all,
F forward, E archive, ↑/↓ navigate, …) work once enabled in Proton's
*Settings → Shortcuts*.

## Making it yours
**Settings → Appearance**: mode (System / Light / Dark), light and dark theme,
accent colour, interface size, reduce motion.
**Settings → Mailbox layout**: folder sidebar, reading width, density,
selected/unread/read message styles, layout refinements, safe mode.

*Mailbox extras* (each can be switched off; on macOS only the first and third):
* **Actual dates** in the message list instead of "Yesterday" or the day of the
  week; today's messages keep their time. Works when Proton is set to English.
* **Labels before folders**: in the folder sidebar, Labels and then Folders come
  right below Starred.
* **Open messages in a window**: double-click a message in the list. Each window
  runs its own copy of Proton (about 200–300 MB while open) and closes itself if
  the message is moved or deleted.
* **Wider column separator**: drag the line between list and reading pane further
  than Proton allows (list from 240 px; the reading pane keeps at least 320 px).
  Double-click the line to return to Proton's width.
* **Hide upgrade offers** in the top bar.

Proton's own settings gear is not shown in Calyx (it was easy to confuse with
Calyx's). Use **Proton Mail settings → Open in browser** on the same page for
filters, signatures, addresses and your account; you may need to sign in there.
For column vs. row layout and conversation grouping use Proton's
*Settings → Appearance* (they sync to your Proton account).

Tip: when using a dark Calyx theme, also select a dark theme in Proton's
Appearance settings so Proton can adapt e-mail content for dark mode.

## Search
Use Proton's search field and its filters (sender, date, folder, attachments).
Searching *inside message bodies* requires Proton's optional local index,
which uses a lot of disk space; it is off by default. To use it: Calyx
*Settings → Storage → Allow a local content-search index*, then enable
*Search message content* in Proton's settings.

## Attachments
Click an attachment in an open e-mail to preview it in its own window. Each
preview can be moved, resized, maximised, minimised and closed on its own, and
several can be open at once. The paperclip button lists the e-mail's other
attachments to switch between them.

Shown on your computer, without uploading anything: **PDF**, **Word** (.docx),
**Excel** (.xlsx/.xls/.ods; no macros), **PowerPoint** (.pptx), **images**, **text**,
**CSV**, **audio**, **video**, **HTML** (no scripts, no remote images) and the
**contents list of archives** (.zip, .tar, .gz).

* **Word**: tracked changes (insertions underlined, deletions struck through, one
  colour per reviewer; hover for who and when) and comments (numbered markers; click
  to read). **Markup** in the toolbar shows or hides them.
* **Excel**: all cells, including areas some programs leave out of the file's stated
  size. When a file has formulas without stored results (common with exported
  reports), Calyx calculates them and says so; the common functions are supported
  (sums, counts, averages, IF, lookups, text, dates, rounding), others show #NAME?.
* **PowerPoint**: shapes with their outlines, lines, connectors and arrowheads,
  theme colours and gradients, master and layout graphics, backgrounds, pictures
  (cropped as in the file), tables, charts (bar, column, line, area, pie, doughnut,
  scatter, from the numbers stored in the file) and SmartArt. Fonts, shadows and other
  effects can differ slightly from PowerPoint; animations and embedded media are not shown.

| In the viewer | Keys |
|---|---|
| Find in document | Ctrl F · next F3 / Enter · previous Shift F3 |
| Zoom | Ctrl + / Ctrl − / Ctrl 0 (fit) |
| Pages | Page Up / Page Down, or type a page number |
| Download | Ctrl S |
| Full screen | F11 · leave with Esc |
| Close | Ctrl W |

The preview is held in memory only and released when you close it. Nothing is
saved unless you press **Download** and choose where. Files Calyx can't show
offer *Download* or *Open in another app* (with a warning that the other app may
keep its own copies); programs and installers are never opened.

*Settings → Attachments*: turn the viewer off to use Proton's built-in preview,
make Proton's Download buttons open the viewer too, choose whether attachments in
a message window (opened by double-click) open the viewer or are saved, and choose
whether to be asked where to save or use a fixed folder.

## Writing: pasted text
Text you paste into an e-mail takes **your font and size**, so pasted passages match
instead of bringing other fonts along. Bold, lists, links and colours stay. Choose the font
and size in *Settings → Mailbox layout → Writing*, or pick *Plain text* (no formatting) or
*As copied* (Proton's normal behaviour). Pictures paste as usual. The font you *type* in
is Proton's setting: *Proton Mail settings → Messages and composing*.

## Sending files and email links
* **From Windows:** right-click one or more files (up to 15 at once) and choose **Send with
  Calyx**; on Windows 11 it is under *Show more options* (or Shift + right-click). Calyx
  opens a new message with the files attached.
* **Desktop icon:** drop files on it for the same result.
* **Mailbox window:** drop files anywhere on the mailbox to start a new message. Drop them on
  a message you are writing to add them to that one. To reach a window that is behind others,
  drag over its taskbar button and wait until it comes forward. Dropping on the taskbar button
  itself normally does not work: Windows uses that to pin files.
* **Email links:** in *Settings → Window & startup → Sending from other apps* choose **Open
  Windows settings** and set Calyx for *MAILTO*. Windows only lets you do this yourself.

If you are not signed in, the message opens once you are. Folders can't be attached; zip them
first. Proton's limits apply (25 MB and 100 files per message), and for pictures Proton asks
whether to place them in the text or attach them. Calyx never sends anything by itself. The
Windows entries belong to the installed app, not the portable one, and uninstalling removes them.

## Right-click, spelling and links
**Right-click** in a text field for cut, copy, paste, *paste without formatting* and
select all; on selected text to copy it; on a link to open it in your browser or copy
it (e-mail addresses: *Copy address*); on a picture to copy it. Proton's own menu on
message rows works as before.

**Spelling:** misspelled words are underlined; right-click one for suggestions or
*Add to dictionary*. English is always checked; add Russian, French, Spanish or German
under *Spelling* in the right-click menu or in *Settings → Privacy & security*
(macOS uses the languages chosen in System Settings). On Linux spell checking is off
until you turn it on, because the dictionaries are downloaded once from Google.

**Links:** with the pointer over a link to a website, its full address appears in the
lower left corner with *Click to open in your browser*, so you can check where it
really goes. Turn it off in *Settings → Privacy & security → Show where links lead*.

## Tray, shortcuts and updates
*Settings → Window & startup*: show the tray icon, keep running in the tray when
closed (on Windows and Linux the window then stays **minimised on the taskbar**, so
you can see Calyx is running; turn off *Keep the taskbar icon* to hide it completely),
**minimise to the tray** (the window leaves the taskbar when minimised;
click the tray icon to bring it back), launch at login, and **add or remove the
desktop and Start-menu shortcuts**. Windows does not let apps pin themselves to
the taskbar: start Calyx, right-click its taskbar button and choose *Pin to taskbar*.

The tray menu, the macOS Calyx menu and *Settings → About* have **Check for
updates…**. Calyx asks GitHub for the newest release (only when you click) and, if
there is one, shows what's new and offers **Download and install**: it downloads
the right file for your computer, checks it against the published SHA-256
checksum and then, after you confirm, closes and starts the normal installer.
Portable and AppImage copies get the new file next to the old one and start it;
on macOS the disk image opens so you can drag Calyx into Applications; Linux
packages are downloaded for you to install. If GitHub can't be reached, Calyx
offers to open the releases page instead.

Without internet access, the installed Windows version also has **Install update
from file…**: pick a downloaded `Calyx-Setup-x.y.z.exe` (keep
`SHA256SUMS-windows.txt` beside it to have it verified).

## Notifications
Allow notifications in *Settings → Notifications* and in Proton when it asks.
Notifications appear while Calyx is running; to keep them when the window is
closed, enable the tray and *Keep running in the tray when closed*.

## Storage
*Settings → Storage* shows usage against your allowance and lets you clear
cache, temporary files, attachment previews, Proton's local databases and logs,
or reset everything.

## If something looks wrong
1. Click reload (Ctrl R).
2. Turn on **safe mode** (Ctrl Alt Shift S or tray menu → *Restart in safe mode*)
   to see Proton's standard interface — mail always remains usable.
3. Turn off *Layout refinements* in Mailbox layout.

## Accounts
Use Proton's account switcher (your avatar, top right) to add and switch accounts.
To sign out of everything when Calyx quits: *Privacy & security → Sign out when Calyx quits*.
