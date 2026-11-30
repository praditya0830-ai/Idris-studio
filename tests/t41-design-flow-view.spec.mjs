/* T41: the design flow is one bar, read from the job's own stage table, and every stage can be opened.
 *
 * The two payloads are real jobs, dumped from the engine (tests/fixtures/design-flow/job-part.json is rule A's six
 * stages from design_job; job-assembly.json is a big assembly's nine stages from assembly_ext). Only the AI writer
 * and the search were test doubles, exactly as the engine's own tests run them.
 *
 *   1. a part job shows 6 stages, the estimate above the bar, and no second bar in the job panel;
 *   2. each of the 6 stages opens: research shows its URLs, calculate its labelled numbers, concept its reasons,
 *      variants their rung and analysis state;
 *   3. an assembly job shows 9 stages, and the three the job did not run are grey with a reason;
 *   4. one screenshot per opened stage, at 1366x768 (part) and 1280x800 (assembly).
 *
 *   BASE=http://127.0.0.1:3031/index.html PW=/tmp/pw2/node_modules/playwright/index.mjs node tests/t41-design-flow-view.spec.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://127.0.0.1:3031/index.html';
const PW = process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const part = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/design-flow/job-part.json', import.meta.url))));
const asm = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/design-flow/job-assembly.json', import.meta.url))));
const DOCS = fileURLToPath(new URL('../docs/', import.meta.url));
const ESTIMATE = { minutes_low: 1, minutes_high: 3, estimate_s: 60, class: 'simple', limit: null,
  basis: 'initial range (no design measured yet)' };

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what); };

const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors = [];

async function open(viewport) {
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.route('**/chat', (route) => route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ success: true, intent: 'discuss', answer: 'Opening the design job.', provider: 'test',
      job_id: part.job_id, estimate: ESTIMATE, stage: 1, stage_name: 'Brief', params: {}, rejected: [],
      select: null, compare: null }) }));
  await page.route('**/design/job/' + part.job_id, (route) => route.fulfill({ status: 200,
    contentType: 'application/json', body: JSON.stringify(part) }));
  await page.goto(BASE + '?api=http://mock.local', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
  await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.hide ? h.hide() : h.remove(); document.body.classList.remove('at-home'); });
  /* the "now" dot pulses; a still frame is taken with the animations off, and a pulsing element is never "stable" */
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' });
  return page;
}
const stageCount = (page) => page.evaluate(() => document.querySelectorAll('#procBar li').length);
const stageNames = (page) => page.evaluate(() => [...document.querySelectorAll('#procBar li button')].map((b) => b.getAttribute('data-stage')));
const openStage = async (page, name) => {
  await page.click(`#procBar button[data-stage="${name}"]`);
  await page.waitForFunction((n) => {
    const d = document.querySelector('#procDetail');
    const b = document.querySelector(`#procBar button[data-stage="${n}"]`);
    return d && !d.hidden && b && b.getAttribute('aria-expanded') === 'true';
  }, name);
  return page.locator('#procDetail').innerText();
};
const shot = async (page, file) => { writeFileSync(DOCS + file, await page.locator('#proc').screenshot({ animations: 'disabled' })); };

/* ---------------------------------------------------------------- a part: 6 stages, every one opened */
const page = await open({ width: 1366, height: 768 });
await page.evaluate(() => window.__idris.chat('bracket L 120 x 80 x 6 mm aluminium, CNC, 5 mm wall'));
await page.waitForFunction(() => document.querySelectorAll('#procBar li').length === 6, null, { timeout: 90000 });
const names = await stageNames(page);
check('a part job shows rule A\'s six stages', () => ok(names.join(',') === 'read,research,calculate,concept,variants,show_and_choose', names.join(',')));
const est = await page.locator('#procEst').innerText();
check('the estimate is above the bar', () => ok(/estimate|perkiraan/i.test(est) && /min/.test(est), 'procEst: ' + est));
const tl = await page.locator('#jobPanel .job-tl').count();
check('the job panel draws no second bar', () => ok(tl === 0, 'found ' + tl + ' .job-tl'));

const readTxt = await openStage(page, 'read');
check('read shows the request it read', () => ok(/bracket L 120 x 80 x 6 mm/i.test(readTxt), readTxt.slice(0, 300)));
await shot(page, 'design-flow-part-1366-1-read.png');

const researchTxt = await openStage(page, 'research');
const hrefs = await page.evaluate(() => [...document.querySelectorAll('#procDetail a')].map((a) => a.getAttribute('href')));
check('research lists its sources with URLs', () => ok(/Sources|Sumber/i.test(researchTxt) && hrefs.some((h) => /example\.org/.test(h)), researchTxt.slice(0, 200) + ' hrefs=' + hrefs.join(',')));
await shot(page, 'design-flow-part-1366-2-research.png');

const calcTxt = await openStage(page, 'calculate');
check('calculate shows labelled numbers', () => ok(/given|dari kamu|computed|dihitung|assumed|diasumsikan/i.test(calcTxt) && /=/.test(calcTxt), calcTxt.slice(0, 300)));
await shot(page, 'design-flow-part-1366-3-calculate.png');

const conceptTxt = await openStage(page, 'concept');
check('concept shows why each concept was written', () => ok(/Folded sheet|Gusseted plate|Cast corner|Welded T|Bolted angle/.test(conceptTxt), conceptTxt.slice(0, 300)));
await shot(page, 'design-flow-part-1366-4-concept.png');

const variantsTxt = await openStage(page, 'variants');
check('variants show their rung and analysis state', () => ok(/features|code|DFM/i.test(variantsTxt), variantsTxt.slice(0, 300)));
await shot(page, 'design-flow-part-1366-5-variants.png');

const choiceTxt = await openStage(page, 'show_and_choose');
check('choose says it waits for the engineer', () => ok(/waiting|menunggu|choose|pilih/i.test(choiceTxt), choiceTxt.slice(0, 300)));
await shot(page, 'design-flow-part-1366-6-show_and_choose.png');
await page.screenshot({ path: DOCS + 'design-flow-part-1366.png' });
await page.close();

/* ---------------------------------------------------------------- an assembly: 9 stages, 3 not_run with a reason */
const apage = await open({ width: 1280, height: 800 });
await apage.evaluate((job) => window.__idris.asm.setJob({ ...job, stage: 'design', status: 'done', eta: job.eta_s,
  elapsed: job.elapsed_s, request: job.request }), asm);
await apage.waitForFunction(() => document.querySelectorAll('#procBar li').length === 9, null, { timeout: 60000 });
const anames = await stageNames(apage);
check('an assembly job shows rule C\'s nine stages', () => ok(anames.join(',') === 'brief,references,assembly_plan,part_design,joining_manufacturing,subassembly_review,simulation,dfm,outputs', anames.join(',')));
const aest = await apage.locator('#procEst').innerText();
check('the assembly estimate sits above the bar', () => ok(/estimate|perkiraan/i.test(aest), 'procEst: ' + aest));
const notrun = await apage.evaluate(() => [...document.querySelectorAll('#procBar li.notrun button')].map((b) => b.getAttribute('data-stage')));
check('the stages the job did not run are grey', () => ok(notrun.join(',') === 'references,simulation,dfm', notrun.join(',')));
for (const [i, n] of anames.entries()) {
  const t = await openStage(apage, n);
  if (n === 'references' || n === 'simulation' || n === 'dfm') {
    check(`${n} says why it did not run`, () => ok(t.length > 30 && /not run|tidak dijalankan|no .*step|tidak dianalisis/i.test(t), t.slice(0, 300)));
  }
  await shot(apage, `design-flow-assembly-1280-${i + 1}-${n}.png`);
}
await apage.screenshot({ path: DOCS + 'design-flow-assembly-1280.png' });
await apage.close();

check('no page errors', () => ok(errors.length === 0, errors.join('\n')));
await browser.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
