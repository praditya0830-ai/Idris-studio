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
    if (!state.account) {
      panel.append(mk('p', { class: 'acc-muted', text: 'Sign in with Clerk to keep your designs with your account.' }));
      panel.append(mk('div', { class: 'acc-row' },
        mk('button', { class: 'acc-btn', id: 'accountSignInBtn', type: 'button', text: state.busy ? 'Signing in…' : 'Sign in' })));
      const signIn = panel.querySelector('#accountSignInBtn');
      if (signIn) signIn.addEventListener('click', () => signInFlow().catch((e) => showError(e)));
      return;
    }
    const who = state.account.email || state.account.name || state.account.id || 'Signed in';
    panel.append(mk('p', { id: 'accountWho', 'data-account-email': state.account.email || '', text: `Signed in as ${who}` }));
    panel.append(mk('div', { class: 'acc-row' },
      mk('button', { class: 'acc-btn', id: 'accountSaveBtn', type: 'button', text: state.busy ? 'Saving…' : 'Save current design' }),
      mk('button', { class: 'acc-btn', id: 'accountRefreshBtn', type: 'button', text: 'Refresh saved designs' }),
      mk('button', { class: 'acc-btn', id: 'accountSignOutBtn', type: 'button', text: 'Sign out' })));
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
          mk('button', { class: 'acc-btn', type: 'button', 'data-open-design': d.id || '', text: 'Open' })))));
      panel.querySelectorAll('[data-open-design]').forEach((b) => b.addEventListener('click', () => openDesign(b.dataset.openDesign).catch((e) => showError(e))));
    } else {
      panel.append(mk('p', { class: 'acc-muted', id: 'accountDesignsEmpty', text: 'No saved designs yet.' }));
    }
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

  async function signInFlow() {
    state.busy = true; state.error = '';
    try {
      const c = await ensureClerk();
      if (!c.user) {
        if (typeof c.openSignIn === 'function') await c.openSignIn();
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
    try {
      const r = await api('/v1/account/config', { timeout: 8000 });
      const cfg = r.ok && r.d ? r.d : {};
      // fail closed: only an explicit enabled:true from our own server turns the button on
      state.cfg = { enabled: cfg.enabled === true,
        publishable_key: cfg.publishable_key || '', auth: cfg.auth || 'clerk', database: cfg.database || null };
    } catch (e) {
      state.cfg = { enabled: false };
    }
    if (!state.cfg.enabled) { paintUi(); return; }
    paintUi();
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
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { init(); });
  else init();
})();
