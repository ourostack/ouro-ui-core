# Banner layout

A banner is an Alert that spans a window or a pane and carries one action, such as a sign-in prompt.

## The rule

When the action fits beside the text, it sits beside the text. A banner that stacks its one action under its text while at least 12rem is free beside the action wastes height and reads as a slab.

- The text takes the space the action leaves and wraps there; the action keeps its size.
- Only when less than 12rem is left beside the action does the action wrap under the text.
- A banner is a quiet surface: a faint tint with a hairline ring, never a flat mid-grey fill.

## How it is enforced

Ouro HX for web keeps the rule in Alert, and the Ouro Feel `stackedAction` measure finds a banner that breaks it in every story, in Chromium and WebKit. CI fails on a finding, and there is no list of known banners. Each platform kit draws the same layout natively.
