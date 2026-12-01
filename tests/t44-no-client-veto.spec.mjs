/* T44: no keyword in the browser holds a design brief back (rule 1, Arya, 1 Dec 2026).
 *
 * The live finding: a rocket-nozzle brief that named LEAP 71's computational rocket engines never reached /chat. Studio
 * showed "Computational engineering is not available yet" at the door and a "Continue with parametric design" chip that
 * asked for power, speed and ratio (the MVP gearbox text), because `handleText` returned after referenceNote/methodNote
 * whenever the gearbox parser (`parseText`) found no power/rpm/ratio in the sentence.
 *
 * What this file pins, through the real composer (Enter in #inp -> hackless send -> handleText -> POST /chat):
 *   a-f  a sentence that names a method, a standard, or a rpm/ratio number MUST produce a POST /chat carrying the whole
 *        sentence, and the job's six-stage bar must be drawn; the honest note about the method or the standard is shown
 *        beside the answer, after the job started, and never instead of it;
 *   g    a real gearbox sentence still goes to the gearbox reader, and no rule A job is started for it.
 *
 * Evidence for the PR: docs/no-client-veto-network.txt lists the POST /chat body of every sentence, and
 * docs/no-client-veto-<key>-1366.png is the 1366 px view of the chat pane after each one.
 *
 *   BASE=http://127.0.0.1:3001/index.html PW=<playwright/index.mjs> node tests/t44-no-client-veto.spec.mjs
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://127.0.0.1:3001/index.html';
const PW = process.env.PW || 'playwright';
const { chromium } = await import(PW);
const DOCS = fileURLToPath(new URL('../docs/', import.meta.url));
const ESTIMATE = { minutes_low: 1, minutes_high: 3, estimate_s: 60, class: 'simple', limit: null,
  basis: 'initial range (no design measured yet)' };
const STAGES = ['read', 'research', 'calculate', 'concept', 'variants', 'show_and_choose'];
const PART = { job_id: 'job-t44', status: 'running', stage: 'research', eta: ESTIMATE,
  stages: STAGES.map((s) => ({ stage: s, state: s === 'read' ? 'done' : s === 'research' ? 'running' : 'not_run' })),
  events: [{ step: 'plan', stage: 'read', status: 'pass', message: 'stage read finished', round: 0 }] };

/* the sentences Arya gave (a-f), plus the real gearbox (g) that must keep the gearbox path */
const BRIEFS = [
  ['uji-a', "Design a rocket nozzle for a 5 kN thrust engine, bell contour, in the style of LEAP 71's " +
            'computational rocket engines', /computational engineering is not available yet/i],
  ['topology', 'Design a topology-optimised bracket for 3 kN, aluminium, LPBF',
    /topology optimisation \(organic\) is not available yet/i],
  ['generative', 'Generative design of a lattice drone arm, 250 mm',
    /topology optimisation \(organic\) is not available yet/i],
  ['organic', 'Organic, bionic bike stem in the style of LEAP 71',
    /computational engineering is not available yet/i],
  ['standard', 'Design a flange per AGMA 2001 bolt pattern', /AGMA 2001 is not available yet/i],
  ['impeller', 'Design a pump impeller, 3000 rpm, ratio of outlet to inlet diameter 2', null],
];
const GEARBOX = 'Design a gearbox, 15 kW, 1500 rpm, ratio 8';

let pass = 0; const fails = []; const evidence = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what); };

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];

async function open(sentence, jobId) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const posted = [];
  page.on('request', (r) => {
    if (r.method() !== 'POST' || !/\/chat$/.test(new URL(r.url()).pathname)) return;
    try { posted.push(r.postDataJSON()); } catch (e) { posted.push({ message: '<unreadable body>' }); }
  });
  await page.route('**/health', (route) => route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, solver_version: 'mock' }) }));
  await page.route('**/chat', (route) => {
    const body = route.request().postDataJSON() || {};
    const gearbox = /gearbox/i.test(String(body.message || ''));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(gearbox
      ? { success: true, intent: 'set_params', answer: 'The gearbox reader owns this sentence: power 15 kW, ratio 8.',
          provider: 'test', params: {}, actions: [], rejected: [], select: null, compare: null }
      : { success: true, intent: 'discuss', route: 'design_job', answer: 'Rule A runs this brief as a job.',
          provider: 'test', params: {}, actions: [], rejected: [], select: null, compare: null,
          job_id: jobId, status: 'queued', poll: '/design/job/' + jobId, stages: STAGES, stage_count: 6,
          concept_count: 5, estimate: ESTIMATE, eta_s: 60, plan: { stages: STAGES, stage_count: 6 } }) });
  });
  await page.route('**/design/job/' + jobId, (route) => route.fulfill({ status: 200,
    contentType: 'application/json', body: JSON.stringify({ ...PART, job_id: jobId }) }));
  await page.goto(BASE + '?api=http://mock.local', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
  await page.evaluate(() => {
    const home = document.querySelector('#home'); if (home) { if (home.hide) home.hide(); else home.remove(); }
    document.body.classList.remove('at-home');
    if (typeof setChat === 'function') setChat(true);
  });
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important} #learn{display:none!important}' });
  /* the composer's own path: Enter in #inp */
  await page.evaluate((t) => {
    const inp = document.querySelector('#inp');
    inp.value = t;
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  }, sentence);
  return { page, posted };
}

for (const [key, sentence, noteRe] of BRIEFS) {
  const jobId = 'job-t44-' + key;
  const { page, posted } = await open(sentence, jobId);
  try {
    await page.waitForFunction(() => document.querySelectorAll('#procBar li').length === 6, null, { timeout: 90000 });
  } catch (e) {
    fails.push(`${key}: the six-stage bar is drawn`);
    console.log(`  FAIL ${key}: the six-stage bar is drawn\n       ${await page.evaluate(() => (document.querySelector('#chat') || {}).innerText || '').then((t) => t.slice(-300))}`);
    evidence.push(`POST /chat  ${sentence}\n  -> ${JSON.stringify((posted[0] || {}).message || null)}\n  stages=0  (no bar)\n`);
    await page.close();
    continue;
  }
  const info = await page.evaluate(() => ({
    stages: document.querySelectorAll('#procBar li').length,
    chat: (document.querySelector('#chat') || {}).innerText || '',
    notes: [...document.querySelectorAll('#chat .warnbox')].map((x) => x.innerText).join(' | '),
    chips: [...document.querySelectorAll('#chat .chip')].map((c) => c.innerText),
  }));
  const bodies = posted.map((b) => String((b && b.message) || ''));
  check(`${key}: the whole sentence reached POST /chat`, () => ok(bodies.some((m) => m.includes(sentence)), JSON.stringify(bodies)));
  check(`${key}: the job's six stages are drawn`, () => ok(info.stages === 6, 'stages=' + info.stages));
  if (noteRe) {
    /* the note comes after the job started, and the reply is still there: it did not replace the answer */
    const atNote = info.chat.search(noteRe);
    const atReply = info.chat.search(/Rule A runs this brief as a job\./);
    check(`${key}: the note is shown after the answer, not instead of it`, () => {
      ok(atReply >= 0, 'job reply missing from the chat: ' + info.chat.slice(-200));
      ok(atNote > atReply, `note at ${atNote} is not after the reply at ${atReply}`);
    });
  }
  check(`${key}: no "Continue with parametric design" chip and no power/speed/ratio question`, () =>
    ok(!info.chips.some((c) => /parametric|parametrik|power, speed|daya, putaran/i.test(c)), JSON.stringify(info.chips)));
  evidence.push(`POST /chat  ${sentence}\n  -> ${JSON.stringify((posted[0] || {}).message || null)}\n` +
    `  stages=${info.stages}  note=${JSON.stringify(info.notes.split(' | ')[0] || '')}\n` +
    `  chat=${JSON.stringify(info.chat.replace(/\s*\n\s*/g, ' | ').slice(-400))}\n`);
  await page.screenshot({ path: DOCS + `no-client-veto-${key}-1366.png` });
  await page.close();
}

{
  const { page, posted } = await open(GEARBOX, 'job-t44-gearbox');
  await page.waitForFunction(() => /gearbox reader/i.test((document.querySelector('#chat') || {}).innerText || ''), null, { timeout: 60000 });
  const bodies = posted.map((b) => String((b && b.message) || ''));
  check('g: a real gearbox still reaches POST /chat', () => ok(bodies.some((m) => m.includes(GEARBOX)), JSON.stringify(bodies)));
  const bars = await page.evaluate(() => document.querySelectorAll('#procBar li').length);
  check('g: no rule A job is started for a gearbox', () => ok(bars === 0, 'found ' + bars + ' stages'));
  evidence.push(`POST /chat  ${GEARBOX}\n  -> ${JSON.stringify((posted[0] || {}).message || null)}\n  stages=${bars}\n`);
  await page.screenshot({ path: DOCS + 'no-client-veto-gearbox-1366.png' });
  await page.close();
}

check('no page errors', () => ok(errors.length === 0, errors.join('\n')));
writeFileSync(DOCS + 'no-client-veto-network.txt',
  'Every sentence below was typed in the composer of this build and produced the POST /chat request shown.\n' +
  'The /chat answer is a fixture (route "design_job" for a-f, the gearbox reader for g), so nothing was spent.\n' +
  'The chat tail after each request is quoted: the answer first, then the note, then the running job.\n\n' +
  evidence.join('\n'));
await browser.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { console.log(fails.map((f) => '  - ' + f).join('\n')); process.exit(1); }
