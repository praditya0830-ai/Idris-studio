/* What does the page draw while a feature part is built? Report only, no assertion, exit 0.
 *
 * This is the evidence for the b3 read-timing fix of 14 Dec 2026: it opens the Studio as it was on main, sends the
 * same 6-step plate, and prints every step caption the page draws together with the tree of that same render.
 *
 *   python3 -m http.server 3000 &
 *   node tests/b3-stable-read-probe.mjs
 */
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const CAD = {
  title: 'Mounting plate', material: 'steel', read_by: 'IDRIS feature recipe (validated)',
  feature_template: 'plate', feature_origin: 'template', shape_class: 'prismatic',
  feature_tree: [
    { id: 'base', type: 'sketch', p: { prof: 'rect', W: 120, Hh: 80, plane: 'XY', at: 'value', off: 0, u: 0, v: 0 } },
    { id: 'body', type: 'push', p: { sketch: 'base', dist: 8, op: 'add' } },
    { id: 'hole1', type: 'hole', p: { D: 9, x: 42, y: 22, depthMode: 'thru' } },
    { id: 'hole2', type: 'hole', p: { D: 9, x: 42, y: -22, depthMode: 'thru' } },
    { id: 'hole3', type: 'hole', p: { D: 9, x: -42, y: -22, depthMode: 'thru' } },
    { id: 'hole4', type: 'hole', p: { D: 9, x: -42, y: 22, depthMode: 'thru' } }
  ],
  numbers: [{ k: 'length_mm', value: 120, unit: 'mm', source: 'you' }], missing: []
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
await page.addInitScript((cad) => {
  const of = window.fetch;
  window.fetch = async (u, o) => {
    const url = typeof u === 'string' ? u : (u && u.url) || '';
    if (/\/chat$/.test(url) && o && String(o.method || 'GET').toUpperCase() === 'POST') {
      return new Response(JSON.stringify({ success: true, intent: 'discuss', answer: 'probe', cad,
        rung: 'features', fidelity: 'features', numbers: cad.numbers, not_checked: [] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return of(u, o);
  };
}, CAD);
await page.addInitScript(() => {
  window.__p = { caps: [] };
  const snap = () => {
    const e = document.querySelector('#liveBox .lb-step'), ol = document.querySelector('#cadLeft ol.pft');
    if (!e || !ol) return;
    const lis = [...ol.children];
    const rec = { t: String(e.textContent || '').replace(/\s+/g, ' ').trim(),
      rows: lis.filter((li) => !li.hidden).length, all: lis.length };
    const last = window.__p.caps[window.__p.caps.length - 1];
    if (last && last.t === rec.t) window.__p.caps[window.__p.caps.length - 1] = rec;
    else window.__p.caps.push(rec);
  };
  /* observe(document), not documentElement: at init-script time the document can still have no root element */
  new MutationObserver(snap).observe(document,
    { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
});

await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.fill('#inp', 'design a mounting bracket plate 120x80x8 with 4 holes M8');
await page.press('#inp', 'Enter');
/* a timeline every 400 ms, so "no caption" cannot be confused with "the page was never asked" */
const timeline = [];
for (let i = 0; i < 60; i++) {
  const s = await page.evaluate(() => ({
    box: !!document.querySelector('#liveBox'),
    cap: String((document.querySelector('#liveBox .lb-step') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    rows: document.querySelectorAll('#cadLeft ol.pft li:not([hidden])').length,
    all: document.querySelectorAll('#cadLeft ol.pft li').length,
    done: String((document.querySelector('#doneMark') || {}).textContent || ''),
    live: !!(window.__idris && window.__idris.state.part && window.__idris.state.part.tree && window.__idris.state.part.tree.live),
    caps: (window.__p && window.__p.caps.length) || 0,
    reduced: !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches),
  }));
  timeline.push(s);
  if (s.caps >= 4 && !s.box) break;
  if (i === 59) break;
  await new Promise((r) => setTimeout(r, 400));
}
const reduced = timeline.length ? timeline[0].reduced : null;
const caps = await page.evaluate(() => (window.__p && window.__p.caps) || []);
const tree = await page.evaluate(() => {
  const ol = document.querySelector('#cadLeft ol.pft');
  return ol ? [...ol.children].map((li) => (li.hidden ? 'hidden' : 'shown') + ': ' + String(li.innerText || '').replace(/\s+/g, ' ').trim()) : [];
});
await browser.close();

console.log(`prefers-reduced-motion: reduce = ${reduced}`);
console.log('timeline (400 ms apart):');
timeline.forEach((s, i) => console.log(`  ${String(i * 0.4).padStart(4)}s box=${s.box ? 'yes' : 'no '} caption="${s.cap}" rows=${s.rows}/${s.all} live=${s.live} caps=${s.caps} done="${s.done}"`));
console.log('\nevery step caption the page drew (tree at that same render):');
caps.forEach((c, i) => console.log(`  ${String(i + 1).padStart(2)}. ${c.t}  | tree rows ${c.rows} shown of ${c.all}`));
const wrong = caps.filter((c) => /^Step \d+\/(\d+)/.test(c.t) && c.t.match(/^Step \d+\/(\d+)/)[1] !== '6');
console.log(`\ncaptions: ${caps.length}, captions that name a total other than 6: ${wrong.length}`);
if (wrong.length) console.log(`first wrong caption: "${wrong[0].t}" with ${wrong[0].rows} shown of ${wrong[0].all} tree rows`);
console.log('tree at the end:');
tree.forEach((t) => console.log('  ' + t));
