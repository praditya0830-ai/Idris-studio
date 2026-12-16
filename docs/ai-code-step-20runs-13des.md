# `ai-code-step` flakiness: 20-run timing record and stable wait (L6, 15 Dec 2026)

## How it was measured

`tests/ai-code-step-timing-probe.mjs` runs the same two fixtures and page as `tests/ai-code-step.spec.mjs`
against the static Studio (`python3 -m http.server`), in headless Chromium. For each run it records from
`page.goto` start (ms): first tree row, live box, eleven rows, ten clean rows, eleven visible rows, live box gone,
failed-step card, and settled. It also records the kernel rebuild log (`window.__idris.actionLog()`).

Command (4 chunks of 5 runs appended; same script, `RUN_START`/`RUNS`):

    RUNS=20 BASE_URL=http://127.0.0.1:3064/index.html PW=<playwright/index.mjs> \\
      node tests/ai-code-step-timing-probe.mjs

20 runs of each fixture = 40 page builds recorded, 0 timeouts. Each build produced 13 rebuilds
(the ten feature steps plus the AI code step and the two final rebuilds), 480 rebuild entries total.

## Result (ms from start, 20 runs per fixture)

| mark | valid min | valid median | valid max | empty min | empty median | empty max |
|---|---:|---:|---:|---:|---:|---:|
| first row | 470 | 569 | 746 | 486 | 582 | 856 |
| `#liveBox` appears | 470 | 569 | 746 | 486 | 582 | 856 |
| **11 rows in DOM** | 803 | **1027** | 1233 | 784 | **992** | 1370 |
| 10 clean rows | 803 | 1027 | 1233 | 784 | 992 | 1370 |
| **11 rows visible / settled** | 14855 | **15773** | 18482 | 14168 | **14839** | 15992 |
| `#liveBox` gone | 14855 | 15773 | 18482 | 14168 | 14839 | 15992 |
| `#treeFailed` card | — | — | — | 14168 | 14839 | 15992 |

The spec's old wait was `li.length === 11`: **median 1.0 s**, range 0.78–1.37 s. That condition is true
**~15× earlier** than the stable end state: median 15.7 s (valid) and 14.8 s (empty), max 18.5 s locally.
The eleven `li` rows are in the DOM from the first live frame; rows after `liveLimit` are hidden while the real
kernel rebuilds the prefix one step at a time (each rebuild 0.1–1.5 s, median 0.4 s; ~13 rebuilds per build).
So the old spec read a half-built tree (hidden rows and an unfinished failed card), and its second scenario
`#treeFailed.innerText()` waited for the whole live animation. On a busy runner that live replay took 172 s, more
than the 120 s timeout. Raising the timeout alone would only hide that the spec was waiting for the wrong state.

### Second cause found while recording: Home focus race

Before the probe skipped Home, 3 of 10 recorded runs stayed at `rows: 0` until timeout. The page is at Home until
`storeInit().finally()` calls `goHome()` and schedules `$('#homeAsk').focus()` 60 ms later. The spec filled `#inp`
and pressed Enter in that window, so the key went to Home's empty input/none of the chat call happened (`chatCalls:
[]`, `lastChat: null`). That also ends in a 120 s timeout with no rows. The spec now opens the documented test
deep link `?ws` (which sets `skipHome` and never calls `goHome()`) and waits for `window.__idris` and `#inp`
before typing. That does not change the page behaviour under test; it removes the startup race.

## The fix

`tests/ai-code-step.spec.mjs` now calls `waitTreeSettled(page, { failed })` before assertions. It waits, with
100 ms polling and a 300 s cap (enough for the busy-runner 172 s observed), for the stable state:

- 11 rows exist and **all 11 are visible** (no hidden rows left by live replay);
- `#liveBox` is absent and `#cchecks` does not say "rebuilding";
- valid case: 0 failed rows and no `#treeFailed` card;
- empty case: exactly 1 failed row (the eleventh), the first ten clean, and `#treeFailed` exists.

All original assertions stay: 11 nodes, last node names AI code step and helical cooling channel, no failed
card, real build with 0 failed rows, no refused tree, reason text, "Not validated: <shape> missing" badge, ten
features kept and shown, no page errors. The second case's early check is stronger (it checks the settled
11-row/1-failed state, not just ten clean rows). The timeout cap is a safety net, not the fix: the wait condition
itself now reads a stable state.

Local check after the change: `ai-code-step.spec.mjs` -> 10 passed, 0 failed. Probe after `?ws` and the ready
wait: 20/20 runs for both fixtures settled, 0 timeouts.
