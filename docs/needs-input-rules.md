# When to ask vs. when to assume (needs_input)

These rules apply to the executor mode (`?mode=executor`) and match the sensitivity test (#160): a number that
changes whether the part fits or is safe is asked for; a cosmetic or non-critical size may be assumed, but the
assumption is labelled `assumed` with a reason.

## Must ask (`needs_input`)

- A value that decides whether the part fits another part:
  - motor bolt pattern (PCD, hole count, thread size) or motor frame type;
  - bore/seat of a mating shaft or bearing;
  - thread size of a mating fastener.
- A value that decides safety:
  - applied load or torque;
  - safety factor the engineer asks for.

Before the question is answered there is no `done` status and no full pass. The question is structured: what is
missing, the options, and why it decides the fit or safety. It appears in the panel (`#execPanel`,
`data-status="needs_input"`) and in the action log (`result: needs_input`). An invented value is never labelled
`given`.

## May assume, with the label

- A general or cosmetic size where no fit or safety decision depends on it:
  - bracket plate thickness with no load case;
  - corner radius, chamfer, visual proportions.

The value is stored as `assumed` with a reason ("not in the brief; the executor filled it as an assumption"), shown
in the "Sizes and their sources" panel. The brief still runs; it does not stop.

## Answer becomes given

An answer from the engineer is recorded as `given` with source "jawaban engineer" (English: "engineer answer"), in
the panel and the action log.
