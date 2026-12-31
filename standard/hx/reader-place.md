# Ouro HX: a reader keeps their place

When a long page changes layout, a person should not have to find their place again. This rule covers a single scrollable page with long text followed by rows, and a layout that separates them into two independently scrolling panes. It applies to a fold, a window resize, or another layout change. The shared cases are [`reader-place.cases.json`](reader-place.cases.json).

## The rule

Keep the top visible line of the text as a location in the text, not a pixel offset: wrapping can change across layouts. While any text is visible, the top visible line is the line to keep; once none is visible, scrolling through the rows leaves the last such line intact. Returning to the top keeps the top. Keep the rows' own place as well. If the destination fits the entire text and cannot scroll to the saved line, show the whole text without replacing the saved line; use it again when the text can scroll.

On splitting, restore the text and rows to their respective places. On returning to a single page, restore the place in the pane the person last actually scrolled. A pull that springs back without changing the resting scroll position is not a scroll. Layout-driven restoration is not a person's scroll either. A new step starts at its own top, including after a layout change. Leaving and reopening the page starts it at the top. The app supplies page and step identity; this rule does not prescribe an API, persistence across app launches, or what happens when text itself changes.

## Running the cases

Each case starts with a newly opened page in `single` layout. Render a long, continuously wrapping text followed by at least 40 distinct rows; a second step has different text and rows. Make the text and rows each taller than their viewport in `single` and `split`. Make the single viewport short enough that row 20 is visible with no text visible, and the split text viewport short enough to put a middle line at its top without hitting an end. In `fit`, keep the rows scrollable but make the text pane tall enough to show all the text. Use the same content across layout changes, and allow scrolling and layout to settle before reading each expectation.

For `scroll-text: middle`, scroll until a line near the middle of the text is at the viewport's top, and record a character on that line as `middle`. Choose a character that can be brought to the top in both scrollable layouts. For `top`, scroll to the start. For `scroll-rows`, put the named row at the top of its scroll viewport. `layout` changes the layout without a person scrolling; `bounce` pulls and releases the named pane without changing its resting position. `next` opens a previously unvisited step; `leave` closes the page and `open` reopens it in its last layout.

In `expect`, `text: middle` means the recorded character is on the top visible text line, even if rewrapping changes where that line starts; `text: top` means the first text line is at the top, and `text: all` means all text is visible. `rows` names the row at the top of the rows pane; `single` names the row at the top of the single page. `row-1`, `row-20` and `row-30` are fixture references, not labels to show a person. `page: closed` means the page is no longer presented. Check every stated expectation after its step. Each kit supplies its own view and interaction driver; the cases do not prescribe how it stores a place.

Change the vector's `version` when a case changes. Core's [`reader-place.test.mts`](../../test/reader-place.test.mts) checks the required scenarios and expectations; each platform must run the cases against its own views to establish conformance.

## Prior art

- **Borrow:** Apple's [`ouroKeepsScroll`, `ouroScrollMark` and `ouroKeepsLine`](https://github.com/ourostack/ouro-ui-apple/blob/a-line-of-text-keeps-its-place/Sources/OuroHX/OuroHX.docc/Folding.md) describe marks, line retention, the last-scrolled pane and page lifetime. The proposed line behavior and its test status are tracked in [the originating report](https://github.com/ourostack/ouro-ui-core/issues/362).
- **Watch:** [CSS scroll anchoring](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Scroll_anchoring) keeps a node stable through changes within a scrolling box. Its node-based mechanism alone does not specify handing a line between different panes.
