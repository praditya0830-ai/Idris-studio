/* D4 of 15 Dec 2026: Studio uses the shared kernel/sanity.mjs (same module and hash as cad_worker/sanity.mjs).
 * No hand-written regex judge of brief text: pre-build sanity uses the feature recipe + origins as contract
 * items, post-build sanity uses the kernel's measured solids, volume, bounds and holes. The three false-conflict
 * brief examples do not conflict; brief 31 built as two bodies conflicts from sanityPost; brief 34 built as a
 * housing with bore 47 and bearing 6209 conflicts from sanityPre. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3067/index.html';
const URLX = BASE + (BASE.includes('?') ? '&' : '?') + 'mode=executor';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const expectedSanityHash = (() => {
  try { return fs.readFileSync(path.join(root, 'kernel', 'sanity.sha256'), 'utf8').trim(); } catch (e) { return ''; }
})();
async function open(url) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(30000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.__errors = errors;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
  return page;
}
async function featuresTab(page) {
  await page.evaluate(() => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => /Features|Fitur/i.test(x.textContent)); if (b) b.click(); });
  await page.waitForTimeout(250);
}
async function addShapeBox(page, L, W, H) {
  await featuresTab(page);
  await page.click('[data-idris-action="shape:box"]');
  await page.waitForSelector('[data-idris-field="L"]', { timeout: 30000 });
  await page.fill('[data-idris-field="L"]', String(L));
  await page.fill('[data-idris-field="W"]', String(W));
  await page.fill('[data-idris-field="H"]', String(H));
  await page.click('[data-idris-action="form-ok"]');
  await page.waitForFunction((want) => window.__idris.partInfo() && Math.abs(window.__idris.partInfo().size[0] - want) < 0.01, L, { timeout: 180000 });
  await page.waitForTimeout(350);
}

/* 1. shared module marker, hash and catalog; old regex judge is gone */
const page = await open(URLX);
const meta = await page.evaluate(async () => {
  const html = await (await fetch(location.href)).text();
  return { hash: window.__idris.sanityHash, module: window.__idris.sanityModule, loaded: window.__idris.sanityLoaded ? window.__idris.sanityLoaded() : null,
    oldJudge: /function\s+sanityCheckText\s*\(/.test(html) || /sanityCheckText\s*\(/.test(html) };
});
check('kernel/sanity.mjs is imported and exposed by Studio', () => ok(meta.module === 'kernel/sanity.mjs' && meta.loaded && meta.loaded.module === 'kernel/sanity.mjs', JSON.stringify(meta)));
check('window.__idris.sanityHash equals kernel/sanity.sha256 (same as cad_worker/sanity.sha256)', () => ok(expectedSanityHash.length === 64 && meta.hash === expectedSanityHash && meta.loaded.hash === expectedSanityHash, JSON.stringify(meta)));
check('hashed bearing catalog is loaded', () => ok(meta.loaded && meta.loaded.catalog === true, JSON.stringify(meta)));
check('regex judge sanityCheckText is deleted from index.html', () => ok(!meta.oldJudge, 'sanityCheckText still exists'));

/* 2. the three false-conflict examples do not conflict without a recipe */
const examples = [
  'bearing 6209 (d 45, D 85, B 19) housing bore 85',
  'poros Ø50 panjang 300, flange 40×40',
  'dua komponen dibaut',
];
const ex = await page.evaluate((list) => list.map((t) => {
  const ret = window.__idris.exec.brief(t);
  const st = window.__idris.exec.state();
  return { t, retNull: ret === null, status: st.status, sanity: window.__idris.exec.sanity() };
}), examples);
for (const e of ex) {
  check(`brief example does not conflict: ${e.t}`, () => ok(e.status !== 'conflict' && !e.sanity.some((r) => r.state === 'conflict' || r.state === 'fail'), JSON.stringify(e).slice(0, 500)));
}
check('bearing example cites 6209 from catalog, no false 45 vs 85 conflict', () => {
  const s = ex[0].sanity;
  ok(s.some((r) => r.id === 'sanity:catalog_bearing' && r.state === 'cited'), JSON.stringify(s).slice(0, 500));
  ok(!s.some((r) => r.id === 'sanity:bearing_bore' && r.state === 'conflict'), JSON.stringify(s).slice(0, 500));
});

/* 3. brief 31: the agent hand builds a plate and a split into two bodies; sanityPost conflicts */
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.hidden = true; document.body.classList.remove('at-home'); });
await page.evaluate(() => { window.__idris.tools.startPart({ id: 's34plate', name: 'Plate', material: 'aluminium', features: [] }); });
await page.waitForTimeout(450);
await addShapeBox(page, 40, 60, 3);
await featuresTab(page);
await page.click('[data-idris-action="split"]');
await page.waitForSelector('[data-idris-field="at"]', { timeout: 30000 });
await page.fill('[data-idris-field="at"]', '1.5');
await page.click('[data-idris-action="form-ok"]');
await page.waitForFunction(() => window.__idris.exec.state().status === 'conflict' && window.__idris.exec.sanity().some((r) => r.id === 'sanity:body_count' && r.state === 'conflict'), null, { timeout: 180000 });
await page.waitForTimeout(350);
await page.evaluate(async () => { await window.__idris.chat('bikin bracket dari dua body terpisah'); });
await page.waitForTimeout(250);
const b31 = await page.evaluate(() => ({
  status: window.__idris.exec.state().status,
  panel: document.querySelector('#execPanel') ? document.querySelector('#execPanel').innerText : '',
  checks: document.querySelector('#cchecks') ? document.querySelector('#cchecks').innerText : '',
  sanity: window.__idris.exec.sanity(),
  log: window.__idris.actionLog().slice(-4),
  bodies: window.__idris.state.part ? window.__idris.state.part.features.filter((f) => f.type === 'split').length : 0,
}));
check('brief 31: agent split built two bodies', () => ok(b31.bodies === 1, JSON.stringify(b31).slice(0, 300)));
check('brief 31 in executor -> conflict from sanityPost', () => ok(b31.status === 'conflict' && b31.log.some((e) => e.result === 'conflict'), JSON.stringify(b31.log)));
check('brief 31 shows body_count conflict in panel and Checks', () => ok(/body_count/.test(b31.panel) && /body_count/.test(b31.checks) && /conflict/.test(b31.panel), b31.panel.slice(0, 300)));
check('brief 31 row measured 2 vs limit 1 (sanityPost)', () => ok(b31.sanity.some((r) => r.id === 'sanity:body_count' && r.state === 'conflict' && r.measured === 2 && r.limit === 1), JSON.stringify(b31.sanity)));
check('no page error on the two-body page', () => ok(!page.__errors.length, page.__errors.join(' | ')));
await page.close();

/* 4. brief 34: the agent hand builds a housing and bore 47 (origin given); bearing 6209 conflicts from sanityPre */
const page2 = await open(URLX);
await page2.evaluate(() => { const h = document.querySelector('#home'); if (h) h.hidden = true; document.body.classList.remove('at-home'); });
await page2.evaluate(() => { window.__idris.tools.startPart({ id: 's34housing', name: 'Bearing housing', material: 'aluminium', features: [] }); });
await page2.waitForTimeout(450);
await addShapeBox(page2, 100, 80, 20);
await featuresTab(page2);
const rbBeforeHole = await page2.evaluate(() => window.__idris.actionLog().filter((e) => e.action === 'rebuild').length);
await page2.click('[data-idris-action="hole"]');
await page2.waitForSelector('[data-idris-field="D"]', { timeout: 30000 });
await page2.evaluate(() => { const i = document.querySelector('[data-idris-field="D"]'); i.setAttribute('data-idris-origin', 'given'); i.setAttribute('data-idris-origin-why', 'stated in brief 34'); });
await page2.fill('[data-idris-field="D"]', '47');
await page2.fill('[data-idris-field="x"]', '0');
await page2.fill('[data-idris-field="y"]', '0');
await page2.click('[data-idris-action="form-ok"]');
await page2.waitForFunction((n) => window.__idris.actionLog().filter((e) => e.action === 'rebuild').length > n && window.__idris.state.part && window.__idris.state.part.features.length === 2, rbBeforeHole, { timeout: 180000 });
await page2.waitForTimeout(350);
const beforeBrief = await page2.evaluate(() => ({ status: window.__idris.exec.state().status, ft: window.__idris.state.part.features[1], origins: window.__idris.state.part.features[1].origins,
  sanity: window.__idris.exec.sanity() }));
check('brief 34: agent hand built housing + bore 47 with D given', () => ok(beforeBrief.ft && beforeBrief.ft.p && beforeBrief.ft.p.D === 47 && beforeBrief.origins && beforeBrief.origins.D && beforeBrief.origins.D.kind === 'given' && beforeBrief.status !== 'conflict', JSON.stringify(beforeBrief).slice(0, 500)));
const rbBeforeBrief = await page2.evaluate(() => window.__idris.actionLog().filter((e) => e.action === 'rebuild').length);
const b34 = await page2.evaluate(async () => {
  await window.__idris.chat('bikin bearing housing untuk bearing 6209, bore Ø47 mm');
  await new Promise((r) => setTimeout(r, 80));
  return { status: window.__idris.exec.state().status, panel: document.querySelector('#execPanel') ? document.querySelector('#execPanel').innerText : '',
    checks: document.querySelector('#cchecks') ? document.querySelector('#cchecks').innerText : '', sanity: window.__idris.exec.sanity(),
    log: window.__idris.actionLog().slice(-4), rebuilds: window.__idris.actionLog().filter((e) => e.action === 'rebuild').length };
});
check('brief 34 in executor -> conflict', () => ok(b34.status === 'conflict', JSON.stringify(b34).slice(0, 400)));
check('brief 34 shows bearing_bore conflict in contract panel', () => ok(/bearing_bore/.test(b34.panel) && /conflict/.test(b34.panel), b34.panel.slice(0, 300)));
check('brief 34 shows sanity row in Checks', () => ok(/bearing_bore/.test(b34.checks) && /conflict/.test(b34.checks), b34.checks.slice(0, 300)));
check('brief 34 row measured 47 vs limit 85 from sanityPre', () => ok(b34.sanity.some((r) => r.id === 'sanity:bearing_bore' && r.measured === 47 && r.limit === 85 && r.state === 'conflict'), JSON.stringify(b34.sanity)));
check('brief 34 catalog_bearing is cited, not pass', () => ok(b34.sanity.some((r) => r.id === 'sanity:catalog_bearing' && r.state === 'cited'), JSON.stringify(b34.sanity)));
check('brief 34 judge did not run the kernel again', () => ok(b34.rebuilds === rbBeforeBrief, `rebuilds ${b34.rebuilds} vs ${rbBeforeBrief}`));
check('no page error on the housing page', () => ok(!page2.__errors.length, page2.__errors.join(' | ')));
await page2.close();

/* 5. normal mode: the same sanity rows are shown in Checks and the contract/sources panel */
const page3 = await open(BASE);
await page3.evaluate(() => {
  window.__idris.exec.setSanity([
    { id: 'sanity:bearing_bore', kind: 'sanity', check: 'housing bore accepts bearing 6209', state: 'conflict', measured: 47, limit: 85, unit: 'mm', comparison: 'housing bore == D', origin: 'catalog:bearing 6209', repairable_by: 'engineer', reason: 'housing bore does not match bearing 6209 outer diameter D', suggestion_hint: 'ask the engineer which given value is right' },
    { id: 'sanity:body_count', kind: 'sanity', check: 'part is one body', state: 'pass', measured: 1, limit: 1, unit: 'bodies', comparison: 'number of bodies == 1', origin: 'computed', repairable_by: 'brain', reason: null, suggestion_hint: null },
  ]);
});
await page3.waitForTimeout(300);
const nm = await page3.evaluate(() => ({
  checks: document.querySelector('#cchecks') ? document.querySelector('#cchecks').innerText : '',
  panel: (document.querySelector('#featureSources') || document.querySelector('#sanityPanel') || {}).innerText || '',
  sanity: window.__idris.exec.sanity(),
}));
check('normal mode shows sanity rows in Checks', () => ok(/bearing_bore/.test(nm.checks) && /body_count/.test(nm.checks), nm.checks.slice(0, 300)));
check('normal mode shows sanity rows in contract panel', () => ok(/bearing_bore/.test(nm.panel) && /body_count/.test(nm.panel), nm.panel.slice(0, 300)));
await page3.close();
await browser.close();
const failed = results.filter((r) => !r[0]);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length ? 1 : 0);
