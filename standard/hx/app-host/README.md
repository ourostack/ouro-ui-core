# App-host reference

`cases.json` is a portable driver transcript: each case supplies inputs to the pure reference step and lists the effects and selected host state expected after each input. `checkReferenceCases` in `src/app-host-reference.mts` replays every step and checks that each rule has a case. `test/app-host-reference.test.mts` tests expectation drift and injects one regression per rule, requiring a covered case to fail each mutant.

## Boundaries and assumptions

- This is a test oracle, not a runtime: it owns no clock, storage, process, screen, lock, or job executor. Its outputs describe what a kit host should do.
- `parts` at the top of `cases.json` is the app's own screen parts. Give them to `screenCatalog` before the first case.
- An `event` input holds the message and `drawn`, the tree that was on the screen when the person acted, just as the app sent it. `drawn` stays in the host: it is never sent. The host checks the event with `screenEventProblems` when its turn comes, so a reply that arrives first can change the answer.
- `refuse-event` tells the part that its event won't be answered: a switch follows the tree again, and sent words go back in their box. A brain that stops, and an app that can't open, refuse every event still waiting. The cases don't say why an event was refused; `screens.cases.json` tests that.
- The last `change` from a field that has gone is checked against its own `drawn` tree and counts once (screen decision §9). If the field comes back, it can do so again.
- A tree that fails its check is reported and not drawn. The same reply's `focus` and `say` are dropped, because they are about a screen nobody sees. Its `jobs`, `cancel` and `wakeAt` count (decision §8).
- `focus` counts only for an id on the screen once the reply's tree is drawn; otherwise it is reported. The effects come in this order: `draw`, `focus`, `say`, then the jobs.
- A new brain's first reply draws its own screen. Until then the last one stays.
- App-defined jobs are considered supported only when their exact `App.…` kind appears in `start.capabilities`. The decision names app-defined job kinds (§5) but does not specify a capability naming scheme; exact matching is this reference's explicit assumption.
- Timestamps are signed 64-bit millisecond integers (§4). JavaScript hosts must use `parseAppHostJson` and `stringifyAppHostJson` from `src/app-host.mts`; ordinary `JSON.parse` rounds some valid timestamps and the validator rejects those rounded values. The protocol cases include values beyond JavaScript's safe-integer boundary.
- An inbox errand with no requested jobs is complete on its reply. If it requests writes, all requested writes must succeed; failed paths remain pending until a successful replacement for that path. This follows the decision's delete-after-write rule (§7) and is exercised by `errand-requires-all-writes`.
- Repeated-start history counts failures while a `start` message is in flight, is cleared when `start` replies successfully, and is bounded to one minute. Later faults while processing other messages do not count as failed starts (decision §8).
- A sleep interval does not advance the watchdog; the unchanged-store return path reacquires the lock and resumes queued work. The vector covers this in `foreground-watchdog-and-sleep` (decision §8).
