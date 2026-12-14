// Ouro HX's component specs: a component specified once (API, states, tokens, claims, accessibility, conformance
// cases), which each platform vendors by hash and renders by hand (docs/decisions/2026-11-14-native-kits.md).
// standard/hx/components/component.schema.json is the shape; this checks what a schema can't: that the claims are
// exactly the ones whose appliesTo names the component, that every token exists, that every case uses the API, that
// every name a case's agent reads is well formed (Ouro HX's accessible-name rule, standard/hx/accessible-names.md), and
// that every case's focus order is stops of its agent tree in the order the tree reads, or slots it fills
// (docs/decisions/2026-12-13-keyboard-and-focus.md).
import { nameFault } from "./accessible-name.mts";
import { APPLE_COLORS } from "./apple.mts";
import type { HxClaimSet } from "./hx-claims.mts";

export interface SpecProperty { name: string; type: "string" | "boolean" | "number" | "enum" | "action"; description: string; required?: boolean; values?: string[]; default?: string | boolean | number }
/** One tab stop of a case: a node of its agent tree, by role and name, or a slot, for the stops the app puts in it. */
export type FocusStop = { role: string; name: string } | { slot: string };
export interface ComponentSpec {
  name: string;
  version: string;
  role: "control" | "label" | "group";
  properties: SpecProperty[];
  slots: { name: string; description: string; decorative?: boolean }[];
  events: { name: string; description: string }[];
  states: { name: string; description: string }[];
  tokens: Record<string, string>;
  metrics: Record<string, number>;
  claims: string[];
  accessibility: { name: string; keyboard?: string; web: string; apple: string; windows: string; android?: string };
  cases: { id: string; props: Record<string, unknown>; slots?: Record<string, string>; person: string; agent: { role: string; name: string; focusable?: boolean; children?: { role: string; name: string }[] }; focusOrder: FocusStop[] }[];
}

/** The roles an agent reads as something a person presses or fills in, or as a picture: each needs a name. */
const NAMED_ROLES: readonly string[] = ["button", "checkbox", "textbox", "image"];
/** The props whose words a case gives its component to show (or, for some, only to speak): its name includes them. */
const SHOWN_PROPS = ["label", "title", "text"] as const;
/** The roles of something a person presses or fills in: at the top of a case, Tab stops on one unless it is marked focusable: false. */
const CONTROL_ROLES: readonly string[] = ["button", "checkbox", "textbox"];

/** Every problem with a spec beyond its schema, each with its fix; empty when there are none. */
export function checkSpec(spec: ComponentSpec, claims: HxClaimSet): string[] {
  const at = spec.name;
  const problems: string[] = [];
  const want = claims.claims.filter((c) => (c.appliesTo as string[]).includes(spec.name)).map((c) => c.id).sort();
  const have = [...spec.claims].sort();
  if (JSON.stringify(want) !== JSON.stringify(have)) problems.push(`${at}: claims are ${JSON.stringify(have)}, but components.claims.json applies ${JSON.stringify(want)}. Fix: list exactly the claims whose appliesTo names "${at}".`);
  const tone = spec.properties.find((p) => p.name === "tone");
  for (const [part, token] of Object.entries(spec.tokens)) {
    const names = token.includes("{tone}") ? (tone?.values ?? []).map((v) => token.replace("{tone}", v)) : [token];
    if (token.includes("{tone}") && !tone) problems.push(`${at}: tokens.${part} uses {tone}, but there is no tone property. Fix: add one, or name the token.`);
    for (const n of names) if (!(APPLE_COLORS as readonly string[]).includes(n)) problems.push(`${at}: tokens.${part} names "${n}", which is not a colour token. Fix: one of ${APPLE_COLORS.slice(0, 23).join(", ")}.`);
  }
  const seen = new Set<string>();
  for (const p of spec.properties) {
    if (seen.has(p.name)) problems.push(`${at}: property "${p.name}" is listed twice. Fix: list it once.`);
    seen.add(p.name);
    if (p.type === "enum" && !p.values) problems.push(`${at}: property "${p.name}" is an enum with no values. Fix: list them.`);
    if (p.type !== "enum" && p.values) problems.push(`${at}: property "${p.name}" has values but is a ${p.type}. Fix: make it an enum, or drop the values.`);
    if (p.type === "enum" && p.default !== undefined && !p.values?.includes(String(p.default))) problems.push(`${at}: property "${p.name}" defaults to ${JSON.stringify(p.default)}, which is not one of its values. Fix: pick one of ${p.values?.join(", ")}.`);
  }
  if (spec.role === "control" && !spec.events.some((e) => e.name === "press")) problems.push(`${at}: is a control with no press event. Fix: add { name: "press" }, or make its role label or group.`);
  // keyboard.operable: what a person does to a component, the keyboard does too. Each event is something a person
  // does (or sees happen) there, so a component that reports one is covered, and its spec says what the keyboard does.
  const operable = spec.claims.includes("keyboard.operable");
  if (spec.events.length > 0 && !operable) problems.push(`${at}: reports ${spec.events.map((e) => e.name).join(", ")}, but doesn't list keyboard.operable. Fix: add "${at}" to that claim's appliesTo and the spec's claims, and say in accessibility.keyboard how the keyboard does each.`);
  if (operable && !spec.accessibility.keyboard?.trim()) problems.push(`${at}: keyboard.operable covers it, but accessibility.keyboard doesn't say what the keyboard does. Fix: name its tab stops and the keys that press, move and close it.`);
  // focus.order: every spec fixes where Tab goes, case by case.
  if (!spec.claims.includes("focus.order")) problems.push(`${at}: doesn't list focus.order, which covers every spec. Fix: add "${at}" to that claim's appliesTo and the spec's claims.`);
  for (const c of spec.cases) {
    for (const [k, v] of Object.entries(c.props)) {
      const p = spec.properties.find((x) => x.name === k);
      if (!p) problems.push(`${at}: case ${c.id} sets "${k}", which is not a property. Fix: use ${spec.properties.map((x) => x.name).join(", ")}.`);
      else if (p.type === "enum" && !p.values?.includes(String(v))) problems.push(`${at}: case ${c.id} sets ${k} to ${JSON.stringify(v)}. Fix: one of ${p.values?.join(", ")}.`);
      else if ((p.type === "string" || p.type === "action") && typeof v !== "string") problems.push(`${at}: case ${c.id} sets ${k} to a ${typeof v}. Fix: a string.`);
    }
    for (const k of Object.keys(c.slots ?? {})) if (!spec.slots.some((s) => s.name === k)) problems.push(`${at}: case ${c.id} fills slot "${k}", which the spec doesn't have. Fix: use ${spec.slots.map((s) => s.name).join(", ") || "no slots"}.`);
    for (const p of spec.properties.filter((x) => x.required)) if (!(p.name in c.props) && !(p.name === "label" && "action" in c.props)) problems.push(`${at}: case ${c.id} leaves out required "${p.name}". Fix: set it.`);
    // name.well-formed: what an agent reads is what a screen reader speaks. A control's name is always checked, and so is
    // any other name the case gives; a group or words may go unnamed. The top name includes the words the case shows.
    const { agent } = c;
    if (spec.role === "control" || NAMED_ROLES.includes(agent.role) || agent.name !== "") {
      const shown = SHOWN_PROPS.map((k) => c.props[k]).find((v): v is string => typeof v === "string");
      const fault = nameFault(agent.name, agent.name.trim() === "" ? undefined : shown);
      if (fault) problems.push(`${at}: case ${c.id}'s name ${fault}`);
    }
    (agent.children ?? []).forEach((child, i) => {
      if (!NAMED_ROLES.includes(child.role) && child.name === "") return;
      const fault = nameFault(child.name);
      if (fault) problems.push(`${at}: case ${c.id}'s child ${i + 1}, ${/^[aeiou]/.test(child.role) ? "an" : "a"} ${child.role}, has a name that ${fault}`);
    });
    problems.push(...focusOrderProblems(spec, c));
  }
  return problems;
}

/**
 * focus.order: a case's tab stops, in the order Tab reaches them. A named stop is a node of the agent tree, listed in
 * the order the tree reads, so focus never jumps against what a screen reader reads; a slot stop is one the case fills.
 * A button, a checkbox or a text box at the top of the tree is a stop unless the tree marks it focusable: false.
 */
function focusOrderProblems(spec: ComponentSpec, c: ComponentSpec["cases"][number]): string[] {
  const at = `${spec.name}: case ${c.id}'s focus order`;
  const problems: string[] = [];
  const nodes = [c.agent, ...(c.agent.children ?? [])];
  const seen = new Set<string>();
  let read = -1;
  for (const stop of c.focusOrder) {
    const said = "slot" in stop ? `slot "${stop.slot}"` : `the ${stop.role} "${stop.name}"`;
    if (seen.has(said)) problems.push(`${at} lists ${said} twice. Fix: list each stop once.`);
    seen.add(said);
    if ("slot" in stop) {
      const slot = spec.slots.find((s) => s.name === stop.slot);
      if (!slot) problems.push(`${at} names ${said}, which the spec doesn't have. Fix: use ${spec.slots.map((s) => s.name).join(", ") || "no slots"}.`);
      else if (slot.decorative) problems.push(`${at} names ${said}, which is hidden from assistive technology, so nothing in it takes focus. Fix: leave it out.`);
      else if (c.slots?.[stop.slot] === undefined) problems.push(`${at} names ${said}, which the case leaves empty. Fix: fill it, or leave it out.`);
      continue;
    }
    const index = nodes.findIndex((n) => n.role === stop.role && n.name === stop.name);
    if (index === -1) problems.push(`${at} names ${said}, which its agent tree doesn't have. Fix: name a node of the tree by its role and name, or a slot.`);
    else if (index === 0 && c.agent.focusable === false) problems.push(`${at} names ${said}, which its agent tree marks focusable: false. Fix: leave it out, or make it focusable.`);
    else if (index < read) problems.push(`${at} reaches ${said} after something the agent tree reads after it. Fix: follow the tree's order, which is the order a screen reader reads.`);
    else read = index;
  }
  if (c.agent.focusable !== false && CONTROL_ROLES.includes(c.agent.role) && !c.focusOrder.some((s) => !("slot" in s) && s.role === c.agent.role && s.name === c.agent.name)) problems.push(`${at} leaves out the ${c.agent.role} "${c.agent.name}", which takes focus. Fix: list it, or mark it focusable: false if Tab passes it by.`);
  return problems;
}
