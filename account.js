/* L5 of 15 Dec 2026: accounts stage 1 in the Studio (Clerk sign-in + saved designs).
 *
 * The code is inert without a server that enables accounts: GET /v1/account/config must answer
 * {enabled: true, publishable_key: "..."} before a sign-in button is shown and before Clerk is loaded.
 * Without that answer there is no button, no Clerk script and no request with a token. Tests mock the
 * config route and window.Clerk/fetch; no test calls Clerk's CDN or the deployed solver.
 */
(() => {
  'use strict';
  const qs = new URLSearchParams(location.search);
  const API = (qs.get('api') || 'https://idris-ai-rwd6.onrender.com').replace(/\/+$/, '');
  const CLERK_SCRIPT = 'https://cdn.jsdelivr.net/npm/@clerk/clerk-js@5.61.0/dist/clerk.browser.js';

  const state = { cfg: { enabled: false }, clerk: null, clerkLoaded: false, listener: false,
    user: null, account: null, token: '', designs: [], busy: false, error: '' };

  const mk = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('data-')) el.setAttribute(k, String(v));
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const kid of kids.flat()) if (kid != null) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  };

  function emit() {
    const detail = { enabled: !!state.cfg.enabled, authenticated: !!state.account, user: state.account, error: state.error };
    window.__idrisAccountDetail = detail;
    try { document.dispatchEvent(new CustomEvent('idris-account', { detail })); } catch (e) { /* old browser */ }
  }

  function ensureStyle() {
    if (document.getElementById('accountStyle')) return;
    document.head.append(mk('style', { id: 'accountStyle', text: `
      #accountBtn{display:inline-flex;align-items:center;gap:5px;max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #accountBtn[hidden]{display:none!important}
      #accountPanel{position:fixed;right:12px;top:46px;z-index:10020;width:min(340px,calc(100vw - 24px));max-height:70vh;overflow:auto;
        background:var(--panel,#f7f8fa);color:var(--text,#1b2330);border:1px solid var(--line,#cdd3dc);border-radius:10px;
        box-shadow:0 10px 30px rgba(0,0,0,.22);padding:12px;font-size:12px}
      #accountPanel[hidden]{display:none!important}
      #accountPanel h3{margin:0 0 8px;font-size:13px}
      #accountPanel .acc-row{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}
      #accountPanel .acc-btn{border:1px solid var(--line,#cdd3dc);background:var(--white,#fff);color:inherit;border-radius:6px;padding:4px 9px;cursor:pointer;font-size:12px}
      #accountPanel .acc-list{list-style:none;margin:6px 0;padding:0;display:grid;gap:4px}
      #accountPanel .acc-list li{border-top:1px solid var(--hair,#e3e7ec);padding-top:4px}
      #accountPanel .acc-err{color:var(--bad,#dc2626);margin:6px 0}
      #accountPanel .acc-muted{color:var(--muted,#566273)}
    ` }));
  }

  function ensureUi() {
    if (!document.body) return;
    ensureStyle();
    const bar = document.querySelector('.titlebar');
    if (bar && !document.getElementById('accountBtn')) {
      const btn = mk('button', { class: 'tbtn', id: 'accountBtn', type: 'button', hidden: true,
        'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: 'Account', 'data-account': 'button', text: 'Sign in' });
      btn.addEventListener('click', () => { accountClick().catch((e) => showError(e)); });
      const anchor = document.getElementById('apxBtn');
      if (anchor && anchor.parentNode === bar) anchor.after(btn); else bar.append(btn);
    }
    if (!document.getElementById('accountPanel')) {
      const panel = mk('div', { id: 'accountPanel', role: 'dialog', 'aria-label': 'Account', hidden: true,
        'data-account': 'panel' });
      document.body.append(panel);
    }
    paintUi();
  }

  function paintUi() {
    const btn = document.getElementById('accountBtn');
    const panel = document.getElementById('accountPanel');
    if (!state.cfg.enabled) {
      if (btn) { btn.hidden = true; btn.removeAttribute('aria-expanded'); }
      if (panel) panel.hidden = true;
      document.body.dataset.account = 'disabled';
      emit();
      return;
    }
    document.body.dataset.account = 'enabled';
    if (btn) {
      btn.hidden = false;
      const label = state.account ? (state.account.email || state.account.name || state.account.id || 'Account') : 'Sign in';
      btn.textContent = label;
      btn.dataset.accountState = state.account ? 'signed-in' : 'signed-out';
      btn.title = state.account ? `Account: ${label}` : 'Sign in';
    }
    if (panel && !panel.hidden) paintPanel();
    emit();
  }

  function showError(err) {
    state.error = String((err && err.message) || err || '');
    paintUi();
    if (state.error) emit();
  }

  function paintPanel() {
    const panel = document.getElementById('accountPanel');
    if (!panel) return;
    panel.replaceChildren();
    panel.append(mk('h3', { text: 'Account' }));
    if (state.error) panel.append(mk('div', { class: 'acc-err', role: 'alert', id: 'accountError', text: state.error }));
    if (!state.cfg.enabled) {
      /* 29 Dec 2026: the website's Sign in lands here with ?signin=1; until the server switches accounts on, say so */
      panel.append(mk('p', { class: 'acc-muted', id: 'accountOff', text: 'Sign-in is not switched on yet on this server. Your designs stay saved in this browser meanwhile.' }));
      return;
    }
    if (!state.account) {
      /* 29 Dec 2026 (login queue): the sign-in window is Clerk's own: e-mail + password, Google, and "Forgot
         password?" appear there when they are switched on in the Clerk dashboard. Create account opens sign-up. */
      panel.append(mk('p', { class: 'acc-muted', text: 'Sign in to keep your designs with your account: e-mail and password or Google. "Forgot password?" is in the sign-in window.' }));
      panel.append(mk('div', { class: 'acc-row' },
        mk('button', { class: 'acc-btn', id: 'accountSignInBtn', type: 'button', text: state.busy ? 'Signing in…' : 'Sign in' }),
        mk('button', { class: 'acc-btn', id: 'accountSignUpBtn', type: 'button', text: 'Create account' })));
      const signIn = panel.querySelector('#accountSignInBtn');
      if (signIn) signIn.addEventListener('click', () => signInFlow().catch((e) => showError(e)));
      const signUp = panel.querySelector('#accountSignUpBtn');
      if (signUp) signUp.addEventListener('click', () => signInFlow('up').catch((e) => showError(e)));
      return;
    }
    const who = state.account.email || state.account.name || state.account.id || 'Signed in';
    panel.append(mk('p', { id: 'accountWho', 'data-account-email': state.account.email || '', text: `Signed in as ${who}` }));
    panel.append(mk('div', { class: 'acc-row' },
      mk('button', { class: 'acc-btn', id: 'accountSaveBtn', type: 'button', text: state.busy ? 'Saving…' : 'Save current design' }),
      mk('button', { class: 'acc-btn', id: 'accountRefreshBtn', type: 'button', text: 'Refresh saved designs' }),
      mk('button', { class: 'acc-btn', id: 'accountManageBtn', type: 'button', text: 'Manage account' }),
      mk('button', { class: 'acc-btn', id: 'accountSignOutBtn', type: 'button', text: 'Sign out' })));
    const manage = panel.querySelector('#accountManageBtn');
    if (manage) manage.addEventListener('click', () => { const c = getClerk(); if (c && typeof c.openUserProfile === 'function') c.openUserProfile(); else showError('Account settings are not available from Clerk here.'); });
    const save = panel.querySelector('#accountSaveBtn');
    if (save) save.addEventListener('click', () => saveCurrent().catch((e) => showError(e)));
    const refresh = panel.querySelector('#accountRefreshBtn');
    if (refresh) refresh.addEventListener('click', () => listDesigns().then(() => paintPanel()).catch((e) => showError(e)));
    const out = panel.querySelector('#accountSignOutBtn');
    if (out) out.addEventListener('click', () => signOut().catch((e) => showError(e)));
    panel.append(mk('div', { class: 'acc-muted', text: `Saved designs (${state.designs.length})` }));
    if (state.designs.length) {
      panel.append(mk('ul', { class: 'acc-list', id: 'accountDesigns' },
        state.designs.slice(0, 20).map((d) => mk('li', { 'data-design-id': d.id || '' },
          mk('b', { text: d.name || 'Untitled' }), mk('span', { class: 'acc-muted', text: ` · ${String(d.updated_at || d.created_at || '').slice(0, 19).replace('T', ' ')}` }),
          mk('button', { class: 'acc-btn', type: 'button', 'data-open-design': d.id || '', text: 'Open' }),
          mk('button', { class: 'acc-btn', type: 'button', 'data-history': d.id || '', text: 'History' }),
          mk('button', { class: 'acc-btn', type: 'button', 'data-share': d.id || '', text: 'Share for review' }),
          mk('button', { class: 'acc-btn', type: 'button', 'data-delete-design': d.id || '', text: state.armed === 'd:' + d.id ? 'Click again to delete' : 'Delete' })))));
      panel.querySelectorAll('[data-delete-design]').forEach((b) => b.addEventListener('click', () => deleteDesign(b.dataset.deleteDesign).catch((e) => showError(e))));
      panel.querySelectorAll('[data-open-design]').forEach((b) => b.addEventListener('click', () => openDesign(b.dataset.openDesign).catch((e) => showError(e))));
      panel.querySelectorAll('[data-history]').forEach((b) => b.addEventListener('click', () => showHistory(b.dataset.history).catch((e) => showError(e))));
      panel.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('click', () => shareDialog(b.dataset.share)));
      if (state.extra) panel.append(state.extra);
    } else {
      panel.append(mk('p', { class: 'acc-muted', id: 'accountDesignsEmpty', text: 'No saved designs yet.' }));
    }
    /* 29 Dec 2026: delete the account. Typing DELETE is the confirmation; the server refuses without it too. */
    const conf = mk('input', { id: 'accountDeleteConfirm', type: 'text', placeholder: 'type DELETE', 'aria-label': 'Type DELETE to confirm', style: 'width:110px' });
    const del = mk('button', { class: 'acc-btn', id: 'accountDeleteBtn', type: 'button', text: 'Delete account' });
    panel.append(mk('details', { id: 'accountDanger' }, mk('summary', { class: 'acc-muted', text: 'Delete account' }),
      mk('p', { class: 'acc-muted', text: 'Deletes your saved designs, their history and review links on the IDRIS server. Your sign-in identity is kept by Clerk: remove it under Manage account.' }),
      mk('div', { class: 'acc-row' }, conf, del)));
    del.addEventListener('click', () => deleteAccount(conf.value).catch((e) => showError(e)));
  }

  async function deleteDesign(id) {
    if (state.armed !== 'd:' + id) { state.armed = 'd:' + id; paintPanel(); setTimeout(() => { if (state.armed === 'd:' + id) { state.armed = null; paintPanel(); } }, 6000); return false; }
    state.armed = null;
    const r = await api('/v1/account/designs/delete', { method: 'POST', auth: true, body: { id: String(id) } });
    if (!r.ok || !r.d || r.d.success === false) throw new Error((r.d && r.d.error) || `delete failed (HTTP ${r.status})`);
    state.designs = state.designs.filter((d) => String(d.id) !== String(id)); state.error = '';
    paintUi(); paintPanel(); return true;
  }

  async function deleteAccount(typed) {
    if (String(typed || '').trim() !== 'DELETE') throw new Error('Type DELETE in the box to delete the account.');
    const r = await api('/v1/account/delete', { method: 'POST', auth: true, body: { confirm: 'DELETE' } });
    if (!r.ok || !r.d || r.d.success === false) throw new Error((r.d && r.d.error) || `account delete failed (HTTP ${r.status})`);
    await signOut();
    state.error = '';
    const panel = document.getElementById('accountPanel');
    if (panel) { panel.hidden = false; panel.replaceChildren(mk('h3', { text: 'Account' }), mk('p', { id: 'accountDeleted', text: `Account deleted: ${r.d.deleted_designs || 0} saved design(s) removed from the IDRIS server. ${r.d.note || ''}` })); }
    return r.d;
  }

  async function api(path, opts = {}) {
    const headers = Object.assign({}, opts.headers || {});
    if (opts.auth) {
      const tok = await freshToken();
      if (tok) headers.Authorization = `Bearer ${tok}`;
    }
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), opts.timeout || 20000);
    try {
      const r = await fetch(API + path, { method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
        headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined, signal: ctrl.signal });
      let d = null;
      try { d = await r.json(); } catch (e) { d = null; }
      return { ok: r.ok, status: r.status, d: d || {} };
    } finally { clearTimeout(to); }
  }

  function getClerk() {
    return state.clerk || (typeof window !== 'undefined' ? window.Clerk : null) || null;
  }

  async function freshToken() {
    const c = getClerk();
    try {
      if (c && c.session && typeof c.session.getToken === 'function') {
        const t = await c.session.getToken();
        if (t) { state.token = String(t); return state.token; }
      }
      if (c && c.user && typeof c.user.getToken === 'function') {
        const t = await c.user.getToken();
        if (t) { state.token = String(t); return state.token; }
      }
    } catch (e) { /* fall back to the last token */ }
    return state.token || '';
  }

  function loadClerkScript() {
    return new Promise((resolve, reject) => {
      if (window.Clerk) return resolve(window.Clerk);
      const old = document.querySelector('script[data-idris-clerk]');
      if (old) { old.addEventListener('load', () => resolve(window.Clerk)); old.addEventListener('error', () => reject(new Error('Clerk script failed'))); return; }
      const s = mk('script', { 'data-idris-clerk': '1', src: CLERK_SCRIPT, async: true, crossorigin: 'anonymous',
        'data-clerk-publishable-key': state.cfg.publishable_key || '' });
      s.addEventListener('load', () => window.Clerk ? resolve(window.Clerk) : reject(new Error('Clerk did not load')));
      s.addEventListener('error', () => reject(new Error('Clerk script failed to load')));
      document.head.append(s);
    });
  }

  async function ensureClerk() {
    let c = getClerk();
    if (!c) c = await loadClerkScript();
    if (!c) throw new Error('Clerk is not available');
    state.clerk = c;
    if (!state.clerkLoaded) {
      if (typeof c.load === 'function') {
        try { await c.load({ publishableKey: state.cfg.publishable_key || undefined }); }
        catch (e) { await c.load(); }
      }
      state.clerkLoaded = true;
    }
    if (!state.listener && typeof c.addListener === 'function') {
      state.listener = true;
      try { c.addListener(() => { syncFromClerk().catch((e) => showError(e)); }); } catch (e) { /* optional */ }
    }
    return c;
  }

  async function fetchAccount() {
    const r = await api('/v1/account', { auth: true });
    if (!r.ok || !r.d || r.d.success === false) {
      throw new Error((r.d && r.d.error) || `account request failed (HTTP ${r.status})`);
    }
    state.account = r.d.user || null;
    state.error = '';
    return state.account;
  }

  let syncing = null;
  function syncFromClerk() {
    if (syncing) return syncing;
    syncing = doSyncFromClerk().finally(() => { syncing = null; });
    return syncing;
  }

  async function doSyncFromClerk() {
    const c = getClerk();
    if (!c || !c.user) {
      state.account = null; state.token = ''; state.designs = [];
      paintUi();
      return null;
    }
    const tok = await freshToken();
    if (!tok) { throw new Error('Clerk returned no session token'); }
    await fetchAccount();
    paintUi();
    return state.account;
  }

  async function signInFlow(mode) {
    state.busy = true; state.error = '';
    try {
      const c = await ensureClerk();
      if (!c.user) {
        if (mode === 'up' && typeof c.openSignUp === 'function') await c.openSignUp();
        else if (typeof c.openSignIn === 'function') await c.openSignIn();
        else if (typeof c.redirectToSignIn === 'function') await c.redirectToSignIn();
        else throw new Error('Clerk sign-in is not available');
      }
      await syncFromClerk();
      const panel = document.getElementById('accountPanel');
      if (panel) panel.hidden = false;
      paintUi();
      if (state.account) {
        try { await listDesigns(); } catch (e) { showError(e); }
      }
      return state.account;
    } finally { state.busy = false; paintUi(); }
  }

  async function signOut() {
    const c = getClerk();
    if (c && typeof c.signOut === 'function') {
      try { await c.signOut(); } catch (e) { /* clear local state anyway */ }
    }
    state.account = null; state.token = ''; state.designs = [];
    const panel = document.getElementById('accountPanel');
    if (panel) panel.hidden = true;
    paintUi();
  }

  async function accountClick() {
    if (!state.cfg.enabled) return;
    if (!state.account) { await signInFlow(); return; }
    const panel = document.getElementById('accountPanel');
    if (!panel) return;
    panel.hidden = !panel.hidden;
    const btn = document.getElementById('accountBtn');
    if (btn) btn.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true');
    if (!panel.hidden) {
      paintPanel();
      try { await listDesigns(); paintPanel(); } catch (e) { showError(e); }
    }
  }

  function currentPayload() {
    try {
      const st = window.__idris && window.__idris.state;
      const part = st && st.part ? JSON.parse(JSON.stringify(st.part)) : null;
      return { part, saved_at: new Date().toISOString() };
    } catch (e) { return { saved_at: new Date().toISOString() }; }
  }

  async function saveCurrent() {
    const st = window.__idris && window.__idris.state;
    const name = (st && st.part && st.part.name) || 'Untitled design';
    return saveDesign(name, currentPayload());
  }

  async function saveDesign(name, payload) {
    state.busy = true; state.error = '';
    paintUi();
    try {
      const r = await api('/v1/account/designs', { method: 'POST', auth: true,
        body: { name: String(name || 'Untitled design'), payload: payload === undefined ? currentPayload() : payload } });
      if (!r.ok || !r.d || r.d.success === false) throw new Error((r.d && r.d.error) || `save failed (HTTP ${r.status})`);
      const design = r.d.design || null;
      if (design) {
        const i = state.designs.findIndex((d) => d.id === design.id);
        if (i >= 0) state.designs[i] = design; else state.designs.unshift(design);
      }
      return design;
    } finally { state.busy = false; paintUi(); }
  }

  /* Opens a saved design in the editor. Both /v1/account/designs and /v1/account/designs/{id} return payload in
   * Idris-ai (account_ext.py + accounts.py), pending live check once Clerk and DATABASE_URL are enabled. */
  async function openDesign(id) {
    const hit = state.designs.find((d) => String(d.id) === String(id));
    let part = hit && hit.payload && hit.payload.part;
    if (!part) {
      const r = await api('/v1/account/designs/' + encodeURIComponent(String(id)), { auth: true });
      if (!r.ok || !r.d || r.d.success === false) throw new Error((r.d && r.d.error) || `open failed (HTTP ${r.status})`);
      part = r.d.design && r.d.design.payload && r.d.design.payload.part;
    }
    const api2 = window.__idris && window.__idris.openPart;
    if (!api2) throw new Error('The editor is not ready yet. Try again in a moment.');
    if (!api2(part)) throw new Error('This saved design has no part to open.');
    const panel = document.getElementById('accountPanel');
    if (panel) panel.hidden = true;
    const btn = document.getElementById('accountBtn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    return true;
  }

  /* IDRIS Trace + Witness (solver #222, 22 Dec 2026). Every save is a version on the server. History lists them and
   * compares any one with the latest; Share makes a review link for one version (view, or view + comment). The link
   * token is shown once: the server keeps only its SHA-256, so a lost link is revoked and made again, not recovered. */
  function txt(v) { return v == null ? '' : String(v); }
  async function showHistory(id) {
    const r = await api('/v1/account/designs/' + encodeURIComponent(String(id)) + '/versions', { auth: true });
    if (!r.ok || !r.d || r.d.success === false) throw new Error((r.d && r.d.error) || `history failed (HTTP ${r.status})`);
    const vs = Array.isArray(r.d.versions) ? r.d.versions : [], last = vs.length ? vs[vs.length - 1].version : null;
    const box = mk('div', { class: 'acc-hist', id: 'accountHistory', 'data-design-id': txt(id) },
      mk('b', { text: `History · ${vs.length} version(s)` + (r.d.branched_from && r.d.branched_from.parent_design_id ? ` · branched from v${r.d.branched_from.parent_version}` : '') }));
    box.append(mk('ul', { class: 'acc-list' }, vs.slice().reverse().map((v) => mk('li', { 'data-version': txt(v.version) },
      mk('b', { text: `v${v.version}` }), mk('span', { class: 'acc-muted', text: ` · ${txt(v.created_at).slice(0, 19).replace('T', ' ')}${v.verdict ? ' · ' + v.verdict : ''}${v.note ? ' · ' + v.note : ''}` }),
      v.version !== last ? mk('button', { class: 'acc-btn', type: 'button', 'data-compare': txt(v.version), text: `Compare with v${last}` }) : mk('span', { class: 'acc-muted', text: ' (latest)' })))));
    const out = mk('div', { id: 'accountDiff' });
    /* Branch and merge (solver #222): a branch is a new design started from one version; a branch merges back into the
       design it came from with a three-way merge, previewed first; a conflict is shown and nothing is written. */
    const brRow = mk('div', { class: 'acc-row' }, mk('button', { class: 'acc-btn', type: 'button', id: 'accountBranch', text: `Branch from v${last}` }));
    const bf = r.d.branched_from;
    if (bf && bf.parent_design_id) brRow.append(mk('button', { class: 'acc-btn', type: 'button', id: 'accountMergePreview', text: `Merge into the design it came from` }));
    box.append(brRow, out);
    box.querySelector('#accountBranch').addEventListener('click', () => branchFrom(id, last, out).catch((e) => showError(e)));
    const mp = box.querySelector('#accountMergePreview');
    if (mp) mp.addEventListener('click', () => mergeInto(String(bf.parent_design_id), id, false, out).catch((e) => showError(e)));
    box.querySelectorAll('[data-compare]').forEach((b) => b.addEventListener('click', () => compare(id, +b.dataset.compare, last, out).catch((e) => showError(e))));
    state.extra = box; paintPanel();
    return vs;
  }
  async function compare(id, a, b, out) {
    const r = await api(`/v1/account/designs/${encodeURIComponent(String(id))}/diff?a=${a}&b=${b}`, { auth: true });
    if (!r.ok || !r.d || r.d.success === false) throw new Error((r.d && r.d.error) || `compare failed (HTTP ${r.status})`);
    const d = r.d.diff || {}, show = (o) => Object.entries(o || {}).slice(0, 12);
    out.replaceChildren(mk('p', { class: 'acc-muted', text: d.same ? `v${r.d.a} and v${r.d.b} are the same design.`
      : `v${r.d.a} → v${r.d.b}: ${Object.keys(d.changed || {}).length} changed, ${Object.keys(d.added || {}).length} added, ${Object.keys(d.removed || {}).length} removed` +
        (r.d.verdict && (r.d.verdict.a || r.d.verdict.b) ? ` · verdict ${txt(r.d.verdict.a) || '—'} → ${txt(r.d.verdict.b) || '—'}` : '') }),
      mk('ul', { class: 'acc-list acc-diff' }, [
        ...show(d.changed).map(([k, v]) => mk('li', { text: `${k}: ${JSON.stringify(v.from)} → ${JSON.stringify(v.to)}` })),
        ...show(d.added).map(([k, v]) => mk('li', { text: `+ ${k}: ${JSON.stringify(v)}` })),
        ...show(d.removed).map(([k, v]) => mk('li', { text: `− ${k}: ${JSON.stringify(v)}` }))]));
    return d;
  }
  async function branchFrom(id, version, out) {
    const r = await api('/v1/account/designs/branch', { method: 'POST', auth: true, body: { design_id: String(id), version, name: `branch of v${version}` } });
    if (!r.ok || !r.d || r.d.success === false || !r.d.design) throw new Error((r.d && r.d.error) || `branch failed (HTTP ${r.status})`);
    out.replaceChildren(mk('p', { id: 'accountBranchDone', text: `Branch “${txt(r.d.design.name)}” made from v${r.d.branched_from.version}. It is a design of its own in the list; merge it back from its history.` }));
    try { await listDesigns(); } catch (e) { /* the branch exists; the list refreshes next time */ }
    return r.d;
  }
  async function mergeInto(targetId, sourceId, apply, out) {
    const r = await api('/v1/account/designs/merge', { method: 'POST', auth: true, body: { target_id: targetId, source_id: String(sourceId), apply } });
    const d = r.d || {};
    if (!r.ok && r.status !== 409) throw new Error(d.error || `merge failed (HTTP ${r.status})`);
    const conf = Array.isArray(d.conflicts) ? d.conflicts : [], took = Array.isArray(d.taken_from_source) ? d.taken_from_source : [];
    const box = mk('div', { id: 'accountMerge' },
      mk('p', { text: d.applied ? `Merged: the design is now v${d.version}.` : conf.length ? `${conf.length} conflict(s): nothing can be merged until they are resolved.` : `${took.length} change(s) would come from the branch. Nothing is written yet.` }),
      took.length ? mk('ul', { class: 'acc-list acc-diff' }, took.slice(0, 12).map((k) => mk('li', { text: '← ' + txt(k) }))) : mk('span'),
      conf.length ? mk('ul', { class: 'acc-list acc-diff', id: 'accountMergeConflicts' }, conf.slice(0, 12).map((c) => mk('li', { text: typeof c === 'string' ? c : `${txt(c.path)}: ours ${JSON.stringify(c.ours)} · branch ${JSON.stringify(c.theirs)}` }))) : mk('span'));
    if (!apply && !conf.length && took.length) {
      const go = mk('button', { class: 'acc-btn', type: 'button', id: 'accountMergeApply', text: 'Apply the merge' });
      go.addEventListener('click', () => mergeInto(targetId, sourceId, true, out).catch((e) => showError(e)));
      box.append(go);
    }
    out.replaceChildren(box);
    return d;
  }
  function shareDialog(id) {
    const perm = mk('select', { id: 'accountSharePerm' }, mk('option', { value: 'view', text: 'View only' }), mk('option', { value: 'comment', text: 'View and comment' }));
    const days = mk('input', { id: 'accountShareDays', type: 'number', min: '1', max: '365', value: '14', style: 'width:5em' });
    const out = mk('div', { id: 'accountShareOut' });
    const go = mk('button', { class: 'acc-btn', type: 'button', id: 'accountShareGo', text: 'Make the link' });
    go.addEventListener('click', () => makeReviewLink(id, perm.value, +days.value || null, out).catch((e) => showError(e)));
    state.extra = mk('div', { class: 'acc-hist', id: 'accountShare', 'data-design-id': txt(id) }, mk('b', { text: 'Share the latest version for review' }),
      mk('div', { class: 'acc-row' }, perm, mk('span', { class: 'acc-muted', text: ' expires after (days) ' }), days, go),
      mk('p', { class: 'acc-muted', text: 'The reviewer sees this one version, read-only, without signing in. The link is shown once.' }), out);
    paintPanel();
  }
  async function makeReviewLink(id, permission, expiresDays, out) {
    const body = { design_id: String(id), permission };
    if (expiresDays) body.expires_days = expiresDays;
    const r = await api('/v1/account/reviews', { method: 'POST', auth: true, body });
    if (!r.ok || !r.d || r.d.success === false || !r.d.link) throw new Error((r.d && r.d.error) || `share failed (HTTP ${r.status})`);
    const url = location.origin + location.pathname + '?review=' + encodeURIComponent(r.d.link.token);
    const field = mk('input', { id: 'accountShareUrl', readonly: 'readonly', value: url, style: 'width:100%' });
    out.replaceChildren(mk('p', { text: `Review link for v${r.d.link.version} (${r.d.link.permission}${r.d.link.expires_at ? ', expires ' + txt(r.d.link.expires_at).slice(0, 10) : ''}):` }), field,
      mk('p', { class: 'acc-muted', text: 'Copy it now: IDRIS keeps only a fingerprint of it and cannot show it again.' }));
    try { field.select(); } catch (e) { /* the field is still there to copy by hand */ }
    return url;
  }
  /* the reviewer's side: ?review=<token> opens that one version read-only, with its comments */
  async function openReview(token) {
    const bar = mk('div', { id: 'reviewBar', role: 'region', 'aria-label': 'Review',
      style: 'position:fixed;left:12px;right:12px;bottom:12px;z-index:60;background:var(--panel,#fff);border:1px solid var(--line,#ccc);border-radius:10px;padding:10px 12px;max-height:40vh;overflow:auto;box-shadow:0 4px 18px rgba(0,0,0,.18)' });
    document.body.append(bar);
    bar.append(mk('p', { class: 'acc-muted', text: 'Opening the shared design…' }));
    const r = await api('/v1/review/' + encodeURIComponent(token), { timeout: 20000 });
    bar.replaceChildren();
    if (!r.ok || !r.d || !r.d.review) {
      bar.append(mk('b', { id: 'reviewError', text: r.status === 404 ? 'This review link is not valid: it may have expired or been revoked.'
        : r.status === 503 ? 'Review links are not available on this server.' : `The review could not be opened (HTTP ${r.status}).` }));
      return null;
    }
    const v = r.d.review;
    const part = v.payload && v.payload.part;
    let opened = false;
    for (let i = 0; i < 40 && !opened; i++) {
      const o = window.__idris && window.__idris.openPart;
      if (o) { opened = !!(part && o(part)); break; }
      await new Promise((res) => setTimeout(res, 250));
    }
    bar.append(mk('b', { id: 'reviewTitle', text: `Review · ${txt(v.name) || 'Untitled'} · v${v.version}${v.verdict ? ' · ' + v.verdict : ''} · read-only` }),
      mk('p', { class: 'acc-muted', text: opened ? 'This is the version that was shared; changes you make here are not saved to it.' : 'This shared version has no part to open.' }));
    const list = mk('ul', { class: 'acc-list', id: 'reviewComments' }, (v.comments || []).map((c) => mk('li', { text: `${txt(c.author)}: ${txt(c.text)}` })));
    bar.append(mk('div', { class: 'acc-muted', text: `Comments (${(v.comments || []).length})` }), list);
    if (v.permission === 'comment') {
      const who = mk('input', { id: 'reviewAuthor', placeholder: 'Your name', style: 'width:10em' });
      const text = mk('textarea', { id: 'reviewText', placeholder: 'Your comment (up to 2000 characters)', rows: '2', style: 'width:100%' });
      const send = mk('button', { class: 'acc-btn', type: 'button', id: 'reviewSend', text: 'Send comment' });
      const err = mk('div', { id: 'reviewSendError', class: 'acc-err' });
      send.addEventListener('click', async () => {
        err.textContent = '';
        const t = text.value.trim(); if (!t) { err.textContent = 'The comment is empty.'; return; }
        const c = await api('/v1/review/comment', { method: 'POST', body: { token, author: who.value.trim(), text: t } }).catch((e) => ({ ok: false, d: { error: e.message } }));
        if (!c.ok || !c.d || !c.d.comment) { err.textContent = (c.d && c.d.error) || 'The comment was not saved.'; return; }
        list.append(mk('li', { text: `${txt(c.d.comment.author)}: ${txt(c.d.comment.text)}` })); text.value = '';
      });
      bar.append(mk('div', { class: 'acc-row' }, who, send), text, err);
    }
    return v;
  }

  async function listDesigns() {
    const r = await api('/v1/account/designs', { auth: true });
    if (!r.ok || !r.d || r.d.success === false) throw new Error((r.d && r.d.error) || `list failed (HTTP ${r.status})`);
    state.designs = Array.isArray(r.d.designs) ? r.d.designs : [];
    paintUi();
    return state.designs;
  }

  async function refresh() {
    if (!state.cfg.enabled) return state.cfg;
    const c = getClerk();
    if (c && c.user) await syncFromClerk();
    return state.cfg;
  }

  async function init() {
    ensureUi();
    { const tok = qs.get('review'); if (tok) openReview(tok).catch(() => {}); }
    try {
      const r = await api('/v1/account/config', { timeout: 8000 });
      const cfg = r.ok && r.d ? r.d : {};
      // fail closed: only an explicit enabled:true from our own server turns the button on
      state.cfg = { enabled: cfg.enabled === true,
        publishable_key: cfg.publishable_key || '', auth: cfg.auth || 'clerk', database: cfg.database || null };
    } catch (e) {
      state.cfg = { enabled: false };
    }
    const wantSignIn = qs.get('signin') === '1';
    if (!state.cfg.enabled) {
      paintUi();
      if (wantSignIn) { const panel = document.getElementById('accountPanel'); if (panel) { panel.hidden = false; paintPanel(); } }
      return;
    }
    paintUi();
    if (wantSignIn) {
      const panel = document.getElementById('accountPanel'); if (panel) { panel.hidden = false; paintPanel(); }
      try { await ensureClerk(); if (getClerk() && getClerk().user) { await syncFromClerk(); await listDesigns(); paintPanel(); } } catch (e) { showError(e); }
      return;
    }
    if (window.Clerk) {
      try {
        await ensureClerk();
        if (getClerk() && getClerk().user) await syncFromClerk();
      } catch (e) { /* sign-in click will report a useful error */ }
    }
  }

  window.IDRIS_ACCOUNT = {
    config: () => Object.assign({}, state.cfg),
    state: () => ({ enabled: !!state.cfg.enabled, authenticated: !!state.account, user: state.account,
      designs: state.designs.slice(), error: state.error }),
    refresh,
    signIn: signInFlow,
    signOut,
    getToken: freshToken,
    saveDesign,
    listDesigns,
    openDesign,
    fetchAccount,
    showHistory,
    makeReviewLink,
    openReview,
    deleteDesign,
    deleteAccount,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { init(); });
  else init();
})();
