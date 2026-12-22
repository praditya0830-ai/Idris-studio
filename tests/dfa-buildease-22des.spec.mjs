/* Design for assembly in the Studio (22 Dec 2026, Tim solver; UI of solver #219 IDRIS Buildease).
 * A housing + cover with 4 × M6 (Auto Assembly, mock fastener catalog), then the DFA dialog. With SOLVER set (a local
 * solver URL) the real solver answers; without it, the answers the real solver gave on 22 Dec (solver main 61d7bf9,
 * tests/fixtures/dfa/*.json) are replayed, and the request the Studio sends must equal the recorded request. Hand values:
 *   Base (base part, always needed) 1 · Cover: no / no / yes (separate for service) 1 · 4 × ISO 4762 M6: no / no / no 0
 *   N_min = 2 of 6 parts; the 4 bolts are the candidates (fasteners); with handling 1.5 s + insertion 2 s for every
 *   part, t_ma = 6 × 3.5 = 21 s and E = 2 × 3 / 21 = 0.2857.
 * Checks: rows come from the assembly (3 part numbers, bolts marked fastener, base marked base); IDRIS answers no
 * question itself (unanswered -> no N_min); the answers give N_min 2, the candidates and E; answers are kept. */
import { readFileSync } from 'node:fs';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const CAT = JSON.parse(readFileSync(new URL('../kernel/fastener-catalog.json', import.meta.url), 'utf8'));
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.setDefaultTimeout(600000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (route) => { const u = route.request().url(); if (u.startsWith('http://127.0.0.1') || u.startsWith('http://localhost')) return route.continue(); return route.fulfill({ status: 404, body: '{}' }); });
await page.route('**/catalog/**', async (route) => { const url = route.request().url();
  if (url.includes('/catalog/fastener')) { const Mz = decodeURIComponent((url.match(/size=([^&]+)/) || [])[1]); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, ...CAT.sizes[Mz] }) }); }
  if (url.includes('bolt-check')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"findings":[]}' });
  return route.fulfill({ status: 404, body: '{}' }); });
const DFA = { un: JSON.parse(readFileSync(new URL('./fixtures/dfa/unanswered.json', import.meta.url), 'utf8')), ans: JSON.parse(readFileSync(new URL('./fixtures/dfa/answered.json', import.meta.url), 'utf8')) };
const sentDfa = [];
const sameParts = (a, b) => JSON.stringify((a.parts || []).map(({ name, fastener_spec, ...r }) => r)) === JSON.stringify((b.parts || []).map(({ name, fastener_spec, ...r }) => r));
if (!process.env.SOLVER) await page.route('**/solve/dfa_assembly', (route) => { const b = JSON.parse(route.request().postData() || '{}'); sentDfa.push(b);
  const fx = sameParts(b, DFA.ans.request) ? DFA.ans : sameParts(b, DFA.un.request) ? DFA.un : null;
  return route.fulfill(fx ? { status: 200, contentType: 'application/json', body: JSON.stringify(fx.response).replace(/ISO 4762 M6×16/g, b.parts[2].name) } : { status: 400, contentType: 'application/json', body: JSON.stringify({ ok: false, errors: ['request differs from the recorded one: ' + JSON.stringify(b)] }) }); });
await page.goto(BASE + (process.env.SOLVER ? (BASE.includes('?') ? '&' : '?') + 'api=' + encodeURIComponent(process.env.SOLVER) : '')); await page.waitForFunction(() => !!window.__idris && !!window.__idris.manual, null, { timeout: 60000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const N = 2, pitch = 60, S = N * pitch + 40;
const holes = (type) => { const out = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) out.push({ id: `h${i}_${j}`, type: 'hole', p: type === 'tap'
  ? { type: 'tap', M: 'M6', depthMode: 'value', depth: 12, x: (i - (N - 1) / 2) * pitch, y: (j - (N - 1) / 2) * pitch }
  : { type: 'clear', M: 'M6', series: 'medium', depthMode: 'thru', depth: 10, x: (i - (N - 1) / 2) * pitch, y: (j - (N - 1) / 2) * pitch } }); return out; };
const box = (H) => ({ id: 'b1', type: 'shape', p: { kind: 'box', L: S, W: S, H, x: 0, y: 0, z: 0, op: 'add' } });
await page.evaluate((f) => window.__idris.tools.startPart({ name: 'Base', material: 'aluminium', features: f }), [box(20), ...holes('tap')]);
await page.waitForFunction(() => window.__idris.partInfo() && window.__idris.partInfo().vol > 0);
await page.click('#newCompBtn');
await page.evaluate((f) => { const p = window.__idris.manual.part(); p.name = 'Cover'; p.features = f; return window.__idris.rebuild(); }, [box(10), ...holes('clear')]);
await page.waitForFunction(() => window.__idris.partInfo() && window.__idris.partInfo().vol > 0);
await page.click('#finishCompBtn');
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.info && a.info.length === 2 && a.info.every((x) => x.ok); });

for (let i = 0; i < 60; i++) { await page.evaluate(() => window.__idris.asm.auto()); if (await page.evaluate(() => !!window.__idris.asm.state().alignment)) break; await page.waitForTimeout(500); }
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a.alignment && a.info.length === a.comps.length; });
await page.click('#assyDfa'); await page.waitForTimeout(500);
const rowsTxt = await page.evaluate(() => [...document.querySelectorAll('#dfaTable tr')].slice(1).map((tr) => tr.innerText.replace(/\s+/g, ' ')));
check('one row per part number: base, cover, the bolt (qty 4, fastener)', () => ok(rowsTxt.length === 3 && /\(base part\)/.test(rowsTxt[0]) && /fastener/.test(rowsTxt[2]) && /\b4\b/.test(rowsTxt[2]), JSON.stringify(rowsTxt)));
await page.click('#dfaRun'); await page.waitForSelector('#dfaSummary, #dfadlg .warnbox.bad', { timeout: 30000 });
let sum = await page.evaluate(() => document.querySelector('#dfadlg .tool-out').innerText);
check('unanswered: IDRIS does not answer for you, so no theoretical minimum', () => ok(/theoretical minimum not computed/.test(sum) && /not answered for/.test(sum), sum.slice(0, 300)));
const set = async (row, k, v) => page.selectOption(`#dfaTable tr:nth-child(${row + 2}) select[data-dfa="${k}"]`, v);
await set(1, 'moves_relative', 'no'); await set(1, 'different_material', 'no'); await set(1, 'separate_for_service', 'yes');
await set(2, 'moves_relative', 'no'); await set(2, 'different_material', 'no'); await set(2, 'separate_for_service', 'no');
for (const r of [0, 1, 2]) { await page.fill(`#dfaTable tr:nth-child(${r + 2}) input[data-dfa="handling_s"]`, '1.5'); await page.fill(`#dfaTable tr:nth-child(${r + 2}) input[data-dfa="insertion_s"]`, '2'); }
await page.click('#dfaRun'); await page.waitForFunction(() => /theoretical minimum 2/.test((document.querySelector('#dfaSummary') || {}).innerText || ''), null, { timeout: 30000 }).catch(() => null);
sum = await page.evaluate(() => document.querySelector('#dfadlg .tool-out').innerText);
check('answered: 6 parts, theoretical minimum 2', () => ok(/6 parts \(3 part numbers\) · theoretical minimum 2/.test(sum), sum.slice(0, 300)));
check('the 4 bolts are the candidates, as fasteners', () => ok(/4 × ISO 4762 M6[^:]*: fastener/.test(sum), sum));
check('DFA index E = 2 × 3 / 21 = 0.286', () => ok(/= 0\.286/.test(sum) && /21\.0 s/.test(sum), sum.slice(0, 400)));
const kept = await page.evaluate(() => Object.keys(window.__idris.asm.state().dfa || {}).length);
check('the answers are kept with the assembly', () => ok(kept >= 2, String(kept)));
check('no page error', () => ok(!errs.length, errs.slice(0, 3).join(' | ')));
await browser.close();
const failed = results.filter((x) => !x[0]);
console.log(`\ndfa-buildease-22des: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
