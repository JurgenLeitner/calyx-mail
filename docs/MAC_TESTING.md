# Testing the Mac version — guide for a tester

Thank you for trying Calyx on a Mac. Calyx is a desktop window for **Proton Mail**
with a calmer design. It only shows Proton's own web app: your mail stays with
Proton, and Calyx keeps no copy of it.

You need a Mac with macOS 12 or later and a Proton account (a free one is fine).
Nothing you do is reported back automatically: Calyx has no telemetry. Please
send your notes and screenshots yourself. **Don't include e-mail content,
addresses or anything private in screenshots.**

## 1. Install (5 minutes)

Follow *macOS* in [INSTALL.md](INSTALL.md): pick the arm64 file for Apple
Silicon or x64 for Intel, drag Calyx to Applications, approve it once in
*System Settings → Privacy & Security → Open Anyway*.

Note what macOS showed on first launch (exact wording helps).

## 2. Checklist

Tick what works, describe what doesn't.

**Window**
- [ ] Calyx opens; the red/yellow/green buttons sit neatly on the left of Calyx's title bar, not overlapping its text or buttons.
- [ ] Dragging the title bar moves the window; double-clicking it zooms.
- [ ] Red button hides the window; clicking Calyx in the Dock brings it back.
- [ ] ⌘Q quits. ⌘H hides. ⌘M minimises. Full screen (green button) and back works.
- [ ] Light/dark switch (moon/sun button) and Settings (⌘,) work.

**Proton**
- [ ] Sign in, including two-factor authentication if you use it.
- [ ] Quit and reopen: still signed in. macOS may ask once about "Calyx Safe Storage" in the Keychain — say *Always Allow*.
- [ ] Read, write and send a message. In the composer ⌘C / ⌘V / ⌘X / ⌘A / ⌘Z work.
- [ ] Links in e-mails open in your normal browser.
- [ ] The message list shows dates like "16 Dec" instead of "Yesterday" or weekday names (Proton set to English).
- [ ] Double-clicking a message opens it in a window of its own; double-clicking it again brings that window forward.

**Attachments** (send yourself an e-mail with a PDF, a Word file and a picture)
- [ ] Clicking an attachment opens it in its own window; you can open two at once.
- [ ] Zoom, find (⌘F), Download (⌘S) and closing (⌘W) work.

**Menu bar & Dock**
- [ ] Settings → Window & startup → *Show icon in the menu bar*: a small black-and-white leaf icon appears and adapts to light/dark menu bars; its menu works.
- [ ] The Dock icon shows a red badge with the unread count.
- [ ] Launch at login (Settings → Window & startup) starts Calyx after logging in again.
- [ ] Right-click in a message you are writing: Cut, Copy, Paste, Paste without formatting, Select all and Spelling; a misspelled word offers suggestions.
- [ ] Copy formatted text (e.g. from Pages or a web page) and paste it into a new message: it appears in Helvetica 14 px with bold and lists kept.
- [ ] Right-click a link in an e-mail: Open link in browser and Copy link work. Hovering it shows its address in the lower left corner.

**Overall**
- [ ] Anything that looks wrong, cramped, blurry or un-Mac-like? Screenshots welcome (no private content).
- [ ] Your Mac model, chip (Apple/Intel) and macOS version.

## 3. Remove

Quit Calyx, drag it from Applications to the Bin, and delete
`~/Library/Application Support/Calyx` (Finder → Go → Go to Folder…) if you want
no trace left. Remove "Calyx Safe Storage" in Keychain Access if it was created.
