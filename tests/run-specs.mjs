/* Run every Studio browser spec, one after another, and fail if any of them fails.
 *
 * The specs started life with different default ports, so this runner hands all of them the same two origins:
 * BASE (the index.html URL) and BASE_URL (the origin). The live-activity-feed spec talks to the mock solver that
 * serves the same page and replays its fixture, so it gets FEED_BASE_URL instead.
 *
 *   python3 -m http.server 3000 &            # the Studio and its kernel/ files
 *   python3 tests/feed-mock-server.py 3001 & # the feed fixture, serving the same index.html
 *   BASE=http://127.0.0.1:3000/index.html PW=<playwright/index.mjs> node tests/run-specs.mjs
 *
 * A name on the command line runs only the specs whose file name contains it.
 */
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DIR = fileURLToPath(new URL('./', import.meta.url));
const only = process.argv.slice(2);
/* toolbar.audit clicks every tool in two states and runs for minutes; it is an audit, not a gate, so it runs
 * only when it is named on the command line. studio-real-stack needs the solver and the CAD worker (its own
 * workflow, .github/workflows/studio-real-stack.yml), so it is not run here. */
let files = readdirSync(DIR).filter((f) => f.endsWith('.spec.mjs') && !f.startsWith('toolbar.audit')
  && !f.startsWith('studio-real-stack')).sort();
if (only.length) files = files.filter((f) => only.some((o) => f.includes(o)));
if (!files.length) { console.log('no spec matched'); process.exit(1); }

const BASE = process.env.BASE || 'http://127.0.0.1:3000/index.html';
const ORIGIN = process.env.BASE_URL || 'http://127.0.0.1:3000';
const FEED = process.env.FEED_BASE_URL || 'http://127.0.0.1:3001';
const results = [];

for (const f of files) {
  const env = { ...process.env, BASE, BASE_URL: ORIGIN };
  if (f === 'live-activity-feed.spec.mjs') env.BASE_URL = FEED;
  const t0 = Date.now();
  console.log(`\n=== ${f}`);
  const code = await new Promise((done) => {
    const p = spawn(process.execPath, [DIR + f], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
    p.stdout.on('data', (d) => process.stdout.write(d));
    p.stderr.on('data', (d) => process.stderr.write(d));
    const to = setTimeout(() => { console.log(`  timeout after 420 s`); p.kill('SIGKILL'); }, 420000);
    p.on('close', (c) => { clearTimeout(to); done(c); });
  });
  results.push([f, code, Math.round((Date.now() - t0) / 1000)]);
}

const bad = results.filter(([, c]) => c !== 0);
console.log('\n================ every spec');
for (const [f, c, s] of results) console.log(`${c === 0 ? 'PASS' : 'FAIL'}  ${String(s).padStart(4)}s  ${f}`);
console.log(`\n${results.length - bad.length}/${results.length} specs passed`);
if (bad.length) process.exit(1);
