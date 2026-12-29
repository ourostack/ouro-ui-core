// Reads Ouro's screen cases (standard/hx/composed/screens/) and says where src/screen.mts doesn't give what they expect.
// `pnpm tokens` publishes them only when it gives every one, so a kit that ports the rules tests against what core passes.

import { readFile } from "node:fs/promises";
import { agentCatalogProblems, type ComponentSpec, type ComposedNode, type TreeProblem } from "../src/composed.mts";
import { screenCatalog, screenEventProblems, screenTreeProblems, type ScreenPart } from "../src/screen.mts";

const dir = new URL("../standard/hx/composed/screens/", import.meta.url);

export interface ScreenCases {
  /** The app's own parts every case may use, beside Ouro's. */
  parts: Record<string, ScreenPart>;
  /** Names in an agent's catalog, and what is refused. */
  catalogs: { why: string; components: string[]; problems: TreeProblem[] }[];
  trees: { why: string; tree: unknown; problems: TreeProblem[] }[];
  /** Screens the events happen on, by name. */
  screens: Record<string, ComposedNode>;
  /** An event, the newest screen when its turn comes, and for an exact part the screen it was pressed on. */
  events: { why: string; screen: string; pressedOn?: string; event: unknown; problems: TreeProblem[] }[];
}

export const readScreenCases = async (): Promise<{ text: string; cases: ScreenCases }> => {
  const text = await readFile(new URL("screens.cases.json", dir), "utf8");
  return { text, cases: JSON.parse(text) as ScreenCases };
};

const find = (n: ComposedNode, id: string): ComposedNode | undefined => (n.id === id ? n : n.children.map((c) => find(c, id)).find(Boolean));

/** What the rules give each case, in the cases' order. */
export function screenResults(cases: ScreenCases): { why: string; expected: TreeProblem[]; got: TreeProblem[] }[] {
  const catalog = screenCatalog(cases.parts);
  const spec: ComponentSpec = { description: "A part.", props: {} };
  return [
    ...cases.catalogs.map((c) => ({ why: c.why, expected: c.problems, got: agentCatalogProblems({ components: Object.fromEntries(c.components.map((name) => [name, spec])) }) })),
    ...cases.trees.map((c) => ({ why: c.why, expected: c.problems, got: screenTreeProblems(catalog, c.tree) })),
    ...cases.events.map((c) => {
      const id = (c.event as { id?: unknown } | null)?.id;
      const pressed = c.pressedOn === undefined || typeof id !== "string" ? undefined : find(cases.screens[c.pressedOn]!, id);
      return { why: c.why, expected: c.problems, got: screenEventProblems(catalog, cases.screens[c.screen]!, c.event, pressed) };
    }),
  ];
}
