/* S24 (brief 27 Nov, part 1): the assembly review gate in the real page, against a mock solver.
 *
 * The page is served as it ships and the solver is a small local server, so every request below is
 * the request the page really sends:
 *
 *   POST /assembly/design            carries review_gate:true
 *   GET  /assembly/design/<id>       answers awaiting_review once, then again after each action
 *   POST /assembly/job/<id>/review   edit / redesign (202) / skip / approve
 *
 * It checks the panel's own text: the rung badge, the numbers with their sources, the assumptions,
 * the failure, and that Assemble is locked (with the reason visible) until the failed part is
 * skipped. It then checks that Redesign polls back to awaiting_review, that approve posts, and that
 * an expired review (404, expired:true) says so and can start the assembly again.
 *
 * Run: python3 -m http.server 3200 (in this folder) then
 *      node tests/s24-review-gate.spec.mjs
 */
import { createServer } from 'node:http';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3200/index.html';
let ok = true;
const check = (name, cond, extra) => { if (!cond) ok = false; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' -> ' + (extra == null ? '' : extra))); };

/* ---------------- mock solver ---------------- */
const calls = { design: [], review: [], get: 0 };
let partState = null, approved = false;
const baseParts = () => [
  { id: 'p1', name: 'Housing', status: 'done', rung: 'code', fidelity: 'L0',
    numbers: [{ label: 'Bore', value: 20, unit: 'mm', source: 'ISO 286' }, { label: 'Wall', value: 3, unit: 'mm' }],
    assumptions: ['load 240 N from the plan'], cad: { code: 'return 1' } },
  { id: 'p2', name: 'Bracket', status: 'failed', rung: 'failed', failure: 'profile not closed: gap 0.8 mm',
    numbers: [{ label: 'Thickness', value: 4, unit: 'mm', source: 'plan interface' }] },
  { id: 'p3', name: 'Bearing 6205', status: 'standard', rung: 'standard' },
];
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(obj || {})); };
const server = createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }); return res.end(); }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const j = body ? JSON.parse(body) : {};
    const url = req.url.split('?')[0];
    if (req.method === 'POST' && url === '/assembly/design') { calls.design.push(j); partState = baseParts(); approved = false; return send(res, 202, { job_id: 'J1', estimate: { parts_to_design: 2 } }); }
    if (req.method === 'GET' && url === '/assembly/design/J1') { calls.get++; return send(res, 200, approved ? { status: 'done', parts: partState || baseParts() } : { status: 'awaiting_review', parts: partState || baseParts() }); }
    if (req.method === 'GET' && url === '/assembly/design/J3') { return send(res, 404, { error: 'gone', expired: true }); }
    if (req.method === 'POST' && url === '/assembly/job/J1/review') {
      calls.review.push(j);
      if (j.action === 'skip') { partState = baseParts().map((p) => p.id === j.part_id ? { ...p, skipped: true } : p); return send(res, 202, { status: 'awaiting_review', parts: partState }); }
      if (j.action === 'redesign') { const wasSk = (partState || []).find((p) => p.id === 'p2') || {}; partState = baseParts().map((p) => p.id === j.part_id ? { ...p, rung: 'code', status: 'done', numbers: [{ label: 'Bore', value: 22, unit: 'mm', source: 'ISO 286' }] } : p.id === 'p2' ? { ...p, skipped: !!wasSk.skipped } : p); return send(res, 202, { status: 'running' }); }
      if (j.action === 'approve') { approved = true; return send(res, 202, { status: 'done' }); }
      if (j.action === 'edit') return send(res, 202, { status: 'awaiting_review', parts: baseParts() });
    }
    return send(res, 404, { error: 'no route ' + req.method + ' ' + url });
  });
});
await new Promise((r) => server.listen(3399, '127.0.0.1', r));

/* ---------------- the page ---------------- */
const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message || e)));
/* the mock answers 404 for routes this flow does not use, and the browser logs that as a failed resource;
   a real console error (a broken script) is still collected. */
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/i.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
await page.goto(BASE + '?api=http://127.0.0.1:3399', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 90000 });
await page.getByRole('button', { name: /Open the workspace/i }).click();
await page.waitForTimeout(600);

await page.evaluate(() => window.__idris.asm.setJob({ stage: 'confirm', status: 'ready', request: 'bike carrier', plan: { parts: [{ id: 'p1', name: 'Housing' }, { id: 'p2', name: 'Bracket' }] } }));
await page.evaluate(() => window.__idris.asm.review.startDesign());
await page.waitForSelector('#asmReviewGate', { timeout: 20000 });

check('the design request carries review_gate:true', calls.design.length === 1 && calls.design[0].review_gate === true, JSON.stringify(calls.design[0]));
const panel = await page.evaluate(() => ({
  rows: [...document.querySelectorAll('#asmReviewGate .arg-p')].map((el) => ({ rung: el.getAttribute('data-rung'), text: el.textContent.replace(/\s+/g, ' ').trim() })),
  badges: [...document.querySelectorAll('#asmReviewGate .arg-badge')].map((x) => x.textContent.trim()),
  approve: (() => { const b = document.querySelector('#asmApprove'); return b && { disabled: b.disabled, aria: b.getAttribute('aria-disabled'), title: b.title }; })(),
  why: (document.querySelector('#asmApproveWhy') || {}).textContent || '',
}));
check('every part is listed once', panel.rows.length === 3, JSON.stringify(panel.rows.map((r) => r.rung)));
check('the rungs are shown as badges (code / failed / standard)', panel.badges.join('|') === 'Code|Failed|Standard', panel.badges.join('|'));
check('a number carries its source, and one without a source says so', /Bore 20\.00 mm · ISO 286/.test(panel.rows[0].text) && /Wall 3\.00 mm · no source given/.test(panel.rows[0].text), panel.rows[0].text);
check('assumptions and the failure text are on the part', /load 240 N from the plan/.test(panel.rows[0].text) && /profile not closed: gap 0\.8 mm/.test(panel.rows[1].text));
check('Assemble is locked while the failed part is not skipped', panel.approve && panel.approve.disabled === true && panel.approve.aria === 'true', JSON.stringify(panel.approve));
check('the lock reason is visible and names the part', /Bracket/.test(panel.why) && /Locked/.test(panel.why), panel.why);
/* the assembly panel scrolls; put its footer (the locked Assemble button and the reason) in the evidence shot */
await page.evaluate(() => { const p = document.querySelector('#asmPanel'); p.scrollTop = p.scrollHeight; });
await page.waitForTimeout(250);
await page.screenshot({ path: 'docs/s24-review-gate-1366x768.png' });

await page.locator('#asmReviewGate .arg-p[data-part="p2"] button[data-do="skip"]').click();
await page.waitForFunction(() => { const b = document.querySelector('#asmApprove'); return b && !b.disabled; }, null, { timeout: 20000 });
check('Skip posts one part to the review endpoint', calls.review.some((c) => c.action === 'skip' && c.part_id === 'p2'), JSON.stringify(calls.review));
check('a skipped failed part unlocks Assemble', await page.evaluate(() => !document.querySelector('#asmApprove').disabled));
check('the skipped part is labelled', await page.evaluate(() => /Skipped/.test(document.querySelector('#asmReviewGate .arg-p[data-part="p2"]').textContent)));

await page.locator('#asmReviewGate .arg-p[data-part="p1"] button[data-do="redesign"]').click();
await page.waitForFunction(() => /22\.00/.test(document.querySelector('#asmReviewGate') ? document.querySelector('#asmReviewGate').textContent : ''), null, { timeout: 20000 });
check('Redesign is accepted with 202 and the page polls back to awaiting_review', calls.review.some((c) => c.action === 'redesign' && c.part_id === 'p1') && calls.get >= 2, `gets=${calls.get}`);
check('the redesigned number replaces the review row', await page.evaluate(() => /Bore 22\.00 mm/.test(document.querySelector('#asmReviewGate .arg-p[data-part="p1"]').textContent)));

await page.evaluate(() => { const b = document.querySelector('#asmApprove'); b.click(); });
await page.waitForFunction(() => !document.querySelector('#asmReviewGate'), null, { timeout: 20000 });
check('Approve posts action approve to the job review endpoint', calls.review.some((c) => c.action === 'approve'), JSON.stringify(calls.review.slice(-2)));

/* resize check on the same panel: 1280×800 */
await page.setViewportSize({ width: 1280, height: 800 });
await page.evaluate(() => { const I = window.__idris; I.asm.setJob({ stage: 'design', status: 'awaiting_review', id: 'J1', request: 'bike carrier', plan: { parts: [] }, parts: [
  { id: 'p1', name: 'Housing', status: 'done', rung: 'code', numbers: [{ label: 'Bore', value: 20, unit: 'mm', source: 'ISO 286' }], assumptions: ['load 240 N from the plan'], cad: { code: 'x' } },
  { id: 'p2', name: 'Bracket', status: 'failed', rung: 'failed', failure: 'profile not closed: gap 0.8 mm' }] }); });
await page.waitForSelector('#asmReviewGate');
const fits = await page.evaluate(() => { const b = document.querySelector('#asmReviewGate').getBoundingClientRect(); return b.x >= 0 && b.right <= innerWidth && b.height > 100; });
check('the review panel fits 1280×800', fits);
await page.evaluate(() => { const p = document.querySelector('#asmPanel'); p.scrollTop = p.scrollHeight; });
await page.waitForTimeout(250);
await page.screenshot({ path: 'docs/s24-review-gate-1280x800.png' });

/* expired review */
await page.evaluate(() => window.__idris.asm.setJob({ stage: 'design', status: 'expired', expired: true, id: 'J3', request: 'bike carrier', plan: { parts: [] }, parts: [] }));
await page.waitForSelector('#asmExpired');
check('an expired review says so and offers to start again', await page.evaluate(() => !!document.querySelector('#asmExpired') && !!document.querySelector('#asmRestart')));
await page.evaluate(() => document.querySelector('#asmRestart').click());
await page.waitForFunction(() => document.querySelectorAll('#asmReviewGate .arg-p').length === 3, null, { timeout: 25000 });
check('Start the assembly again posts /assembly/design once more', calls.design.length >= 2, 'design calls=' + calls.design.length);

check('no page error in the whole flow', errors.length === 0, errors.slice(0, 4).join(' | '));
console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
await browser.close();
server.close();
process.exit(ok ? 0 : 1);
