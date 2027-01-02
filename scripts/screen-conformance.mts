// Reads Ouro's screen cases (standard/hx/composed/screens/) and says where src/screen.mts doesn't give what they expect.
// `pnpm tokens` publishes them only when it gives every one, so a kit that ports the rules tests against what core passes.

import { readFile } from "node:fs/promises";
import { agentCatalogProblems, type ComponentSpec, type ComposedNode, type TreeProblem } from "../src/composed.mts";
import { fillColors, pageFooterPlace, screenCatalog, screenEventProblems, screenPages, screenTreeProblems, twoPagesLayout, type FillColors, type FooterPlace, type FooterRoom, type PagePlace, type PagesRoom, type ScreenPages, type ScreenPart } from "../src/screen.mts";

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
  /** What a Screen.TwoPages has room for, and where each page goes, the first read first. */
  layouts: { why: string; pages: { first: string; second: string; main: string; top?: string }; room: PagesRoom; places: PagePlace[] }[];
  /** What a page with a footer has to fill, and where the footer goes. */
  footers: { why: string; room: FooterRoom; place: FooterPlace }[];
  /** Screens the other cases happen on, by name. */
  screens: Record<string, ComposedNode>;
  /**
   * Where things are in a page with a Screen.Centered, for a kit to measure on its real controls, within 1 point. The
   * page is `width` points wide, `text` is the person's text size, `largest` being the largest the platform offers, and
   * `direction` is the language's. In `centered` the middle of each part is the middle of the page, and so is the middle
   * of every line of a Heading's or a Text's words. `fills` goes from margin to margin. In `starts` every line begins at
   * the side its language is read from. An App.Tile is 120 points square. `wraps` is on two lines or more. Nothing is cut short, and everything is read
   * from the top down, in the tree's order.
   */
  centered: { why: string; screen: string; width: number; text: "usual" | "largest"; direction: "ltr" | "rtl"; centered: string[]; fills: string[]; starts: string[]; wraps: string[] }[];
  /**
   * What a kit replays with its real controls, one step after another on one mounted screen. `do` has one key: `room` is
   * what there is from then on, `type` is a person typing in a field, with focus, and `props` is a new tree from the app
   * with those props on the two pages. After each step `reads` is the pages that show, in reading order, `typed` what
   * each field holds whether it shows or not, and `focus` the part that has it: a page's id means its title,
   * or the page itself when it has `hideTitle` and no level 1 heading. With one, `focus` is that heading's id.
   */
  changes: { why: string; screen: string; steps: { do: { room?: PagesRoom; type?: { id: string; text: string }; props?: { main: string; top?: string } }; reads: string[]; typed: Record<string, string>; focus: string | null }[] }[];
  /**
   * What a kit replays with its real controls as an app goes from page to page. `do` has one key: `screen` is a new tree,
   * `reducedMotion` is the person's setting from then on, off to begin with, `type` is a person typing in a field, with
   * focus, and `ends` lets the fade finish. After each step `pages` is what is drawn, from the back to the front, `current`
   * the one that is used, and `uses` every button and field a press, a key or a screen reader can reach. `typed` is what
   * each field on the current page holds, left out when it has none. `focus` is where focus goes on that step, or null when
   * the step moves it nowhere: a page's id means its title, or the page itself when it has `hideTitle` and no level 1
   * heading. With one, `focus` is that heading's id. It is left out when a page comes without `fadesIn`, because
   * that is the platform's, and the rest then holds once the platform's own change of page is over.
   */
  fades: { why: string; steps: { do: { screen?: string; reducedMotion?: boolean; type?: { id: string; text: string }; ends?: true }; pages: string[]; current: string; focus?: string | null; uses: string[]; typed?: Record<string, string> }[] }[];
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
    ...cases.layouts.map((c) => ({ why: c.why, expected: c.places, got: twoPagesLayout(c.pages, c.room) })),
    ...cases.footers.map((c) => ({ why: c.why, expected: c.place, got: pageFooterPlace(c.room) })),
    ...cases.changes.flatMap((c) => {
      const [first, second] = cases.screens[c.screen]!.children.map((p) => p.id) as [string, string];
      let props = cases.screens[c.screen]!.props as { main: string; top?: string };
      let room: PagesRoom = { width: 0, height: 0 };
      return c.steps.map((step, i) => {
        props = step.do.props ?? props;
        room = step.do.room ?? room;
        return { why: `${c.why}, step ${i + 1}`, expected: step.reads, got: twoPagesLayout({ first, second, ...props }, room).map((p) => p.page) };
      });
    }),
    ...cases.fades.flatMap((c) => {
      let showing: ScreenPages | undefined;
      let root: ComposedNode | undefined;
      let reducedMotion = false;
      return c.steps.map((step, i) => {
        reducedMotion = step.do.reducedMotion ?? reducedMotion;
        if (step.do.screen !== undefined) root = cases.screens[step.do.screen]!;
        showing = step.do.ends ? { pages: [showing!.current], current: showing!.current } : screenPages(showing, root!, reducedMotion);
        return { why: `${c.why}, step ${i + 1}`, expected: { pages: step.pages, current: step.current }, got: showing };
      });
    }),
    ...cases.events.map((c) => ({ why: c.why, expected: c.problems, got: screenEventProblems(catalog, cases.screens[c.screen]!, c.event, cases.screens[c.drawn ?? c.screen]!) })),
  ];
}
