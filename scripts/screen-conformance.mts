// Reads Ouro's screen cases (standard/hx/composed/screens/) and says where src/screen.mts doesn't give what they expect.
// `pnpm tokens` publishes them only when it gives every one, so a kit that ports the rules tests against what core passes.

import { readFile } from "node:fs/promises";
import { agentCatalogProblems, type ComponentSpec, type ComposedNode, type TreeProblem } from "../src/composed.mts";
import { fillColors, screenCatalog, screenEventProblems, screenTreeProblems, type FillColors, type ScreenPart } from "../src/screen.mts";

const dir = new URL("../standard/hx/composed/screens/", import.meta.url);

export interface ScreenCases {
  /** The app's own parts every case may use, beside Ouro's. */
  parts: Record<string, ScreenPart>;
  /** Core's functions that take an agent's catalog. Each refuses what `catalogs` says, however harmless the rest of its input. */
  refusers: string[];
  catalogs: { why: string; components: string[]; problems: TreeProblem[] }[];
  trees: { why: string; tree: unknown; problems: TreeProblem[] }[];
  /** A colour of the app's own, and what is drawn on it. */
  fills: { why: string; fill: string; moreContrast?: boolean; colors: FillColors }[];
  /** Screens the events happen on, by name. */
  screens: Record<string, ComposedNode>;
  /** An event, the newest screen when its turn comes, and the screen the person acted on when that was an older one. */
  events: { why: string; screen: string; drawn?: string; event: unknown; problems: TreeProblem[] }[];
}

export const readScreenCases = async (): Promise<{ text: string; cases: ScreenCases }> => {
  const text = await readFile(new URL("screens.cases.json", dir), "utf8");
  return { text, cases: JSON.parse(text) as ScreenCases };
};

/** What the rules give each case, in the cases' order. */
export function screenResults(cases: ScreenCases): { why: string; expected: unknown; got: unknown }[] {
  const catalog = screenCatalog(cases.parts);
  const spec: ComponentSpec = { description: "A part.", props: {} };
  return [
    ...cases.catalogs.map((c) => ({ why: c.why, expected: c.problems, got: agentCatalogProblems({ components: Object.fromEntries(c.components.map((name) => [name, spec])) }) })),
    ...cases.trees.map((c) => ({ why: c.why, expected: c.problems, got: screenTreeProblems(catalog, c.tree) })),
    ...cases.fills.map((c) => ({ why: c.why, expected: c.colors, got: fillColors(c.fill, c.moreContrast) })),
    ...cases.events.map((c) => ({ why: c.why, expected: c.problems, got: screenEventProblems(catalog, cases.screens[c.screen]!, c.event, cases.screens[c.drawn ?? c.screen]!) })),
  ];
}
