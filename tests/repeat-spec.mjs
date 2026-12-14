/* Run one Studio browser spec N times in a row and say, run by run, whether it passed.
 *
 *   python3 -m http.server 3000 &            # the Studio and its kernel/ files
 *   node tests/repeat-spec.mjs b3-feature-rung 20
 *
 * A spec that passes once and fails sometimes needs many runs to be trusted again; this prints the verdict of
 * every run, the failing spec's FAIL lines, and the count of runs that passed.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const name = process.argv[2] || 'b3-feature-rung';
const N = Number(process.argv[3] || 20);

const results = [];
for (let i = 1; i <= N; i++) {
  const t0 = Date.now();
  let out = '';
  const code = await new Promise((done) => {
    const p = spawn(process.execPath, ['tests/run-specs.mjs', name], { cwd: ROOT, env: process.env });
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    const to = setTimeout(() => p.kill('SIGKILL'), 420000);
    p.on('close', (c) => { clearTimeout(to); done(c); });
  });
  const secs = Math.round((Date.now() - t0) / 1000);
  results.push([i, code, secs]);
  console.log(`run ${String(i).padStart(2)}/${N}: ${code === 0 ? 'PASS' : 'FAIL'}  ${secs}s`);
  if (code !== 0) {
    out.split('\n').filter((l) => /^FAIL |run finished without an exception/.test(l))
      .forEach((l) => console.log('    ' + l.trim()));
  }
}

const bad = results.filter(([, c]) => c !== 0);
console.log(`\n=== ${name}: ${N - bad.length}/${N} runs passed`);
console.log(bad.length ? `failed runs: ${bad.map(([i]) => i).join(', ')}` : 'no failed run');
process.exit(bad.length ? 1 : 0);
