import assert from "node:assert/strict";
import { test } from "node:test";
import { KITS, platformsNow, type Spec } from "../scripts/spec-kits.mts";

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

test("a component a kit has only as a modifier is found, and a missing one keeps one note however it was written", () => {
  const has = { apple: new Set(["ouroSwipeActions"]), windows: new Set(["OuroBadge"]), android: new Set(["OuroBadge"]) };
  const once = platformsNow(
    spec({ apple: { type: "OuroSwipeActions (not yet built)" }, windows: { type: "OuroSwipeActions, a control; not yet built" }, android: { type: "OuroSwipeActions (not yet built)" } }),
    has,
  );
  assert.deepEqual(once, {
    apple: { type: ".ouroSwipeActions(...) (ouro-ui-apple)" },
    windows: { type: "OuroSwipeActions, a control (not yet built)" },
    android: { type: "OuroSwipeActions (not yet built)" },
  });
  assert.deepEqual(platformsNow(spec(once), has), once);
});

test("each kit's pattern finds what an app can use, and not what the kit keeps to itself", () => {
  const found = (kit: string, lines: string[]) => lines.filter((line) => new RegExp(KITS[kit]!.declares).test(line));
  const kits: Record<string, { yes: string[]; no: string[] }> = {
    apple: {
      yes: ["public struct OuroCard<Content: View>: View {", "public typealias OuroEmpty = OuroEmptyState", "    public func ouroSheet<Content: View>(", "@MainActor public enum OuroMotion {"],
      no: ["struct OuroCard: View {", "    func ouroSheet() {", "private struct OuroSheetModifier: ViewModifier {"],
    },
    windows: { yes: ["public sealed partial class OuroTable : Control", "    public static class OuroUI"], no: ["internal sealed class OuroPaint", "public sealed class Badge"] },
    android: { yes: ["fun OuroBadge(", "fun <T> OuroSelect(", "fun ColumnScope.OuroField("], no: ["internal fun OuroSpinner(", "private fun OuroDot(", "    fun OuroLocal("] },
  };
  for (const [kit, { yes, no }] of Object.entries(kits)) assert.deepEqual(found(kit, [...yes, ...no]), yes, kit);
});
