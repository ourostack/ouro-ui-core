# App-host cases

`app-host.cases.json` says what a kit's `OuroApp` does, step by step: each step is something that happens to the host and the effects that must follow, in order. Every kit replays all of them. The rules come from the [app-host decision](../../docs/decisions/2026-12-29-app-host.md); `§` below is a section of it.

`src/app-host-reference.mts` is a small host that passes them all. It keeps no clock, store, lock or screen, so read it when a case surprises you, but don't ship it. `test/app-host-reference.test.mts` breaks its rules one line at a time and requires a case to fail each time.

## Reading a case

- `parts`, at the top of the file, is the app's own screen parts. Give them to `screenCatalog` before the first case.
- `input` is what happened. `expect.effects` is everything the host does about it, in order. An empty list means it does nothing yet.
- `expect.state` lists what else changed in that step. `phase`, `revision` and `generation` are the reference's own names, so a kit may skip it; the effects are what count.
- Read the file with `parseAppHostCases` from `src/app-host.mts`, or do what it does. Times are signed 64-bit whole numbers (§4), and `JSON.parse` rounds some of them. Bytes are written `{"$bytes": "<base64>"}`, only in this file: turn each into your language's own bytes as you read it.
- `packets` says how messages and replies travel (§4). `value` is the whole thing, `json` and `bytes` are the two halves, and `bytes` is in base64. Your host packs the messages, which go `"to": "brain"`, and reads the replies, which go `"to": "host"`. Only a brain needs the other way round. Reading the halves gives `value`, and packing `value` gives the halves. With `"only": "reads"`, just the reading counts. With `"only": "refused"`, the job with the wrong place must fail, while it's read or in the check after it, and any other job in it reads as `value` shows. The wrong place itself stays a number there only because that is what the JavaScript here makes of it. `answers` is the kind of the job an answer is for, because that says which field holds bytes.

| Input | What happened |
|---|---|
| `open` | The app opened. With the lock, `store` is what the host read; `inBack` says the system opened it in the back. With `"lock": "busy"` it read nothing, and `errand` is what it was opened for, a link included. |
| `lock-busy` | The host asked for the lock and hasn't got it after a second: another process has it. |
| `lock-acquired` | The lock came. `store` is read afresh: another process may have changed all of it. What the host has appended is in it, unless that process has dealt with it. |
| `message` | Something the system said: `life` or `device`, but never `change: back`: that is the next one. |
| `back` | The person went back. The host decides who gets it. |
| `event` | Something a person did. `drawn` is the tree that was on the screen when they did it. It stays in the host. |
| `reply` | What the brain sent back, good or not. |
| `job-result`, `job-timeout` | A job ended, or ran past its limit. |
| `inbox-arrived` | Another process put an entry in the inbox. |
| `brain-fault` | The brain stopped. |
| `takeover-asked` | Another tab asks to carry on there. Every open host of the store hears it, whether it has the lock or waits for it. |
| `carry-on` | A person chose, on the page for `store-in-use`, to carry on here. |
| `time-up` | The platform is about to put the app to sleep. |
| `clock` | Time passed. `ran` is how much of it the app was running, in milliseconds, since the last `clock`, or since the message in flight was sent if that's later. Besides the usual ones, the host arranges a `clock` for two seconds after `takeover-asked`, and another if `now` says that one came early. If a wake or a silent brain is due then too, that limit goes first, and the host arranges another `clock` for the rest. |

Three things come with some of them:

- `start` is what to send if a new brain is needed, made fresh each time: two brains never share a seed. The host fills in `now` and `link`.
- `generation` says which brain a reply, a fault or a job's result belongs to: 1 for the first, 2 for the next. A brain that has been dropped can still be talking, and the host does nothing about what it says.
- `keepAs` comes with a link or a push, and with an `open` that has a link. It's a new id for that link or push's inbox entry.

| Effect | What the host does |
|---|---|
| `lock` | `acquire`: ask for the lock. An `open` that has it already says so too. `wait`: the same, when the app opened and found it taken. `release`: let it go, or take back a request that hasn't been met. If the lock comes all the same, let it go. When an `acquire` follows, that is a new request: only its own answer is `lock-acquired`. |
| `persist-starts` | Save the count of starts that haven't proved good, beside the store. Only phones have this. |
| `send` | Give the brain this message. |
| `draw`, `focus`, `say` | Show a screen, move focus, and give a screen reader words. |
| `refuse-event` | Tell the part that no answer is coming: a switch follows the tree again, and sent words go back in their box. |
| `start-job`, `cancel-job` | Begin a job, or stop one. |
| `inbox` | `append` an entry, which needs no lock, `delete` one, or `count`: save its new `tries`. |
| `drop-brain` | Let go of the brain, and end it where the platform can. |
| `fallback` | Show the app's own page for `store-in-use`, `version`, `brain-stopped` or `bad-starts`. |
| `offer-takeover` | On that page, offer to carry on here. |
| `ask-takeover` | Tell every other open host of the store that somebody wants to carry on here. Their input is `takeover-asked`. |
| `back-goes-to` | Tell the platform who has back from now on: `brain` or `platform`. Until the first one, the platform has it. |
| `platform-back` | Do what back does on this platform without the app. The brain isn't told. |
| `report` | Tell the app's error report. The cases don't hold its wording. |

**Do them in order, and finish each before the next that depends on it.** Above all, a save that was cancelled must not be able to change the store once the `release` or the new `start` after it happens. So a save prepares everything first and changes the store in one short last step, such as moving a finished file into place, and a cancelled one never takes that step.

## Calendar context

`start.device.timeZone` holds the system's time-zone `name`, an interval `[from, until)` in UTC milliseconds, the `offsetSeconds` east of UTC at `from`, and `transitions` in increasing order. Each transition's `at` is a UTC millisecond strictly inside the interval; its `offsetSeconds` takes effect at that instant. An empty list means the offset stays the same throughout. Offsets are whole seconds with magnitude less than a day. To find local time, add the latest applicable offset to the UTC instant. Never extrapolate outside the interval.

`start.device.firstDayOfWeek` is the system region's first weekday: Monday is 1 and Sunday is 7. It is independent of the language and the time zone.

At each start the host supplies an interval covering at least the preceding five years and the following year, measured from `now`, using the system's rules. When the zone or its rules change, it sends `device` with `change: "timeZone"` and the entire replacement interval. When the region's first weekday changes, it sends `change: "firstDayOfWeek"` with the new number. Refresh the interval before it no longer covers that range, including after a clock change or return to the foreground. Deliver updates before messages that depend on the new settings. A brain needs another source for dates outside the interval; it must not guess from the nearest offset.

## A foldable that is shut

`start.device.foldedShut` is true while a foldable's hinge is shut and the person is looking at its outer screen. A phone that doesn't fold, a tablet, a computer with its lid down, and a browser or system that can't tell all send false.

- **Read the hinge, never the window.** A narrow window on an open foldable is false, and so is one that is half folded. Where the system doesn't say, send false instead of guessing from a size.
- A host sends it in every `start`, as it is at that moment. When it changes while the app runs, the host sends `device` with `change: "foldedShut"` and the new value, and nothing when it stays the same. Moving to the other screen can rebuild the app's window: that is the same app, so its brain goes on and hears the change.
- It says nothing about where the fold runs or whether two pages fit.
- It came after version 3 and leaves `v` at 3. A host from before it leaves it out, and a brain reads that as false. A brain that doesn't know a field of `start.device`, or a `change`, ignores it and answers as usual, so one written before this runs in a newer host.

The cases can't show where the value comes from. Test in the kit that a narrow window on an open foldable sends false.

## Which fields hold bytes

| Where | Field |
|---|---|
| `start` | `seed` |
| A job's `input` | `bytes` of a `file-write` and a `key-write`, and `body` of a `request`, which may have none |
| An answer's `value` | all of it for `file-read`, `key-read` and `random`, and its `body` for `request` |

Nothing else holds bytes: a number anywhere else, such as in a `setting-read` answer, an `action` or an `App.…` job, is a number, whatever its field is called.

- Each of these fields holds a place in the list, a whole number from 0, and no two fields name the same place. A place that isn't in the list, or that an earlier job in the list has taken, even one that is refused itself, fails that job like any wrong value. An array nobody names does no harm.
- An array may be handed over instead of copied only if it has its buffer to itself and nothing on the sending side needs it any more. In a browser, one that was handed over is empty afterwards, and listing one buffer twice throws.

## The rules

**What goes next**
- One message is with the brain at a time. The rest wait in the order they came. Each keeps the `now` of when it happened; `start`, `wake` and `errand` have the `now` of when they were made.
- Nothing is sent without the lock. With it, everything waiting is sent, in the back as well.
- An errand is given when nothing else is waiting, one at a time. The next one comes once the brain has answered, done with the first or not.
- The first message to a brain that starts in the back is `start`, and the next is `life: background`, unless a `life` is waiting already.

**The lock**
- An app in the back lets go when nothing waits to be sent and no job holds the lock. A job that changes the store (`STORE_JOBS`) always holds it. So does every job asked for while the app is working in the back: from when a brain starts there, or a wake, an errand, a link or a push makes it ask for the lock or is sent to the brain, until it lets go or comes to the front. Other jobs, such as a request that began in front, don't.
- Coming to the front, closing, a wake, an entry in the inbox, a link and a push each ask for the lock again. Anything else, a press on the last screen included, waits until something does.
- At `time-up`, an app in the back stops the jobs that hold the lock, puts waiting links and pushes in the inbox (a phone's are there already), and lets go at once, because iOS ends an app that sleeps with a lock. This is so with a fallback showing too. If the brain hasn't answered `closing` yet, it is dropped, after its jobs are stopped. Otherwise it hears `cancelled` when the app is back. A job that would change the store and comes without the lock is answered `locked`.
- At `takeover-asked`, the host tells its brain that the app has gone to the back, so it lets go by the same rules. It has two seconds from the first request, by `now`, because a brain that saves after every answer would otherwise never let go, and somebody is waiting. Asking again doesn't give it longer. At the first `clock` from then on, if it still has the lock, it does everything it does at `time-up`, even if it has come to the front again. A `now` from before the request means the device's clock was set back, and counts as two seconds, because nobody can tell. Straight after the `release` it shows `store-in-use` and offers to carry on here, and it does so again each time it lets go, until a person is back in it with the lock. If a person came back to it after the request (`life: foreground`), it asks for the lock again after that, without asking the other tab to let go, so it carries on by itself when that one closes. One that stayed on screen all along can't tell, so it waits until a person chooses to carry on there or comes back to it.
- Whoever tapped to carry on gets the lock next, however many others are open, and the last to tap wins. Browsers queue for a lock in order, so a host that is waiting at `takeover-asked` takes its request back and asks again, which puts it behind that tab. If that tab closes first, the next in the queue gets the lock. This doesn't start the second before `lock-busy` again.
- Where a lock has no queue, a host doesn't try for it in the first four seconds after `takeover-asked`, unless a person taps to carry on there after that: the one that has it lets go in the first two, and the tab where somebody tapped has the rest to get it. The cases can't show this. Test both kinds with three of them open, one already waiting when a person taps in another.
- An app that is closing, or shows a fallback while its saves run, has the same two seconds. Its brain isn't told, and `store-in-use` isn't shown.
- At `carry-on`, the app is in front, whatever it was. The host asks for the lock if it isn't waiting already, and then asks the other tab. Only looking at that tab waits for the lock too, but doesn't ask the other one to let go.
- At `lock-busy`, an app in front shows the same page and offer, if they aren't up. One in the back does it when it comes to the front, if it's still waiting. While that page is up, a late reply's `tree` is kept and not drawn.
- When the lock comes, that page goes: the last screen is drawn again, if there was one, after a `drop-brain` and before anything is sent.
- An app that opens and finds the lock taken puts what it was opened for in the inbox, shows `store-in-use` and offers to carry on here. Until the lock comes, everything else waits, except back, which is the platform's on that page: nothing is refused or dropped, unless the app closes.

**The store and the inbox**
- The host changes the store, the inbox entries it holds and the count of starts only while it has the lock. `append` is the exception.
- Each save that lands moves the store's revision on, and one that fails doesn't. The revision is kept in the store, and changes with it. A different revision when the lock comes back means the brain is out of date: it is dropped, with its jobs, waiting answers and wake. Events, links and what the system said wait for the new one. An event the old one had is refused, and a link or a push it had is in the inbox, since `time-up` in a browser and since it came on a phone.
- A brain that is out of date is replaced if there is anything to do: the app is in front, a wake came, or something waits.
- The brain says when an errand is done, with `errandsDone`. Its entry goes once every save that is running by then has landed, those in the same reply included. The entry stays if one of them fails, if a save has failed and the brain hasn't heard yet, or if a job in that reply was left out. The brain can name it again, and then it waits for the saves of both replies. Or the next brain gets it. So an errand can come twice, and its `id` says so.
- An errand isn't a list of work left. A brain does well to save what the errand holds and say it's done, and carry on from what it saved.
- The link that opened the app is in each `start` until a brain has answered one, or until it is left for an errand. A phone with the lock appends it before `start`. A tab without the lock leaves its link there from the beginning, and its `start` has none.
- A phone appends a link or a push the moment it arrives, before it's sent, with the lock or without: `append` needs none. The opening link is appended before `start`. So a crash or a kill from then on loses nothing: the next start gets it as an errand. The host never appends it a second time, at `time-up`, on closing, at a fallback or when its brain stops.
- A brain that answers a phone's link or push has finished with it, as if it had named the entry in `errandsDone`: the entry goes once the saves described above have landed. It stays, and comes as an errand, if one of them fails, if a job in that reply was left out, or if the brain is dropped before it has gone. A crash between the answer and the delete repeats it too. The brain didn't get the entry's `id` the first time, so one that mustn't act twice goes by what the link or push holds.
- When the lock comes, a phone doesn't send a waiting link or push whose entry has gone, because another process dealt with it, or has two tries.
- A browser appends a link or a push only when no brain there will take it: it sees its brain stop, so there's time to keep it then. One that waits goes in the inbox at a fallback, on closing and at `time-up`. If the app is closing and doesn't have the lock, that's at once, for one that comes later too. A phone stops waiting to send it at the same times, and its entry is there for the next start. An entry's value is `{ "link": … }` or `{ "push": … }`. Once a brain has answered one, it is the brain's to keep.
- At `time-up` the one a browser's brain has goes in the inbox too, first, because the system may end a sleeping app. If the brain answers it after all, that counts as naming it in `errandsDone`, unless the brain is dropped before the entry has gone.

**Jobs**
- `file-list` answers with the name of every file whose path is its `folder`, a `/` and one more name: for `logs`, the file `logs/may.json` is `may.json`. `logs/` means the same. An empty `folder` means the files whose path has no `/`, and `/` means those whose path is a `/` and one name. A brain asks with the spelling it saved with, because `log` and `/log` are one file on some kits and two on others. Names come without the folder, in any order, each once, and hidden files are among them. A folder inside isn't listed, nor what it holds, and neither is a save that hasn't landed.
- A folder with no files answers an empty list, and so does one that was never there, because some kits keep files by path and have no folders. A host that can't read all of it answers with the failure, never a shorter list: a brain that looks for an earlier account's files must not take "couldn't look" for "none". While a host holds a file whose path it never kept, from a version before it could list, every `file-list` answers `unsupported`. It keeps the path the next time that file is read or saved by its path, and lists again once it has them all.
- `setting-delete` and `key-delete` take the whole entry away, as `file-delete` does a file, so reading it afterwards answers `missing`. Writing nothing over it isn't enough. Deleting what isn't there answers `missing` too, and doesn't move the store's revision.
- `share` opens the system's share sheet with its `text`, its `url` or both. `compose` opens a text that is already written, for the person to send. A `to` with an `@` is an email address, and any other is a phone number. Without `to`, the person picks who gets it. An email address gets a text where the system can send one there, and otherwise an email with the same words. `subject` is used only when it goes as an email. Encode `to` and the words before they go into an `sms:` or `mailto:` link, so nothing in them can add a field.
- Both answer with what came of it. `sent` is only for a system that says it went. `closed` means the system says the person closed it and nothing was sent. Everything else is `unknown`: it was handed to another app or a link, the system says only which app or action was picked, or its page has gone and it never said why. Apple's share sheet says `completed` for Copy and Save to Files too, so that is `unknown`, and only its text page can say `sent`. Android's share sheet calls back when something is picked, and may say nothing when it's closed. An app mustn't show `unknown` as sent. A system that says sending failed is `refused`.
- Where the system has neither, as far as the host can tell, the answer is `unsupported`, and the app can offer to copy the link instead. A browser can't always tell whether anything opens an `sms:` link, so an app does well to keep another way on the screen after `unknown`.
- These two (`FRONT_JOBS`) put a page of the system's over the app. One that is asked for while another is open, while the app isn't in front, or while `store-in-use` shows, is `refused` and never opened later. They don't hold the lock, and no time limit runs while the person has the page open. One always ends when its page has gone: if the app is in front again and the system has said nothing, the answer is `unknown`. Otherwise every later one would be `refused`. When the brain has answered `closing`, an open one is cancelled, even one marked `finish`, because a person can leave it open for as long as they like. Cancelling one closes its page where the system lets the host do that. What was sent stays sent. New jobs begin before cancelled ones stop, so one asked for in the reply that cancels another is `refused` too.
- A browser opens its share sheet [only shortly after a press](https://www.w3.org/TR/web-share/#share-method). So the host starts these as soon as it has the reply, before it waits for anything else, and answers `refused` if the browser says the press no longer counts. A brain asks for one in its reply to the press itself. If it has to ask a server first, it may get `refused`, and then shows a button to press again.
- Where the system's page points at something, as on an iPad, it points at the part the person last pressed, or at the middle of the screen when that part has gone.
- Jobs on the same file, setting or key run in the order they were asked for, and a `file-list` runs after every `file-write` and `file-delete` asked for before it and before every one asked for after it. The cases can't show this, because the reference host keeps no store: test it with the kit's own.
- Every job is answered once, while its brain lives. An id is used once in a brain's life: a second job with it is reported and not run.
- One that runs out of time is stopped, and then answered `timed-out`. What it does later changes nothing. If it had landed just before, the store's revision has moved, so a brain that never heard is out of date the next time the lock comes.
- Cancelling one replaces an answer that's still waiting. The new answer goes to the end of the queue. Cancelling one that has been answered does nothing.
- A job that fails its check is `refused`, before anything else is looked at. Then comes `unsupported`, and then `locked`, or `refused` for a page that can't open now. That `unsupported` is for a kind the host doesn't know. One it knows and this platform can't do is started like any other and then answers `unsupported`, so without the lock a save is `locked` first.
- An `App.…` job runs only if `start.capabilities` lists that exact kind.
- A result that the job can't have is reported, and the job is over: it's answered `refused`.

**A reply**
- Each part stands on its own. One that fails its check is reported and left out, and the rest counts. A bad job that has an id is answered `refused`, because the brain may be waiting for it. Each bad job is one report, and so is each other bad part.
- A tree is checked with `replyTreeProblems`. If it fails, the last good screen stays, and that reply's `focus`, `say` and `canBack` go with the tree, because they are about a screen nobody sees.
- Effects come in this order: reports about its parts, then `draw`, `focus`, `say`, new jobs, cancelled ones, the inbox, and last whatever is sent next. A `focus` or an `errandsDone` that can't be done is reported where it would have been done.
- `focus` counts only for an id that's on the screen by then. One that isn't is reported, and so is an errand in `errandsDone` that this brain was never given.
- `wakeAt` replaces the last one, and a reply without it means no wake. Either way, a wake that was already waiting to be sent goes too. The host looks at the time on each `clock`.
- Something that isn't a reply is reported and doesn't count as one, so the ten seconds run on. So is a reply when no message is with the brain.

**Back**
- `canBack` in a reply says whether the brain does something with back on this screen. It is false for each new brain and stays as it was last said: a reply without it changes nothing, and one that isn't a boolean is reported and left out.
- When it's true, back goes to the brain as `device` with `change: back`, and waits its turn like any message. By then an earlier answer may have changed the screen: the brain goes back from the one it has, as when a person presses back twice quickly on any platform. When it's false, back is the platform's at once: the brain isn't asked, and its jobs aren't waited for.
- Back is also the platform's on the page for `store-in-use`, on a fallback, and from the moment the app is told to close.
- `back-goes-to` comes each time the answer changes, after that step's other effects, and not when it stays the same. That is how Android can show where back goes while a finger is still dragging.
- A back that is already waiting is still sent if a reply says `canBack: false` meanwhile, or the app is told to close. A brain with nowhere to go back to answers it and changes nothing.
- When the brain stops or is replaced, a back that is waiting or with it goes too: nobody gets it, because doing it seconds later could take a person out of the app. The next one is the platform's at once.
- When the host lets go or shows `store-in-use`, a back that is still waiting is dropped, because nobody expects it when the app returns. One the brain already has is the brain's: its reply counts in full, as any reply does. While `store-in-use` shows, back is the platform's. Without that page, whoever had back keeps it, so with `canBack` true one pressed as the app returns waits for the lock and goes to the brain.
- In a browser, false means the browser's own back works as on any page, and can leave the app. The host adds no history entry that would hold a person there, and one it added while the answer was true doesn't use up a back: the first one leaves. The cases can't show this either, so test it in a browser. With true, back is the screen's and the page stays.

**Events**
- An event is checked when its turn comes, with `screenEventProblems`, against the screen as it is then and as it was `drawn`. One that comes before any screen is refused.
- A brain that stops, a closing and a fallback refuse every event still waiting, and the one the brain had.
- What a person typed in a field that has gone still counts, checked against its own `drawn` tree. The same words with the same `edit` aren't sent twice in a row for it: the second is refused. That starts afresh when the field comes back.
- The last screen stays up until a new brain draws one.

**When the brain stops**
- It has stopped when the platform says so, or when a message has been with it for 10,000 ms or more of running time.
- Saves that are running go on, and the host keeps the lock for them. Other jobs are stopped.
- In a browser a new brain starts once those saves have ended, if the app is in front or something waits. It gets the newest `start` the host was given. Waiting links and pushes reach it.
- A link or a push the old one had comes again as an errand: a browser appends it now, and a phone's is in the inbox already. In a browser the opening link is in the next `start`, or goes in the inbox if there is none. Anything else the old one was working on goes with it. Words typed in a field that has gone are lost if they were waiting or being worked on: no part is left to hand them back to.
- An entry's `tries` says how many brains have stopped after they were given it, whatever they were doing then. With two, it isn't given again until the app has been updated: the kit reads `tries` as none after that. So one errand or link can't stop brain after brain, or launch after launch.
- In a browser the host counts a try when the brain stops, if it has the lock. A link or a push it appends then has one try already, and an opening link has one for each start whose brain stopped with it.
- On a phone the host counts a try just before it gives an entry to a brain, as an errand or as the link or push it is, because a crash leaves no time. It takes that try back when it lets go or closes in good order, or drops a brain that hasn't stopped, unless the brain is still busy with the entry. A brain that answers `start` with a `v` the host doesn't know isn't busy with the opening link. One brain never counts twice for the same entry: a try counted before `time-up` can still be taken back later, and isn't counted again if that brain stops.
- So a link or a push a phone has appended has one try after a crash, or after its brain stopped, if a brain had been given it, and none if not. After the app let go or closed in good order it has none, or has gone. The one the brain is still busy with at `time-up` keeps its try, because the system may end the sleeping app; so an entry can reach two with fewer than two brains having stopped.
- One that crashes the app every time can't stop every launch: the first crash leaves one try, the next brain's errand makes two before it's given, and after a second crash it isn't given again until an update.
- On a phone the app's own fallback shows, and nothing is sent again until the next launch. It's `bad-starts` if this was the second bad one, and `brain-stopped` if not. In a browser the second bad one shows `bad-starts` too.
- Effects come in this order: `persist-starts` if it had lasted a minute, `drop-brain`, the event it had, its jobs, the link or push it had to the inbox (a browser's), tries counted, the events that waited, waiting links and pushes to the inbox (a browser's), `fallback`, `persist-starts` if the count is cleared now, `release`.

**Good starts and bad ones**
- The host counts starts that haven't proved good. On a phone it saves the count before each one, because a crash takes the app with it. In a browser it only remembers the count, starting from nothing on each page: it sees its own brain stop, and a page reloaded in a hurry isn't a bad start.
- A start is good, and the count goes back to nothing, once its brain has answered it and then lasts a minute, or lets go in the back or closes in good order. Letting go at `time-up` counts, unless `start` is what the brain has. The minute runs from when `start` was sent, by `now`, so sleep counts. The host looks at it on each `clock` and when the brain stops, if it has the lock. A brain that has stopped never started well by doing so.
- With two bad ones the fallback shows instead of a third, and the count is cleared, so the next launch tries again. The `version` fallback clears it too, and `brain-stopped` doesn't.
- After one bad start, errands wait until the new one has proved good. So an errand that stops the brain can't keep the app shut. In the back, that's when the host is about to let go: it saves the count as nothing, gives the errands, and then lets go.

**Closing**
- An app that has let go takes the lock again, so its brain can save. With no brain, or one that's out of date, none starts just to be told.
- What comes after `closing` waits for its reply, and is then refused, left for the inbox or dropped.
- The brain's last reply can still save, and jobs marked `finish` run, except `share` and `compose`. A save already running does too. Everything else is stopped, and nothing more is sent.
- When the last of those has ended: `drop-brain`, `persist-starts` if it was a good start, `release`.

## Crash reports

No case holds these, because each platform finds a crash in its own way. What an app and its server meet is the same:

- The app gives the host an address and, if a person can turn reports off, the key of the setting its brain saves as `true` for that. The host reads the setting from the store itself, so a crash before the brain starts is reported too.
- A crash is an error nothing caught, a brain that stopped, a crash in native code, or a freeze the system ended the app for. A job of the app's own that threw is one too, unless it said why it failed. What the device or the network refused isn't one, such as a full disk.
- A report is kept on the device, and sent the next time the app opens. It stays for a later opening when the server can't be reached or answers 408, 429 or 5xx, and goes after any other answer. The newest 50 stay.
- While the setting is `true`, nothing is kept or sent, and what was waiting is deleted as soon as it's saved. A setting that can't be read counts as `true`, and one that's missing doesn't.
- A report is JSON: `kind` (`crash` or `hang`), `diagnosticId` (the same when one is sent twice), `platform`, `environment` (`debug` or `production`), `appVersion`, `buildNumber`, `osVersion`, `deviceModel`, `timestampEnd`, `exceptionType`, `signal`, and up to 64 `frames`, newest first, each with what is known of `function`, `file`, `line`, `column`, `offset` and `buildId`. What isn't known is left out. It's at most 16,384 characters.
- A server can refuse a whole report for one letter, so the host replaces each letter a field can't hold with `_` and cuts what's too long. Letters here are `A` to `Z` and `a` to `z`, in every language.

  | Field | What it holds | Longest |
  |---|---|---|
  | `diagnosticId` | letters, digits, `_`, `-` | 8 to 80 |
  | `platform`, `environment` | small letters | 20 |
  | `appVersion`, `buildNumber` | letters, digits, `_`, `.`, `+`, `-` | 80 |
  | `osVersion`, `deviceModel` | letters, digits, spaces, `_`, `.`, `,`, `:`, `(`, `)`, `+`, `-` | 80 |
  | `timestampEnd` | the time in UTC, such as `2027-01-02T09:00:00Z` | |
  | `exceptionType` | letters, digits, `_`, `.`, `$` | 200 |
  | `function` | anything but `/`, `#`, `: ` and the end of a line | 300 |
  | `file` | letters, digits, `_`, `.`, `$`, `+`, `-` | 200 |
  | `buildId` | letters, digits, `_`, `-` | 80 |
  | `signal`, `line`, `column`, `offset` | a whole number from 0 to 9,007,199,254,740,991, and left out when it's any other | |
- It never holds the error's message, which can quote what somebody typed, or a page's address, which can hold a code. `exceptionType` is the type's name, and `file` is a name without its path. It names no person and no device.

An Apple app has this from MetricKit through [DiagnosticsKit](https://github.com/ourostack/app-services), so its host doesn't do it.
