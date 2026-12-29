# App-host reference

`cases.json` is a portable driver transcript: each case supplies inputs to the pure reference step and lists the effects and selected host state expected after each input. `checkReferenceCases` in `src/app-host-reference.mts` checks that the declared rule labels appear and replays every step; `test/app-host-reference.test.mts` checks the vector and detects expectation drift. The labels are not proof of rule-level sensitivity: there is no mutation test showing that breaking each individual rule fails its corresponding case.

## Boundaries and assumptions

- This is a test oracle, not a runtime: it owns no clock, storage, process, screen, lock, or job executor. Its outputs describe what a kit host should do.
- Event and tree inputs and rendering are deliberately absent. The app-host decision refers event/tree shapes to the screen record (§§3, 8); these cases do not claim conformance for them.
- App-defined jobs are considered supported only when their exact `App.…` kind appears in `start.capabilities`. The decision names app-defined job kinds (§5) but does not specify a capability naming scheme; exact matching is this reference's explicit assumption.
- Timestamps are signed 64-bit millisecond integers (§4). JavaScript hosts must use `parseAppHostJson` and `stringifyAppHostJson` from `src/app-host.mts`; ordinary `JSON.parse` rounds some valid timestamps and the validator rejects those rounded values. The protocol cases include values beyond JavaScript's safe-integer boundary.
- An inbox errand with no requested jobs is complete on its reply. If it requests writes, all requested writes must succeed; failed paths remain pending until a successful replacement for that path. This follows the decision's delete-after-write rule (§7) and is exercised by `errand-requires-all-writes`.
- Repeated-start history counts failures while a `start` message is in flight, is cleared when `start` replies successfully, and is bounded to one minute. Later faults while processing other messages do not count as failed starts (decision §8).
- A sleep interval does not advance the watchdog; the unchanged-store return path reacquires the lock and resumes queued work. The vector covers this in `foreground-watchdog-and-sleep` (decision §8).
