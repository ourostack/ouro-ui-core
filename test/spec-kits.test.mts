import assert from "node:assert/strict";
import { test } from "node:test";
import { platformsNow, type Spec } from "../scripts/spec-kits.mts";

const spec = (platforms: Spec["platforms"]): Spec => ({ name: "swipe-actions", platforms });

test("a note goes when the kit has the component, and comes when it doesn't", () => {
  const now = platformsNow(
    spec({
      web: { type: "SwipeActions (not yet built)" },
      apple: { type: "OuroSwipeActions" },
      windows: { type: "Ouro.UI.Windows.OuroSwipeActions, a templated WinUI Control (not yet built)" },
    }),
    { apple: new Set(["OuroSwipe"]), windows: new Set(["OuroSwipeActions"]) },
  );
  assert.deepEqual(now, {
    web: { type: "SwipeActions (not yet built)" }, // web isn't one of the kits read
    apple: { type: "OuroSwipeActions (not yet built)" },
    windows: { type: "Ouro.UI.Windows.OuroSwipeActions, a templated WinUI Control" },
  });
});

test("a kit that has a component its spec doesn't mention joins it, and one that doesn't stays out", () => {
  const has = { windows: new Set(["OuroBadge"]), android: new Set(["OuroSwipeActions"]) };
  assert.deepEqual(platformsNow(spec({}), has), { android: { type: "bot.ouro.ui.hx.OuroSwipeActions, in Jetpack Compose (ourostack/ouro-ui-android)" } });
});

test("a component under another name, such as Apple's sheet modifier, is found by the name its type gives, and the rest is kept", () => {
  const entry = { type: ".ouroSwipeRow(isPresented:) (ouro-ui-apple)", deviations: ["A modifier."] };
  assert.deepEqual(platformsNow(spec({ apple: entry }), { apple: new Set(["ouroSwipeRow"]) }), { apple: entry });
});
