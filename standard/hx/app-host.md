# App-host cases

`app-host.cases.json` says what a kit's `OuroApp` does, step by step: each step is something that happens to the host and the effects that must follow, in order. Every kit replays all of them. The rules come from the [app-host decision](../../docs/decisions/2026-12-29-app-host.md); `§` below is a section of it.

`src/app-host-reference.mts` is a small host that passes them all. It keeps no clock, store, lock or screen, so read it when a case surprises you, but don't ship it. `test/app-host-reference.test.mts` breaks each of its rules in turn and requires a case to fail.

## Reading a case

- `parts`, at the top of the file, is the app's own screen parts. Give them to `screenCatalog` before the first case.
- `input` is what happened. `expect.effects` is everything the host does about it, in order. An empty list means it does nothing yet.
- `expect.state` lists only what changed in that step. `phase`, `revision` and `generation` are the reference's own names, so a kit may skip any it doesn't keep; the effects are what count.
- `generation` in a `job-result` says which brain asked for the job: 1 for the first, 2 for the next.
- `report` is for the app's error report. Its wording isn't part of the cases.
- Read and write the file with `parseAppHostJson` and `stringifyAppHostJson` from `src/app-host.mts`. Times are signed 64-bit whole numbers (§4), and `JSON.parse` rounds some of them.

| Input | What happened |
|---|---|
| `open` | The app opened. With the lock, `store` is what the host read; `inBack` says the system opened it in the back. With `"lock": "busy"` it read nothing, and `errand` is what it was opened for. |
| `lock-acquired` | The lock came. `store` is read afresh: another process may have changed all of it. |
| `message`, `event` | Something the brain should hear. `drawn` is the tree that was on the screen when the person acted. It stays in the host. |
| `reply` | What the brain sent back, good or not. |
| `job-result`, `job-timeout` | A job ended, or ran past its limit. |
| `inbox-arrived` | Another process put an entry in the inbox. |
| `brain-fault` | The brain stopped. |
| `time-up` | The platform is about to put the app to sleep. |
| `clock` | Time passed. `ran` is how much of it the app was running, in milliseconds, since the last `clock`, or since the message in flight was sent if that's later. |

`start`, where there is one, is what to send if a new brain is needed. The host fills in `now` and `link`.

## The rules

**What goes next**
- One message is with the brain at a time. The rest wait in the order they came.
- Nothing is sent without the lock. With it, everything waiting is sent, in the back as well.
- An errand is given when nothing else is waiting, one at a time.

**The lock**
- An app in the back lets go when nothing waits to be sent and no job holds the lock. A job holds it if it changes the store (`STORE_JOBS`), or if a wake, an errand, a link or a push in the back led to it. A request that began in front doesn't.
- A wake, an entry in the inbox, a link or a push takes the lock again. Other `device` changes wait for the next time.
- At `time-up` the host stops the jobs that hold the lock and lets go at once, because iOS ends an app that sleeps with one. The brain hears `cancelled` when the app is back. A job that would change the store and comes without the lock is answered `locked`.
- When another tab asks to carry on, the host tells its brain that the app has gone to the back, so it lets go by the same rules.

**The store and the inbox**
- Each change that lands moves the store's revision on. A different revision when the lock comes back means the brain is out of date: it is dropped, with its jobs, waiting answers and wake. Events, links and what the system said wait for the new one.
- The brain says when an errand is done, with `errandsDone`. Its entry goes once every save in that same reply has landed. If one doesn't, the entry stays; the brain can try again and name it again, or the next brain gets it. So an errand can come twice, and its `id` says so.
- The link that opened the app is in each `start` until a brain has answered one. A tab without the lock leaves its link in the inbox instead, and its `start` has none.

**Jobs**
- Every job is answered once, while its brain lives. An id is used once in a brain's life: a second job with it is reported and not run.
- Cancelling one replaces an answer that's still waiting. The new answer goes to the end of the queue.
- An `App.…` job runs only if `start.capabilities` lists that exact kind.

**A reply**
- Each part stands on its own. One that fails its check is reported and left out, and the rest counts. A bad job that has an id is answered `refused`, because the brain may be waiting for it.
- A tree is checked with `replyTreeProblems`. If it fails, the last good screen stays, and that reply's `focus` and `say` go with the tree, because they are about a screen nobody sees.
- Effects come in this order: reports about its parts, then `draw`, `focus`, `say`, new jobs, cancelled ones, the inbox. `focus` counts only for an id that's on the screen by then.
- `wakeAt` replaces the last one, and a wake that was already waiting to be sent goes too.
- Something that isn't a reply doesn't count as one, so the ten seconds run on.

**Events**
- An event is checked when its turn comes, with `screenEventProblems`, against the screen as it is then and as it was `drawn`.
- `refuse-event` tells the part that no answer is coming: a switch follows the tree again, and sent words go back in their box. A brain that stops, a closing and a fallback refuse every event still waiting.
- What a person typed in a field that has gone still counts, each numbered edit once, checked against its own `drawn` tree.

**When the brain stops**
- Saves that are running go on, and the host keeps the lock for them. Other jobs are stopped.
- In a browser a new brain starts once those saves have ended. Waiting links and pushes reach it. The message the old one was working on doesn't, in case that's what stopped it, unless it was an errand.
- On a phone the app's own fallback shows, and nothing is sent again until the next launch.
- The host counts starts that haven't proved good, and saves the count before each one, because a crash takes the app with it. A start is good after a minute, or once the app has gone to the back or closed in good order. After two that weren't, the fallback shows and the count is cleared, so the next launch tries again.

**Closing**
- The brain's last reply can still save, and jobs marked `finish` run. A save already running does too. Everything else is stopped, and nothing more is sent.
