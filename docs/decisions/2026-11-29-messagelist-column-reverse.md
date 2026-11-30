# Decision: MessageList grows upward with a column-reverse scroller, and keeps `scrollTop` meaning what it always did

Status: accepted, 2026-11-29, as the call on [ourostack/ouro-ui#1628](https://github.com/ourostack/ouro-ui/issues/1628) (Ari's standing rule: "NOTHING waits for me"). It extends the measurements on [ourostack/ouro-ui#1527](https://github.com/ourostack/ouro-ui/issues/1527) and changes no token.

## Why

In macOS WebKit, while older history goes in above a reader who keeps the wheel turning, a wheel event can move nothing for a frame. The consuming app's replay on a macOS runner (8 runs per scene, MessageList v1.3.201) saw 0 dead frames with no older history, 1 in 8 with older posts loading by steps, and 2 in 8 with rich older history. The cause is the one write MessageList must make to keep the reader's place: a wheel landing in the frame after that `scrollTop` write can be lost. Today the list holds the place by drawing the content up (`translate`) and writes only near the end the wheel turns toward, which shortens the window but cannot close it. Only a scroller whose growth never moves the reader closes it.

## Decision

1. **The list's scroller is `flex-direction: column-reverse`.** Content added above the reader, older history or a row above that changes height, grows away from the reader's edge. The browser's own position is the distance from the end, so the list writes no scroll position to keep a place, and the carry (`translate`) path for that case goes.
2. **Apps keep today's meaning of `scrollTop`.** The native value of a column-reverse scroller is 0 at the end and negative upward. MessageList presents the value an app already reads (0 at the oldest message, `scrollHeight - clientHeight` at the newest) on its own scroller, so an "at the top, load older" check, `scrollTo` and `scrollBy` keep working. An app that reads the native value through another route (`Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop")`) sees the reversed one; the release note says so.
3. **It ships in steps, each its own pull request, each green on its own.** First, every read and write of the scroll position in `message-list.tsx` goes through one seam (read the position, set the position, distance from the end), with no change in behaviour. Second, a failing-first test: a forced, deterministic race (a wheel dispatched in the frame after the list's own write, held there by the test's own frame hold, never by host load) fails on the old scroller. Third, the seam flips to column-reverse and the carry path that the test proves dead is removed. The pull request that flips it adds a `changes/` fragment.
4. **No gate moves.** No ceiling is raised, no waiver, Stryker disable or coverage exclusion is added for the flip; paths that go dead are deleted with their tests.

## Not chosen

- **`scroll-initial-target: nearest` on an end marker.** It starts at the end with the usual scroll position in Chromium, but it does not fix the write that keeps the place, and WebKit, where the dead frame is, lacks it (`CSS.supports` false, per #1527).
- **Keeping the carry and narrowing the window further.** Each narrowing shortened the window and left it open; the table above is from the list that already carries.
- **A new virtualizer.** The list's windowing is not the cause; a replacement would rewrite what works.

## Prior art

Read on 2026-11-29.

| Find | Verdict | Why |
| --- | --- | --- |
| [Measurements on ourostack/ouro-ui#1527](https://github.com/ourostack/ouro-ui/issues/1527) | **Adopt** | The same scroller on this repository's browser tests: `column-reverse` starts at the end in Chromium and WebKit, with 0 at the bottom and negative upward. It is where the reversed `scrollTop` and the need to hide it come from. |
| [MDN: `flex-direction`](https://developer.mozilla.org/en-US/docs/Web/CSS/flex-direction) (`column-reverse`) | **Adopt** | The standard way a flex scroller starts and grows from its end. |
| [CSS Scroll Anchoring (`overflow-anchor`)](https://developer.mozilla.org/en-US/docs/Web/CSS/overflow-anchor) | **Watch** | The browser keeping a place by itself is the cleanest fix, but it is not something WebKit does for this list (the reason the list holds the place at all); nothing here depends on it arriving. |
| [`scroll-initial-target`](https://developer.mozilla.org/en-US/docs/Web/CSS/scroll-initial-target) | **Ignore** (for now) | Chromium-only, solves the start position and not the write (see Not chosen). |
| [react-virtuoso: `firstItemIndex` for prepending](https://virtuoso.dev/prepend-items/) | **Borrow** | Prepending without a visible jump is a known, named problem with an index-shift answer; our windowing already keys rows by id, so the idea (the reader's anchor is an item, not a pixel) is what the seam keeps. |
| [TanStack Virtual](https://tanstack.com/virtual) | **Ignore** | A general virtualizer; it would replace working windowing rather than fix the write. |
