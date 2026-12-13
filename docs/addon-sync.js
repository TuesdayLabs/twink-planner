/* =========================================================================
   ADDON SYNC (WoW P-100, 2026-12-12): keep the PlannerCompanion addon's plan current without a paste.

   A member links a sync from the account menu and gets a token, shown once. From then on this page uploads the
   same string "Copy for the addon" makes (addonPasteDoc / addonPasteString in index.html) whenever the shared
   data changes (markSynced calls AddonSync.changed), at most every few seconds and only when the plan itself
   changed. A script on the member's own PC (the WoW repo's scripts/planner-sync.py) fetches it with the token and
   writes a file the addon loads at /reload.

   The token is not a login: on the server (supabase/schema.sql section 9) it reads that one string and nothing
   else, and stops working when a new one is made, the sync is unlinked, or the membership ends. Only its SHA-256
   is stored. Nothing is uploaded for members who never link a sync.

   A classic script loaded before the page's main script: it only defines things. Everything it calls (sb,
   signedInAs, addonPasteReady, addonPasteDoc, addonPasteString, copyText, showToast, dateTime12) lives in
   index.html and is looked up when it runs.
   ========================================================================= */

const AddonSync = (() => {
  const DEBOUNCE_MS = 5000;
  let linked = null;        // null: not asked yet; false or true from addon_sync_status
  let info = null;          // the status row: { token_made, token_used, exported_at, updated_at }
  let timer = null;
  let lastBuilds = null;    // JSON of the last uploaded builds, so an unrelated change uploads nothing
  let uploading = false;
  let who = null;           // the account the cached state belongs to
  let waits = 0;            // retries while item data is still loading

  // Signing out, or in as someone else, forgets the cached state: each account starts from its own status.
  function reset() { linked = null; info = null; lastBuilds = null; clearTimeout(timer); close(); }
  function sameAccount() {
    const now = (typeof signedInAs !== 'undefined' && signedInAs) || null;
    if (now !== who) { reset(); who = now; }
    return !!now;
  }

  async function refresh() {
    if (typeof sb === 'undefined' || !sb || !signedInAs) { linked = null; info = null; return; }
    const { data, error } = await sb.rpc('addon_sync_status');
    if (error) { console.error(error); return; }
    info = Array.isArray(data) && data.length ? data[0] : null;
    linked = !!info;
  }

  async function upload(force = false) {
    if (!linked || uploading) return;
    uploading = true;
    try {
      if (!(await addonPasteReady())) {
        if (waits++ < 20) setTimeout(() => upload(force), 3000);   // item data still loading: try again shortly
        return;
      }
      waits = 0;
      const doc = addonPasteDoc();
      const builds = JSON.stringify(doc.builds);
      if (!force && builds === lastBuilds) return;
      const text = addonPasteString(doc);
      const { data, error } = await sb.rpc('addon_sync_put', { p_payload: text, p_exported: doc.exported });
      if (error) { console.error(error); return; }
      if (data === true) {
        lastBuilds = builds;
        info = { ...(info || {}), exported_at: doc.exported, updated_at: new Date().toISOString() };
        render();
      }
    } finally {
      uploading = false;
    }
  }

  // Called by markSynced(): after the first load and after every Realtime change, the page's own saves included.
  function changed() {
    if (!sameAccount()) return;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (linked === null) await refresh();
      if (linked) await upload();
    }, linked === null ? 500 : DEBOUNCE_MS);
  }

  // ---- The dialog -------------------------------------------------------------------------------------------
  const when = v => (v ? dateTime12(new Date(v)) : 'never');
  let overlay = null;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(label, cls, onClick, id) {
    const b = el('button', cls, label);
    b.type = 'button';
    if (id) b.id = id;
    b.addEventListener('click', onClick);
    return b;
  }
  const BTN = 'px-3 py-1.5 rounded-lg text-xs font-semibold border ';

  function build() {
    overlay = el('div', 'hidden fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center p-3 sm:p-4 overflow-y-auto');
    overlay.id = 'addon-sync-overlay';
    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    const box = el('div', 'w-full max-w-lg bg-slatepanel border border-wowgold rounded-xl p-4 sm:p-5 space-y-3 shadow-2xl sm:mt-12');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'addon-sync-title');
    const head = el('div', 'flex items-start justify-between gap-2');
    const title = el('h2', 'font-serif text-base font-bold text-wowgold', 'Sync the addon on your PC');
    title.id = 'addon-sync-title';
    const x = button('✕', 'text-slate-400 hover:text-white text-sm w-8 h-8 shrink-0', close);
    x.setAttribute('aria-label', 'Close');
    head.append(title, x);
    const about = el('p', 'text-[11px] text-slate-400',
      'For the PlannerCompanion addon without pasting: once linked, this page keeps your plan on the server ' +
      'and the sync script on your PC fetches it, so /reload in game shows your latest picks. The token reads ' +
      'only that plan: it cannot sign in or change anything. Everyone else can keep using Copy for the addon.');
    const status = el('div', 'text-xs text-slate-200 space-y-1');
    status.id = 'addon-sync-status';
    const tokenBox = el('div', 'hidden space-y-2');
    tokenBox.id = 'addon-sync-token-box';
    const actions = el('div', 'flex flex-wrap gap-2');
    actions.append(
      button('Make a token', BTN + 'border-wowgold text-wowgold hover:bg-wowgold/10', makeToken, 'addon-sync-link'),
      button('Upload my plan now', BTN + 'border-wowborder text-slate-200 hover:border-wowgold', () => upload(true), 'addon-sync-upload'),
      button('Unlink', BTN + 'border-rose-400/60 text-rose-300 hover:bg-rose-500/10', unlink, 'addon-sync-unlink'));
    box.append(head, about, status, tokenBox, actions);
    overlay.append(box);
    document.body.append(overlay);
  }

  function render() {
    if (!overlay) return;
    const s = overlay.querySelector('#addon-sync-status');
    s.replaceChildren();
    if (linked) {
      s.append(el('div', 'text-emerald-300 font-semibold', 'Linked'),
        el('div', '', 'Token made ' + when(info && info.token_made) + '; last used by your PC ' + when(info && info.token_used) + '.'),
        el('div', '', 'Plan on the server: changed ' + when(info && info.exported_at) + ', uploaded ' + when(info && info.updated_at) + '.'));
    } else if (linked === false) {
      s.append(el('div', 'text-slate-300 font-semibold', 'Not linked'),
        el('div', '', 'Make a token, then store it on your PC with the sync script.'));
    } else {
      s.append(el('div', 'text-slate-400', 'Sign in to link a sync.'));
    }
    overlay.querySelector('#addon-sync-link').textContent = linked ? 'Make a new token (the old one stops)' : 'Make a token';
    overlay.querySelector('#addon-sync-upload').classList.toggle('hidden', !linked);
    overlay.querySelector('#addon-sync-unlink').classList.toggle('hidden', !linked);
  }

  async function open() {
    sameAccount();
    if (!overlay) build();
    overlay.querySelector('#addon-sync-token-box').classList.add('hidden');
    overlay.classList.remove('hidden');
    await refresh();
    render();
  }
  function close() {
    if (!overlay) return;
    const t = overlay.querySelector('#addon-sync-token-box');
    t.replaceChildren();          // the token is not kept on the page once the dialog closes
    t.classList.add('hidden');
    overlay.classList.add('hidden');
  }

  async function makeToken() {
    if (!sb || !signedInAs) return;
    const { data, error } = await sb.rpc('addon_sync_link');
    if (error || typeof data !== 'string' || !/^pcs_[0-9a-f]{64}$/.test(data)) {
      showToast('Could not make a token: ' + ((error && error.message) || 'unexpected answer'));
      return;
    }
    await refresh();
    lastBuilds = null;
    upload(true);
    render();
    const box = overlay.querySelector('#addon-sync-token-box');
    box.replaceChildren();
    const ta = el('textarea', 'w-full bg-obsidian border border-wowborder rounded-lg p-2 text-[11px] font-mono text-slate-200 break-all');
    ta.id = 'addon-sync-token';
    ta.rows = 2;
    ta.readOnly = true;
    ta.spellcheck = false;
    ta.value = data;
    ta.addEventListener('focus', () => ta.select());
    const copy = button('Copy token', BTN + 'border-wowgold text-wowgold hover:bg-wowgold/10', async () => {
      showToast((await copyText(data)) ? 'Token copied.' : 'Select the box and press Ctrl+C.');
    });
    box.append(
      el('div', 'text-xs text-amber-200 font-semibold', 'Your token, shown only now:'), ta, copy,
      el('p', 'text-[11px] text-slate-400',
        'On your PC, run the sync script with --store-token and paste it at the hidden prompt. ' +
        'Then let the script run (its scheduled task, or by hand) and /reload in game. Lost it? Make a new one.'));
    box.classList.remove('hidden');
  }

  async function unlink() {
    if (!sb || !signedInAs) return;
    const { error } = await sb.rpc('addon_sync_unlink');
    if (error) { showToast('Could not unlink: ' + error.message); return; }
    lastBuilds = null;
    await refresh();
    close();
    showToast('Sync unlinked: the token no longer works and your plan was removed from the server.');
  }

  return { changed, open, close, reset, upload, state: () => ({ linked, info }) };
})();
