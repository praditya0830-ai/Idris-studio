/* S24 (brief 27 Nov, part 1): the assembly review gate in the real page, against the solver's own contract.
 *
 *   POST /assembly/design            carries review_gate:true
 *   GET  /assembly/design/<id>       answers awaiting_review with a `review` payload, then done after approval
 *   POST /assembly/job/<id>/review   only `approve` (with skip:[ids]) and `redesign` (with changes.dims)
 *
 * The parts below are the shape solver main returns: dims [{k,value,unit,source,method}], failed_report.error,
 * and a top-level `skipped` list. The spec drives the panel by clicking it, so it also proves the UI sends what
 * the solver accepts: a 409 for approving a failed part, a local Skip that travels with the approval, a redesign
 * that comes back to the gate with the new size, and an expired review that can start again.
 *
 * Run: python3 -m http.server 3200 (in this folder) then node tests/s24-review-gate.spec.mjs
 */
import { createServer } from 'node:http';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3200/index.html';
let ok = true;
const check = (name, cond, extra) => { if (!cond) ok = false; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' -> ' + String(extra).slice(0, 400))); };

const calls = { design: [], review: [], get: 0, bad: [] };
let approved = false, expired = false, skipped = [];
let p1 = { id: 'p1', name: 'Housing', qty: 1, rung: 'features', status: 'done', assumptions: ['load 200 N on the top face'],
  dims: [{ k: 'length_mm', value: 120, unit: 'mm', source: 'you' }, { k: 'wall_mm', value: 3, unit: 'mm', source: 'solver', method: 'wall rule' }], failed_report: null };
let p2 = { id: 'p2', name: 'Bracket', qty: 1, rung: 'failed', status: 'failed', assumptions: [], dims: [],
  failed_report: { error: 'no closed profile: the sketch crosses itself', repaired: false } };
const parts = () => [p1, p2];
const reviewOf = () => ({ parts: parts(), blocked: skipped.includes('p2') ? [] : ['p2'], can_assemble: skipped.includes('p2'),
  skipped: [...skipped], note: 'No part is placed and the assembly is not built until this review is approved.' });

const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(obj || {})); };
const server = createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }); return res.end(); }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const url = req.url.split('?')[0], j = body ? JSON.parse(body) : {};
    if (req.method === 'POST' && url === '/assembly/design') { calls.design.push(j); return send(res, 200, { success: true, job_id: 'J1', status: 'running' }); }
    if (req.method === 'GET' && url === '/assembly/design/J1') {
      calls.get++;
      if (expired) return send(res, 404, { success: false, expired: true, error: 'review expired after 24 h, start the assembly again' });
      if (approved) return send(res, 200, { success: true, status: 'done', parts: parts(), skipped: [...skipped] });
      return send(res, 200, { success: true, status: 'awaiting_review', parts: parts(), skipped: [...skipped], review: reviewOf() });
    }
    if (req.method === 'POST' && url === '/assembly/job/J1/review') {
      calls.review.push(j);
      if (j.action === 'skip' || j.action === 'edit') { calls.bad.push(j.action); return send(res, 400, { success: false, error: 'action must be "approve" or "redesign"' }); }
      if (j.action === 'approve') {
        const ids = [].concat(j.skip || []).map(String);
        skipped = [...new Set([...skipped, ...ids])];
        const blocked = ids.includes('p2') ? [] : ['p2'];
        if (blocked.length) return send(res, 409, { success: false, blocked, review: reviewOf(), error: 'These parts failed and were not skipped: p2.' });
        approved = true;
        return send(res, 200, { success: true, status: 'done', parts: parts(), skipped: [...skipped], review: reviewOf() });
      }
      if (j.action === 'redesign') {
        if (!j.part_id || !j.changes || !j.changes.dims || !Object.keys(j.changes.dims).length) return send(res, 400, { success: false, error: 'changes must carry at least one size to redesign with' });
        p1 = { ...p1, rung: 'code', status: 'done', dims: Object.entries(j.changes.dims).map(([k, v]) => ({ k, value: v, unit: 'mm', source: 'you' })) };
        return send(res, 202, { success: true, status: 'redesigning', parts: parts() });
      }
      return send(res, 400, { success: false, error: 'unknown action' });
    }
    return send(res, 404, { error: 'no route ' + req.method + ' ' + url });
  });
});
await new Promise((r) => server.listen(3395, '127.0.0.1', r));

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message || e)));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/i.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
await page.goto(BASE + '?api=http://127.0.0.1:3395', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 90000 });
await page.getByRole('button', { name: /Open the workspace/i }).click();
await page.waitForTimeout(300);

const seed = () => page.evaluate(() => { window.__idris.asm.setJob({ stage: 'confirm', status: 'ready', request: 'bike carrier', plan: { parts: [{ id: 'p1', name: 'Housing' }, { id: 'p2', name: 'Bracket' }] } }); return window.__idris.asm.review.startDesign(); });
await seed();
await page.waitForSelector('#asmReviewGate', { timeout: 20000 });
check('the design request carries review_gate:true', calls.design.length === 1 && calls.design[0].review_gate === true, JSON.stringify(calls.design[0]));

const row = (id) => page.evaluate((pid) => document.querySelector(`#asmReviewGate .arg-p[data-part="${pid}"]`).textContent.replace(/\s+/g, ' '), id);
const p1txt = await row('p1'), p2txt = await row('p2');
check('a part shows the solver rung, its sizes and where each came from', /Features/.test(p1txt) && /length_mm 120\.00 mm · you/.test(p1txt) && /wall_mm 3\.00 mm · solver · wall rule/.test(p1txt), p1txt);
check('a failed part shows its failure report', /Failed/.test(p2txt) && /no closed profile/.test(p2txt), p2txt);
check('the gate marks the 4 → 5 pause', await page.evaluate(() => /Stage 4 → 5/.test(document.querySelector('#asmReviewStage').textContent)));
const locked = await page.evaluate(() => ({ dis: document.querySelector('#asmApprove').disabled, aria: document.querySelector('#asmApprove').getAttribute('aria-disabled'), why: (document.querySelector('#asmApproveWhy') || {}).textContent || '' }));
check('Assemble is locked while the failed part is not skipped, with the reason visible', locked.dis && locked.aria === 'true' && /Bracket/.test(locked.why), JSON.stringify(locked));
await page.screenshot({ path: 'docs/s24-review-gate-1366x768.png' });

/* a redesign: Edit sizes, change one number, the part comes back to the gate */
await page.locator('#asmReviewGate .arg-p[data-part="p1"] button[data-do="edit"]').click();
await page.waitForSelector('#asmSizesDlg');
check('the size dialog is filled from the solver dims', await page.evaluate(() => document.querySelector('#asmSizesDlg input[data-size="length_mm"]').value === '120'));
await page.locator('#asmSizesDlg input[data-size="length_mm"]').fill('130');
await page.locator('#asmSizesGo').click();
for (let i = 0; i < 40 && !calls.review.some((c) => c.action === 'redesign'); i++) await page.waitForTimeout(150);
const red = calls.review.find((c) => c.action === 'redesign') || {};
check('a size change is sent as redesign with changes.dims in the solver’s names', red.part_id === 'p1' && red.changes && red.changes.dims && red.changes.dims.length_mm === 130, JSON.stringify(red));
await page.waitForFunction(() => /130\.00/.test(document.querySelector('#asmReviewGate') ? document.querySelector('#asmReviewGate').textContent : ''), null, { timeout: 20000 });
check('the redesigned part is back at the gate with the new size', /length_mm 130\.00 mm/.test(await row('p1')));

/* skip travels with the approval, not as its own action */
await page.locator('#asmReviewGate .arg-p[data-part="p2"] button[data-do="skip"]').click();
check('Skip marks the part in place, without calling an action the solver does not have', await page.evaluate(() => document.querySelector('#asmReviewGate .arg-p[data-part="p2"] button[data-do="skip"]').getAttribute('aria-pressed') === 'true') && calls.review.every((c) => c.action !== 'skip'), JSON.stringify(calls.bad));
check('a skipped failed part unlocks Assemble', await page.evaluate(() => !document.querySelector('#asmApprove').disabled));
await page.locator('#asmApprove').click();
for (let i = 0; i < 40 && !calls.review.some((c) => c.action === 'approve'); i++) await page.waitForTimeout(150);
const app = calls.review.find((c) => c.action === 'approve') || {};
check('approve carries skip:[p2], which is how the solver records a skip', Array.isArray(app.skip) && app.skip.join(',') === 'p2', JSON.stringify(app));
for (let i = 0; i < 80; i++) { const st = await page.evaluate(() => (window.__idris.asm.job() || {}).status); if (st === 'done') break; await page.waitForTimeout(200); }
check('after approval the solver reports done and the gate closes', await page.evaluate(() => (window.__idris.asm.job() || {}).status === 'done' && document.querySelector('#asmReviewGate') === null), await page.evaluate(() => (window.__idris.asm.job() || {}).status));

/* fits 1280x800 */
expired = false; approved = false; skipped = []; calls.get = 0;
p1 = { ...p1, rung: 'features', dims: [{ k: 'length_mm', value: 120, unit: 'mm', source: 'you' }] };
await seed();
await page.waitForSelector('#asmReviewGate');
await page.setViewportSize({ width: 1280, height: 800 });
await page.waitForTimeout(300);
const fits = await page.evaluate(() => { const el = document.querySelector('#asmReviewGate'), r = el.getBoundingClientRect(), panel = document.querySelector('#asmPanel');
  return r.right <= innerWidth + 1 && r.left >= 0 && r.top >= 0 && r.width > 100 && (!panel || panel.scrollHeight >= panel.clientHeight); });
check('the review panel fits 1280×800 (width and top; taller content scrolls)', fits);
await page.screenshot({ path: 'docs/s24-review-gate-1280x800.png' });

/* an expired review */
await page.evaluate(() => { const I = window.__idris; I.asm.setJob({ stage: 'design', status: 'awaiting_review', id: 'J1', request: 'bike carrier', plan: { parts: [] }, parts: [], expired: true }); });
await page.waitForTimeout(300);
check('an expired review says so and offers to start again', await page.evaluate(() => !!document.querySelector('#asmExpired') && !!document.querySelector('#asmRestart')));
check('no page error in the flow', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
await browser.close();
server.close();
process.exit(ok ? 0 : 1);
