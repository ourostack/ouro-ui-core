// Ouro HX's component specs: a component specified once (API, states, tokens, claims, accessibility, conformance
// cases), which each platform vendors by hash and renders by hand (docs/decisions/2026-11-14-native-kits.md).
// standard/hx/components/component.schema.json is the shape; this checks what a schema can't: that the claims are
// exactly the ones whose appliesTo names the component, that every token exists, that every case uses the API, that
// every name a case's agent reads is well formed (Ouro HX's accessible-name rule, standard/hx/accessible-names.md),
// that every case's focus order is stops of its agent tree in the order the tree reads, or slots it fills, that a
// platform's own order for a case keeps the same rules
// (docs/decisions/2026-12-13-keyboard-and-focus.md), and that every behaviour case starts from a case, presses and
// lands on what that case renders, and says where focus is around every key (standard/hx/behaviour.md).
import { nameFault } from "./accessible-name.mts";
import { APPLE_COLORS } from "./apple.mts";
import type { HxClaimSet } from "./hx-claims.mts";
import { INPUT_ORIGINS, type BehaviourCase, type ReplayTarget } from "./replay.mts";

export interface SpecProperty { name: string; type: "string" | "boolean" | "number" | "enum" | "action"; description: string; required?: boolean; values?: string[]; default?: string | boolean | number }
/** One tab stop of a case: a node of its agent tree, by role and name, or a slot, for the stops the app puts in it. */
export type FocusStop = { role: string; name: string } | { slot: string };
export interface ComponentSpec {
  name: string;
  version: string;
  role: "control" | "label" | "group";
  properties: SpecProperty[];
  slots: { name: string; description: string; decorative?: boolean }[];
  /** `value` holds the fields sent with it, when it sends any. */
  events: { name: string; description: string; value?: Record<string, { type: "string" | "strings" | "boolean" | "number"; description: string }> }[];
  states: { name: string; description: string }[];
  tokens: Record<string, string>;
  metrics: Record<string, number>;
  claims: string[];
  accessibility: { name: string; keyboard?: string; web: string; apple: string; windows: string; android?: string };
  /** What an agent can read and do without the screen. `event` is the event a person's press reports; `states` are the state property's values it is allowed in. */
  agent?: { reads: { name: string; fields: string[]; description: string }[]; actions: { name: string; event: string; effect: "private" | "others"; states?: string[]; description: string }[] };
  cases: { id: string; props: Record<string, unknown>; slots?: Record<string, string>; room?: { width?: number; textSize?: "largest" }; person: string; agent: { role: string; name: string; description?: string; focusable?: boolean; children?: { role: string; name: string }[] }; focusOrder: FocusStop[] }[];
  /** Behaviour cases each kit replays (standard/hx/behaviour.md). */
  behaviour?: BehaviourCase[];
  /** Each platform's own differences. `focusOrder` holds, by case id, the stops Tab reaches there instead of the case's. */
  platforms?: Record<string, { type: string; deviations?: string[]; focusOrder?: Record<string, FocusStop[]> }>;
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
    if (agent.description !== undefined && agent.description !== c.props.description) problems.push(`${at}: case ${c.id}'s agent reads a description the case doesn't set. Fix: give both the same words.`);
    (agent.children ?? []).forEach((child, i) => {
      if (!NAMED_ROLES.includes(child.role) && child.name === "") return;
      const fault = nameFault(child.name);
      if (fault) problems.push(`${at}: case ${c.id}'s child ${i + 1}, ${/^[aeiou]/.test(child.role) ? "an" : "a"} ${child.role}, has a name that ${fault}`);
    });
    problems.push(...focusOrderProblems(spec, c, c.focusOrder, `${at}: case ${c.id}'s focus order`, false));
  }
  const stateValues = spec.properties.find((p) => p.name === "state")?.values ?? [];
  for (const a of spec.agent?.actions ?? []) {
    if (!spec.events.some((e) => e.name === a.event)) problems.push(`${at}: agent action ${a.name} names event "${a.event}", which the spec doesn't have. Fix: use ${spec.events.map((e) => e.name).join(", ") || "a component that reports events"}.`);
    for (const s of a.states ?? []) if (!stateValues.includes(s)) problems.push(`${at}: agent action ${a.name} is allowed in "${s}", which is not a value of its state property. Fix: use ${stateValues.join(", ") || "no states"}.`);
  }
  problems.push(...platformFocusOrderProblems(spec));
  problems.push(...behaviourProblems(spec));
  return problems;
}

/**
 * focus.order where a platform's stops differ from the case's: the platform lists its own for that case and
 * has deviations, where a reader finds why, and the list keeps the case's rules. A button, a checkbox or a text box may
 * be one the shared tree doesn't have, such as Retry on a failed message; that platform's own walk proves it is there.
 */
function platformFocusOrderProblems(spec: ComponentSpec): string[] {
  const problems: string[] = [];
  for (const [platform, { deviations, focusOrder }] of Object.entries(spec.platforms ?? {})) {
    if (!focusOrder) continue;
    if (!deviations?.length) problems.push(`${spec.name}: ${platform} has its own focus order and no deviations. Fix: say in its deviations what differs and why.`);
    for (const [id, stops] of Object.entries(focusOrder)) {
      const c = spec.cases.find((x) => x.id === id);
      if (!c) {
        problems.push(`${spec.name}: ${platform}'s focus order names case "${id}", which the spec doesn't have. Fix: use ${spec.cases.map((x) => x.id).join(", ")}.`);
        continue;
      }
      const said = (order: FocusStop[]) => JSON.stringify(order.map((s) => ("slot" in s ? [s.slot] : [s.role, s.name])));
      if (said(stops) === said(c.focusOrder)) problems.push(`${spec.name}: ${platform}'s focus order for case ${id} is the case's own. Fix: remove it.`);
      problems.push(...focusOrderProblems(spec, c, stops, `${spec.name}: ${platform}'s focus order for case ${id}`, true));
    }
  }
  return problems;
}

/**
 * focus.order: a case's tab stops, in the order Tab reaches them. A named stop is a node of the agent tree, listed in
 * the order the tree reads, so focus never jumps against what a screen reader reads; a slot stop is one the case fills.
 * A button, a checkbox or a text box at the top of the tree is a stop unless the tree marks it focusable: false. With
 * ownControls, for a platform's own list, a control may be one the shared tree doesn't have, and a text box may be
 * several with names of their own, as web's boxes for a code are.
 */
function focusOrderProblems(spec: ComponentSpec, c: ComponentSpec["cases"][number], stops: FocusStop[], at: string, ownControls: boolean): string[] {
  const problems: string[] = [];
  const nodes = [c.agent, ...(c.agent.children ?? [])];
  const seen = new Set<string>();
  let read = -1;
  for (const stop of stops) {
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
    if (index === -1 && ownControls && CONTROL_ROLES.includes(stop.role)) {
      const fault = nameFault(stop.name);
      if (fault) problems.push(`${at} names ${said}, whose name ${fault}`);
    } else if (index === -1) problems.push(`${at} names ${said}, which its agent tree doesn't have. Fix: name a node of the tree by its role and name, or a slot.`);
    else if (index === 0 && c.agent.focusable === false) problems.push(`${at} names ${said}, which its agent tree marks focusable: false. Fix: leave it out, or make it focusable.`);
    else if (index < read) problems.push(`${at} reaches ${said} after something the agent tree reads after it. Fix: follow the tree's order, which is the order a screen reader reads.`);
    else read = index;
  }
  const severalBoxes = ownControls && c.agent.role === "textbox";
  if (c.agent.focusable !== false && CONTROL_ROLES.includes(c.agent.role) && !stops.some((s) => !("slot" in s) && s.role === c.agent.role && (severalBoxes || s.name === c.agent.name))) problems.push(`${at} leaves out the ${c.agent.role} "${c.agent.name}", which takes focus. Fix: list it, or mark it focusable: false if Tab passes it by.`);
  return problems;
}

/** The state keys that read a property of the same name: a case can only change what the component has. */
const STATE_PROPS = ["checked", "value"] as const;

/**
 * Behaviour cases: each starts from one of the spec's cases, and every target it presses or lands focus on is a node
 * of that case's agent tree, its opener, or a slot the case fills. A key goes where focus is, so the case says where
 * focus is before and after every key. Every event it says the app hears is one of the spec's, and a press carries the
 * origin of the input that made it; on a control with a change event, such as a switch or a select, a press is how a
 * person operates it and the app hears the change, so a case never lists the press. A spec's cases between them replay
 * an input from every origin, since each origin must do what the others do.
 */
function behaviourProblems(spec: ComponentSpec): string[] {
  const behaviour = spec.behaviour ?? [];
  const problems: string[] = [];
  const changes = spec.role === "control" && spec.events.some((e) => e.name === "change");
  const ids = new Set<string>();
  for (const b of behaviour) {
    const at = `${spec.name}: behaviour ${b.id}`;
    if (ids.has(b.id)) problems.push(`${at} is listed twice. Fix: give each behaviour case its own id.`);
    ids.add(b.id);
    const c = spec.cases.find((x) => x.id === b.start.case);
    if (!c) {
      problems.push(`${at} starts from case "${b.start.case}", which the spec doesn't have. Fix: use ${spec.cases.map((x) => x.id).join(", ")}.`);
      continue;
    }
    const nodes = [c.agent, ...(c.agent.children ?? [])];
    const { opener } = b.start;
    if (opener && nodes.some((n) => n.role === opener.role && n.name === opener.name)) problems.push(`${at}'s opener is the ${opener.role} "${opener.name}", which case ${c.id}'s agent tree has too. Fix: name the opener apart from the component.`);
    /** Why a target isn't something the case renders, with its fix; undefined when it is. */
    const missing = (t: ReplayTarget): string | undefined => {
      if (!("slot" in t)) {
        if (nodes.some((n) => n.role === t.role && n.name === t.name) || (opener?.role === t.role && opener.name === t.name)) return undefined;
        return `the ${t.role} "${t.name}", which is neither a node of case ${c.id}'s agent tree nor the opener. Fix: name one of them by its role and name, or a slot.`;
      }
      const slot = spec.slots.find((s) => s.name === t.slot);
      if (!slot) return `slot "${t.slot}", which the spec doesn't have. Fix: use ${spec.slots.map((s) => s.name).join(", ") || "no slots"}.`;
      if (slot.decorative) return `slot "${t.slot}", which is hidden from assistive technology, so nothing in it can be pressed or take focus. Fix: name something else.`;
      const filled = c.slots?.[t.slot];
      if (filled === undefined) return `slot "${t.slot}", which case ${c.id} leaves empty. Fix: start from a case that fills it.`;
      if (t.name !== undefined && !filled.split(", ").includes(t.name)) return `"${t.name}" in slot ${t.slot}, which case ${c.id} fills with ${JSON.stringify(filled)}. Fix: name one of its items.`;
      return undefined;
    };
    const stateProblems = (where: string, state: BehaviourCase["start"]["state"]) => {
      for (const key of STATE_PROPS) if (state?.[key] !== undefined && !spec.properties.some((p) => p.name === key)) problems.push(`${at}${where} says what an agent reads as ${key}, but the spec has no ${key} property. Fix: leave it out.`);
    };
    stateProblems("'s start", b.start.state);
    const startFocus = b.start.focus && missing(b.start.focus);
    if (startFocus) problems.push(`${at} starts with focus on ${startFocus}`);
    let focused = b.start.focus !== undefined;
    b.steps.forEach(({ input, then }, i) => {
      const step = `${at}'s step ${i + 1}`;
      if ("key" in input) {
        if (!focused) problems.push(`${step} presses ${input.key}, but the case doesn't say where focus is before it. Fix: give ${i === 0 ? "start.focus" : `step ${i}'s focus`}.`);
        if (!then.focus) problems.push(`${step} presses ${input.key}, but doesn't say where focus lands. Fix: give its focus, since the next key goes there.`);
      }
      if ("press" in input && input.press !== "outside") {
        const pressed = missing(input.press);
        if (pressed) problems.push(`${step} presses ${pressed}`);
      }
      if ("drag" in input) {
        const dragged = missing(input.drag.target);
        if (dragged) problems.push(`${step} drags ${dragged}`);
      }
      const landed = then.focus && missing(then.focus);
      if (landed) problems.push(`${step} lands focus on ${landed}`);
      stateProblems(`'s step ${i + 1}`, then.state);
      for (const f of then.fires) {
        if (!spec.events.some((e) => e.name === f.event)) problems.push(`${step} fires "${f.event}", which is not one of the spec's events. Fix: use ${spec.events.map((e) => e.name).join(", ") || "no events"}.`);
        else if (f.event === "press" && changes) problems.push(`${step} fires press, but on a control with a change event a press is how a person operates it, and the app hears the change. Fix: list the change it makes, or nothing.`);
        if (f.origin !== undefined && f.origin !== input.origin) problems.push(`${step} fires ${f.event} with origin "${f.origin}", but its input's origin is "${input.origin}". Fix: a press carries the origin it arrived by.`);
      }
      focused = then.focus !== undefined;
    });
  }
  if (behaviour.length) {
    const used = new Set<string>(behaviour.flatMap((b) => b.steps.map((s) => s.input.origin)));
    const unused = INPUT_ORIGINS.filter((o) => !used.has(o));
    if (unused.length) problems.push(`${spec.name}: no behaviour case replays an input from ${unused.join(" or ")}. Fix: add one, since every origin must do what the others do.`);
  }
  return problems;
}
