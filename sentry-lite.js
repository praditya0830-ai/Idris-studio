/* IDRIS Studio → Sentry, errors only (20 Dec 2026, Arya: "Pasang Sentry di IDRIS").
 * A small client of Sentry's envelope API instead of the 80 KB SDK, so the page loads nothing from a third-party CDN
 * and every field that leaves the browser is written here:
 *   sent  — error type, scrubbed message, stack frames (file, function, line, column), page path, Studio release;
 *   never — the brief, chat text, design numbers, part files, query strings, cookies, local storage, user details.
 * Off unless <meta name="idris-sentry-dsn"> holds a DSN (it is public by design: Sentry's own browser SDK ships it to
 * every visitor). Only the official Studio host sends; at most 20 events per page load, each distinct error once.
 * A failure here never reaches the page. Quota guard on Sentry's side: allowed domains + spike protection. */
(() => {
  try {
    const metaDsn = document.querySelector('meta[name="idris-sentry-dsn"]');
    const dsn = String(window.__idrisSentryDsn || (metaDsn && metaDsn.content) || '').trim();
    const hosts = window.__idrisSentryHosts || ['praditya0830-ai.github.io'];
    if (!dsn || !hosts.includes(location.hostname)) return;
    const u = new URL(dsn), key = u.username, project = u.pathname.replace(/^\/+|\/+$/g, '');
    if (!key || !/^\d+$/.test(project)) return;
    const endpoint = `${u.protocol}//${u.host}/api/${project}/envelope/?sentry_key=${encodeURIComponent(key)}&sentry_version=7&sentry_client=idris-lite%2F1.0`;
    const relMeta = document.querySelector('meta[name="idris-release"]');
    const release = (relMeta && relMeta.content) || undefined;
    const MAX = 20, seen = new Set(); let sent = 0;
    const scrub = (t) => {
      let s = String(t == null ? '' : t);
      s = s.replace(/\b(sk-[\w-]{8,}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}|bearer\s+[\w.-]{12,})/gi, '[secret]');
      s = s.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]');
      s = s.replace(/(['"`“”])([^'"`“”]{24,}?)\1/g, (m, q) => `${q}[text]${q}`);
      s = s.replace(/(?:\d+(?:[.,]\d+)?\s*(?:mm|kw|kn|n|rpm|nm|mpa|kg|g|°)?[\s,x×/]*){6,}/gi, '[numbers] ');
      return s.length > 300 ? s.slice(0, 300) + '…' : s;
    };
    const frames = (stack) => {
      const out = [];
      for (const line of String(stack || '').split('\n').slice(0, 40)) {
        const m = line.match(/^\s*at (?:(.*?) \()?(.*?):(\d+):(\d+)\)?\s*$/) || line.match(/^\s*(.*?)@(.*?):(\d+):(\d+)\s*$/);
        if (!m) continue;
        out.push({ function: (m[1] || '?').slice(0, 80), filename: String(m[2]).split(/[?#]/)[0].slice(0, 200), lineno: +m[3], colno: +m[4], in_app: true });
      }
      return out.reverse();                       /* Sentry wants the oldest call first */
    };
    const send = (type, value, stack, tags) => {
      try {
        if (sent >= MAX) return;
        const k = `${type}|${value}|${String(stack || '').slice(0, 300)}`; if (seen.has(k)) return; seen.add(k); sent++;
        const id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).replace(/[^0-9a-f]/gi, '').padEnd(32, '0').slice(0, 32).toLowerCase();
        const ev = { event_id: id, timestamp: Date.now() / 1000, platform: 'javascript', level: 'error', environment: 'production', release, logger: 'idris-studio',
          exception: { values: [{ type: String(type || 'Error').slice(0, 80), value: scrub(value), stacktrace: { frames: frames(stack) } }] },
          tags: { path: location.pathname, ...(tags || {}) }, request: { url: location.origin + location.pathname }, sdk: { name: 'idris-lite', version: '1.0' } };
        const body = JSON.stringify({ event_id: id, sent_at: new Date().toISOString() }) + '\n' + JSON.stringify({ type: 'event' }) + '\n' + JSON.stringify(ev);
        fetch(endpoint, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain;charset=UTF-8' } }).catch(() => {});
      } catch (e) { /* Sentry is an observer: it never breaks the page */ }
    };
    window.addEventListener('error', (e) => { const er = e.error; send((er && er.name) || 'Error', (er && er.message) || e.message, er && er.stack, { kind: 'onerror' }); });
    window.addEventListener('unhandledrejection', (e) => { const r = e.reason; send((r && r.name) || 'UnhandledRejection', (r && r.message) || String(r), r && r.stack, { kind: 'promise' }); });
    /* errors the Studio catches and shows in the chat (they never reach window.onerror) */
    window.idrisReport = (err, where) => send((err && err.name) || 'Error', (err && err.message) || String(err), err && err.stack, { kind: 'caught', where: String(where || '').slice(0, 40) });
  } catch (e) { /* no reporting, the Studio runs as before */ }
})();
