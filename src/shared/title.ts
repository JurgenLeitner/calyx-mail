/** Extract a safe view label and unread count from Proton's title "(3) Inbox | user@… | Proton Mail". */
export const parseProtonTitle = (title: string): {view: string; unread: number} => {
    const first = (title.split("|")[0] ?? "").trim();
    const m = /^\((\d+)\)\s*(.*)$/.exec(first);
    const unread = m ? Number.parseInt(m[1]!, 10) : 0;
    let view = (m ? m[2]! : first).trim();
    // Defensive: never surface anything that looks like an address.
    if (/@/.test(view)) view = "";
    if (/^proton\s*(mail|account)?$/i.test(view)) view = "";
    return {view: view.slice(0, 60), unread: Number.isFinite(unread) ? Math.min(unread, 99999) : 0};
};
