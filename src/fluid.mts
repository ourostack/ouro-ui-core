export const FLUID_VERSION = 1;

// FLUID_VERSION above is the version of Ouro Fluid's program format. (No comment goes before the first statement:
// shadcn's CLI drops it when web's registry installs this file.)
//
// Ouro Fluid: a surface's behaviour as data. A program says what a surface holds (typed state), what it shows (views of
// compact blocks over Ouro's composed components) and what its own controls do (events of steps). Core lowers a
// program to Ouro's composed tree (src/composed.mts) and runs it: the same program checked when an app builds, or a new
// one, or a patch to one, lowered live inside an installed app, with no executable code in either. Decision:
// docs/decisions/2026-12-14-ouro-fluid.md.
//
// What keeps it safe. A program can only show the catalog's components and press the app's declared actions: every
// ActionButton takes its label, consent and confirm sheet from the catalog, and every tree it gives passes
// validateTree. Its own controls are ViewButtons, which change only the surface's state and never reach the app. A
// field writes only the surface's state or a fixed data pointer. Nothing it can't do is skipped quietly: an unknown
// block, modifier, component, state, view, event or action is a problem with its path, and nothing renders.
//
// What keeps state. State lives in a run, plain JSON, keyed by the names the program gives it, never by where a block
// sits: a patch that rearranges the views keeps every value whose name and type it keeps (`carryRun`), a peek records
// where the person was and `back` returns them there, and a timer keeps an absolute end so it runs through a peek, a
// patch and a relaunch.
//
// Every function is pure and takes the time (`now`, integer milliseconds since the epoch) from its caller, so each kit
// replays standard/hx/fluid/cases/ alike. It imports only composed.mts. Apps vendor it from a release as
// `ouro-fluid.mts`, beside `ouro-composed.mts`.

import { actionButtonProps, agentCatalogProblems, asText, COMPONENTS, getPointer, isDataPointer, isObj, isSafePointer, MAX_NESTING, own, tooNestedAt, validateTree, VIEW_BUTTON, type Catalog, type CatalogAction, type ComposedNode, type Json, type Obj, type PropKind, type TreeProblem, type TreeUpdate } from "./composed.mts";

// ---------------------------------------------------------------------------------------------------------------
// The program
// ---------------------------------------------------------------------------------------------------------------

/** A block: exactly one component key (`heading`, `button`, `for` …) and its modifiers. */
export type FluidBlock = { [k: string]: Json };
/** A step of an event: exactly one step key (`next`, `peek` …), and `when`. */
export type FluidStep = { [k: string]: Json };
/** A state cell: one type key and its start. */
export type FluidStateDecl = { text: string | null } | { flag: boolean } | { index: string } | { timer: null };

/**
 * A surface's behaviour: `state` it holds by name, `views` it shows (each a column of blocks), the view it starts on and
 * what each of its own events does (`on`). Ids, views, states and events are names a person never sees.
 */
export interface FluidProgram {
  fluid: 1;
  /** The program's revision, chosen by whoever keeps it; a patch to it names it as its `base`. */
  rev?: string;
  start: string;
  views: { [view: string]: FluidBlock[] };
  state?: { [name: string]: FluidStateDecl };
  on?: { [event: string]: FluidStep[] };
  /** Data the surface reads, each by one of the app's read actions: the host runs it and puts what it gives at the pointer. */
  reads?: { [pointer: string]: FluidRead };
}

/** A read the host runs for a surface: one of the app's actions whose consent is read, and its input. */
export interface FluidRead {
  action: string;
  input?: { [field: string]: Json };
}

/**
 * A live edit to a program: views, states and events by name, replaced or, with null, removed; `blocks` replaces the
 * block with that id wherever it is (or removes it, with null), and a replacement without an id keeps that one.
 */
export interface FluidPatch {
  /** The revision this patch is to: it applies only to a program whose `rev` it is. Required when the program has one. */
  base?: string;
  /** The program's revision after this patch. */
  rev?: string;
  start?: string;
  state?: { [name: string]: FluidStateDecl | null };
  views?: { [view: string]: FluidBlock[] | null };
  on?: { [event: string]: FluidStep[] | null };
  blocks?: { [id: string]: FluidBlock | null };
  reads?: { [pointer: string]: FluidRead | null };
}

/** Where a person is in a surface: a view, and on the view they left for a peek, what they pressed and saw. */
export interface FluidFrame {
  view: string;
  /** The id of the control that opened the next view, which takes focus again on `back`. */
  focus?: string;
  /** The id of the topmost node the person could see, which the renderer brings back into view on `back`. */
  anchor?: string;
}

/**
 * A surface's state, plain JSON so an app can keep it: each state's value by name (text: text or null; flag: true or
 * false; index: a whole number from 0; timer: `{ endsAt }` running, `{ left }` paused, in whole seconds, or null), and
 * the views the person went through, the one they see last.
 */
export interface FluidRun {
  values: { [name: string]: Json };
  stack: FluidFrame[];
}

/**
 * A press of a ViewButton, or of the platform's own back (`$back`: an edge swipe, a sheet's drag, Escape), which leaves
 * a peek exactly as a `back` step does. `from` is the pressed node's id and `anchor` the topmost node the person can see.
 */
export interface FluidPress {
  on: string;
  value?: string | undefined;
  from?: string | undefined;
  anchor?: string | undefined;
}

/** A problem: a JSON pointer into what was given (a program, a patch, a press or a write), and one sentence. */
export type FluidProblem = TreeProblem;

/** The reserved press for a platform's own back gesture or key. */
export const FLUID_BACK = "$back";
/** Most nodes a view may render, so a list can't grow a surface past what a renderer draws smoothly. */
export const FLUID_MAX_NODES = 2000;
/** Most blocks a program may hold, counting every view. */
export const FLUID_MAX_BLOCKS = 1000;
/** Most views a person may peek through before they go back. */
export const FLUID_MAX_STACK = 16;
/** Most bytes a program or a patch may take as UTF-8 JSON, so a host can refuse a large one before parsing deeper. */
export const FLUID_MAX_BYTES = 262144;
/** Most lists and objects deep a program or a patch may nest: under the 128 levels common JSON readers allow by default. */
export const FLUID_MAX_DEPTH = 64;
/** The data model pointer under which a surface's text and flag states are written by its fields: `/@/<name>`. */
export const FLUID_STATE_ROOT = "/@";
/** The id of every render's root node, which holds the view the person is on (its id the view's name). */
export const FLUID_ROOT = "surface";

/** A catalog that also holds ViewButton, the component a program's own controls render as. */
export const fluidCatalog = (cat: Catalog): Catalog => ({ ...cat, components: { ...cat.components, ViewButton: VIEW_BUTTON } });

// ---------------------------------------------------------------------------------------------------------------
// Values: references, text with references in it, and conditions
// ---------------------------------------------------------------------------------------------------------------

type Seg = string | { state: string };
type Ref = { kind: "data"; segs: Seg[] } | { kind: "item"; segs: Seg[] } | { kind: "state"; name: string; prop: string } | { kind: "value" };
type Val = { ref: Ref } | { lit: Json };
type Part = string | { ref: Ref; fmt?: "clock" | "count" };
type Tpl = Part[];
type Cond = { truthy: Ref; not?: true } | { op: "eq" | "has"; a: Val; b: Val } | { op: "not"; c: Cond } | { op: "all" | "any"; cs: Cond[] };

export type FluidStateType = "text" | "flag" | "index" | "timer";
type StateType = FluidStateType;
const STATE_TYPES: readonly StateType[] = ["text", "flag", "index", "timer"];
const STATE_PROPS: Readonly<Record<StateType, readonly string[]>> = { text: [""], flag: [""], index: ["", "n", "count", "first", "last"], timer: ["", "left", "running", "paused", "done"] };
const NAME_SHAPE = /^[a-z][A-Za-z0-9]*$/;
const ID_SHAPE = /^[A-Za-z][A-Za-z0-9_-]*$/;
/** Names a pointer never follows (isSafePointer), so no state, event, view or block may take one. */
const RESERVED = new Set(["constructor", "prototype"]);
const NAME = { test: (name: string) => NAME_SHAPE.test(name) && !RESERVED.has(name) };
const ID = { test: (name: string) => ID_SHAPE.test(name) && !RESERVED.has(name) };

/** Whether a component is Ouro HX's own (or a button), which a program places with a block of its own, never a part. */
const isHxName = (name: string) => Object.hasOwn(COMPONENTS, name) || name === "ActionButton" || name === "ViewButton";
const isRefText = (s: string) => s.startsWith("/") || s.startsWith("@") || s.startsWith(".") || s.startsWith("$");
/** Whether two JSON values are the same: lists item by item, objects key by key in any order. */
function sameJson(a: Json | undefined, b: Json | undefined): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => sameJson(x, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && sameJson(a[k] as Json, b[k] as Json));
}

/** How many bytes text takes as UTF-8, as a host counts it, with no encoder needed (a lone surrogate counts as U+FFFD). */
function utf8Length(text: string): number {
  let n = 0;
  for (const c of text) {
    const cp = c.codePointAt(0)!;
    n += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
  }
  return n;
}

/**
 * What is wrong with a value for one of an action's input fields, or undefined: it is of the field's kind, and never an
 * object holding `@path`, which the composed tree reads as a binding to the data rather than as a value.
 */
function inputFault(field: CatalogAction["input"][string], v: Json): string | undefined {
  if (isObj(v) && Object.hasOwn(v, "@path")) return "is an object holding @path, which the composed tree would read as a binding to the data, not a value. Fix: a reference such as /recipe/id, or a value without @path";
  if (v === null) return "is null. Fix: leave the field out to send nothing";
  const ok = field.kind === "string" ? typeof v === "string" : field.kind === "number" ? typeof v === "number" && Number.isFinite(v) : field.kind === "integer" ? Number.isInteger(v) : field.kind === "boolean" ? typeof v === "boolean" : typeof v === "string" && (field.values ?? []).includes(v);
  if (ok) return undefined;
  return `is ${field.kind === "string" ? "text" : field.kind === "number" ? "a number" : field.kind === "integer" ? "a whole number" : field.kind === "boolean" ? "true or false" : `one of ${(field.values ?? []).join(", ")}`}, got ${JSON.stringify(v)}`;
}

/** What is wrong with a literal value of a part's prop, by the kind its spec gives, or undefined. */
function partLiteralFault(t: PropKind, v: Json): string | undefined {
  if (t.kind === "enum") return typeof v === "string" && t.values.includes(v) ? undefined : `is one of ${t.values.join(", ")}`;
  if (t.kind === "level") return v === 1 || v === 2 || v === 3 ? undefined : "is 1, 2 or 3";
  if (t.kind === "terms") return Array.isArray(v) && v.every((it) => isObj(it) && typeof it.term === "string" && typeof it.detail === "string" && Object.keys(it).length === 2) ? undefined : "is a list of { term, detail } text, or a reference to one";
  if (t.kind === "strings") return "is a list of text, or a reference to one";
  return `is a ${t.kind}, which a part's prop can't be`;
}

const ptrUnescape = (k: string) => k.replace(/~1/g, "/").replace(/~0/g, "~");
const ptrEscape = (k: string) => k.replace(/~/g, "~0").replace(/\//g, "~1");

/** Everything a compile step needs to say what is wrong and where. */
interface Ctx {
  problems: FluidProblem[];
  states: Readonly<Record<string, StateType>>;
  /** Inside a `for`: `./` names its item. */
  item: boolean;
  /** Inside an event: `$value` names the press's value. */
  value: boolean;
}

/** Records a problem and gives nothing, for a parse that can't go on. */
function no(cx: Ctx, path: string, message: string): undefined {
  cx.problems.push({ path, message });
  return undefined;
}

function parseRef(text: string, at: string, cx: Ctx): Ref | undefined {
  const fail = (why: string): undefined => no(cx, at, `${JSON.stringify(text)} ${why}`);
  if (text === "$value") {
    if (!cx.value) return fail("is the value a press sends, which only an event's steps read.");
    return { kind: "value" };
  }
  if (text.startsWith("@")) {
    const [name = "", prop = "", ...rest] = text.slice(1).split(".");
    const type = own(cx.states, name);
    if (!type) return fail(`names no state of this program; its states are ${Object.keys(cx.states).join(", ") || "none"}.`);
    if (rest.length || !STATE_PROPS[type].includes(prop)) return fail(`reads ${type} state ${name}${prop ? ` as .${prop}` : ""}; a ${type} reads as @${name}${STATE_PROPS[type].filter(Boolean).map((p) => `, @${name}.${p}`).join("")}.`);
    return { kind: "state", name, prop };
  }
  const item = text === "." || text.startsWith("./");
  if (item && !cx.item) return fail("names a list's item, which only a for block's each, where, sort and key read.");
  if (!item && !text.startsWith("/")) return fail("is not a reference: /data/pointer, @state, ./item or $value.");
  const pointer = item ? text.slice(1) : text;
  if (!isSafePointer(pointer)) return fail("names __proto__, constructor or prototype, which no pointer may follow.");
  const raw = pointer === "" || pointer === "/" ? [] : pointer.slice(1).split("/");
  const segs: Seg[] = [];
  for (const r of raw) {
    if (r.startsWith("@")) {
      const name = r.slice(1);
      const type = own(cx.states, name);
      if (!type || type === "timer") return fail(`puts ${r} in a pointer; a pointer segment is a text, flag or index state by name.`);
      segs.push({ state: name });
    } else segs.push(ptrUnescape(r));
  }
  return { kind: item ? "item" : "data", segs };
}

function parseVal(v: Json | undefined, at: string, cx: Ctx): Val | undefined {
  if (v === undefined) return undefined;
  if (typeof v === "string" && isRefText(v)) {
    const ref = parseRef(v, at, cx);
    return ref ? { ref } : undefined;
  }
  return { lit: v };
}

/** A list read from a reference: text that isn't a reference would be one word, never a list, so it is refused here. */
function parseSource(v: string, at: string, cx: Ctx): Val | undefined {
  // A state is text, a flag, an index or a timer, and a press's value is text: neither is ever a list.
  if (!isRefText(v) || v.startsWith("@") || v.startsWith("$")) return no(cx, at, `${JSON.stringify(v)} is not a reference to a list. Fix: a pointer such as /recipe/steps, an item's ./steps, or a written-out list.`);
  return parseVal(v, at, cx);
}

function parseTpl(v: Json | undefined, at: string, cx: Ctx): Tpl | undefined {
  if (v === undefined) return undefined;
  if (typeof v !== "string") return no(cx, at, `is text, with {@state} or {/data} where a value goes; got ${JSON.stringify(v)}.`);
  const parts: Part[] = [];
  let lit = "";
  for (let i = 0; i < v.length; i++) {
    const c = v[i]!;
    if ((c === "{" || c === "}") && v[i + 1] === c) {
      lit += c;
      i++;
    } else if (c === "}") return no(cx, at, `has a } with no {; write }} for one.`);
    else if (c === "{") {
      const end = v.indexOf("}", i);
      if (end < 0) return no(cx, at, `has a { with no }; write {{ for one.`);
      const [refText = "", fmt, ...more] = v.slice(i + 1, end).trim().split("|").map((s) => s.trim());
      if (more.length || (fmt !== undefined && fmt !== "clock" && fmt !== "count")) return no(cx, at, `formats {${v.slice(i + 1, end)}} with ${fmt}; a value formats only as |clock (seconds as 4:05) or |count (a list's length).`);
      const ref = parseRef(refText, at, cx);
      if (!ref) return undefined;
      if (lit) parts.push(lit);
      lit = "";
      parts.push(fmt ? { ref, fmt } : { ref });
      i = end;
    } else lit += c;
  }
  if (lit) parts.push(lit);
  return parts;
}

function parseCond(v: Json | undefined, at: string, cx: Ctx): Cond | undefined {
  if (v === undefined) return undefined;
  if (typeof v === "string") {
    const not = v.startsWith("!");
    const ref = parseRef(not ? v.slice(1) : v, at, cx);
    return ref ? (not ? { truthy: ref, not: true } : { truthy: ref }) : undefined;
  }
  const keys = isObj(v) ? Object.keys(v) : [];
  const op = keys[0];
  if (!isObj(v) || keys.length !== 1 || !["eq", "has", "not", "all", "any"].includes(op!)) return no(cx, at, `is a condition: "@state", "!@state", or one of {eq: [a, b]}, {has: [a, b]}, {not: c}, {all: [...]}, {any: [...]}.`);
  const arg = v[op!] as Json;
  if (op === "not") {
    const c = parseCond(arg, `${at}/not`, cx);
    return c ? { op: "not", c } : undefined;
  }
  if (op === "all" || op === "any") {
    if (!Array.isArray(arg) || !arg.length) return no(cx, `${at}/${op}`, `is a list of conditions.`);
    const cs = arg.map((c, i) => parseCond(c, `${at}/${op}/${i}`, cx));
    return cs.every((c) => c) ? { op, cs: cs as Cond[] } : undefined;
  }
  if (!Array.isArray(arg) || arg.length !== 2) return no(cx, `${at}/${op}`, `is a pair of values, [a, b].`);
  const a = parseVal(arg[0], `${at}/${op}/0`, cx);
  const b = parseVal(arg[1], `${at}/${op}/1`, cx);
  return a && b ? { op: op as "eq" | "has", a, b } : undefined;
}

// ---------------------------------------------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------------------------------------------

export type FluidBlockKind = "card" | "column" | "row" | "heading" | "text" | "badge" | "image" | "list" | "terms" | "separator" | "alert" | "field" | "check" | "choose" | "button" | "action" | "part" | "for";

/**
 * Each block: the component it renders as (a part names the app's own; a for renders its items), its modifiers beyond
 * id, when and label, and the ones it needs. Public, so a host can build its admission check from it, as
 * standard/hx/fluid/program.schema.json is built.
 */
export const FLUID_BLOCKS: Readonly<Record<FluidBlockKind, { component?: string; mods: readonly string[]; needs?: readonly string[] }>> = {
  card: { component: "Card", mods: [] },
  column: { component: "Stack", mods: ["gap"] },
  row: { component: "Stack", mods: ["gap"] },
  heading: { component: "Heading", mods: ["level"] },
  text: { component: "Text", mods: ["muted"] },
  badge: { component: "Badge", mods: ["tone"] },
  image: { component: "Image", mods: ["alt", "aspect"], needs: ["alt"] },
  list: { component: "List", mods: ["item", "ordered"] },
  terms: { component: "DescriptionList", mods: [] },
  separator: { component: "Separator", mods: [] },
  alert: { component: "Alert", mods: ["detail", "tone"] },
  field: { component: "TextField", mods: ["bind", "hint", "number", "multiline"], needs: ["bind"] },
  check: { component: "Checkbox", mods: ["bind", "hint"], needs: ["bind"] },
  choose: { component: "Select", mods: ["bind", "options", "hint"], needs: ["bind", "options"] },
  button: { component: "ViewButton", mods: ["on", "with", "primary", "current"], needs: ["on"] },
  action: { component: "ActionButton", mods: ["input", "primary"] },
  part: { mods: ["props", "children"] },
  for: { mods: ["each", "where", "sort", "key", "take", "empty"], needs: ["each"] },
};
/** The modifiers every block takes. */
export const FLUID_BLOCK_MODS: readonly string[] = ["id", "when", "label"];
/** A modifier whose literal value is a component prop as it is, checked against the catalog's spec. */
const LITERAL_PROPS: Readonly<Record<string, string>> = { gap: "gap", level: "level", tone: "tone", aspect: "aspect", ordered: "ordered", multiline: "multiline" };

interface CBlock {
  kind: FluidBlockKind;
  at: string;
  id?: string | undefined;
  when?: Cond | undefined;
  label?: Tpl | undefined;
  props: Obj;
  text?: Tpl | undefined;
  url?: Val | undefined;
  children?: CBlock[] | undefined;
  empty?: CBlock[] | undefined;
  source?: Val | undefined;
  where?: Cond | undefined;
  sort?: Val | undefined;
  key?: Val | undefined;
  take?: number | undefined;
  items?: Tpl[] | undefined;
  itemTpl?: Tpl | undefined;
  terms?: [Tpl, Tpl][] | undefined;
  detail?: Tpl | undefined;
  hint?: Tpl | undefined;
  alt?: Tpl | undefined;
  bind?: string | undefined;
  on?: string | undefined;
  with?: Val | undefined;
  current?: Cond | undefined;
  action?: string | undefined;
  input?: [string, Val][] | undefined;
  part?: string | undefined;
  partProps?: [string, PartProp][] | undefined;
}

/** A host part's prop: text with references, a value or reference, or a condition, by the kind its spec gives. */
type PartProp = { tpl: Tpl } | { val: Val } | { cond: Cond } | { tpls: Tpl[] };

interface BlockCtx extends Ctx {
  cat: Catalog;
  events: ReadonlySet<string>;
  ids: Map<string, string>;
  count: { blocks: number };
}

/** An action's input as a program gives it: each field the action takes, each literal of its kind, each reference parsed. */
function parseInput(cx: Ctx, at: string, action: string, a: CatalogAction, input: Obj): [string, Val][] {
  const out: [string, Val][] = [];
  for (const [k, v] of Object.entries(input)) {
    const here = `${at}/${ptrEscape(k)}`;
    const field = own(a.input, k);
    if (field === undefined) {
      cx.problems.push({ path: here, message: `${action} has no input ${k}; its fields are ${Object.keys(a.input).join(", ") || "none"}.` });
      continue;
    }
    const val = parseVal(v, here, cx);
    const fault = val && "lit" in val ? inputFault(field, val.lit) : undefined;
    if (fault) cx.problems.push({ path: here, message: `${action}'s ${k} ${fault}.` });
    else if (val) out.push([k, val]);
  }
  return out;
}

function compileBlocks(v: Json | undefined, at: string, cx: BlockCtx): CBlock[] {
  if (!Array.isArray(v)) {
    cx.problems.push({ path: at, message: "is a list of blocks." });
    return [];
  }
  return v.map((b, i) => compileBlock(b, `${at}/${i}`, cx)).filter((b): b is CBlock => b !== undefined);
}

function compileBlock(b: Json, at: string, cx: BlockCtx): CBlock | undefined {
  if (++cx.count.blocks === FLUID_MAX_BLOCKS + 1) cx.problems.push({ path: at, message: `A program holds at most ${FLUID_MAX_BLOCKS} blocks; this is one more.` });
  if (!isObj(b)) return no(cx, at, `A block is an object with one of ${Object.keys(FLUID_BLOCKS).join(", ")}.`);
  const kinds = Object.keys(b).filter((k) => Object.hasOwn(FLUID_BLOCKS, k)) as FluidBlockKind[];
  if (kinds.length !== 1) return no(cx, at, kinds.length ? `has ${kinds.join(" and ")}; a block is one of them.` : `names no block; a block has one of ${Object.keys(FLUID_BLOCKS).join(", ")}.`);
  const kind = kinds[0]!;
  const def = FLUID_BLOCKS[kind];
  const component = kind === "part" ? (typeof b.part === "string" ? b.part : undefined) : def.component;
  if (kind === "part" && (component === undefined || isHxName(component))) return no(cx, `${at}/part`, `part names one of the app's own components in its catalog (${Object.keys(cx.cat.components).filter((n) => !isHxName(n)).join(", ") || "none"}); Ouro HX's are blocks of their own.`);
  if (component && !own(cx.cat.components, component)) return no(cx, `${at}/${kind}`, `renders as ${component}, which this catalog doesn't hold, so nothing would draw it.`);
  for (const key of Object.keys(b)) if (key !== kind && !FLUID_BLOCK_MODS.includes(key) && !def.mods.includes(key)) cx.problems.push({ path: `${at}/${key}`, message: `${kind} has no ${key}; it takes ${[...FLUID_BLOCK_MODS, ...def.mods].join(", ")}.` });
  for (const need of def.needs ?? []) if (b[need] === undefined) cx.problems.push({ path: `${at}/${need}`, message: `${kind} needs ${need}.` });
  const out: CBlock = { kind, at, props: {} };
  if (b.id !== undefined) {
    if (typeof b.id !== "string" || !ID.test(b.id)) cx.problems.push({ path: `${at}/id`, message: "An id starts with a letter and holds letters, digits, - and _, and is never constructor or prototype." });
    else if (cx.ids.has(b.id)) cx.problems.push({ path: `${at}/id`, message: `${b.id} is also the id at ${cx.ids.get(b.id)}; an id names one block or view.` });
    else {
      cx.ids.set(b.id, at);
      out.id = b.id;
    }
  }
  out.when = parseCond(b.when, `${at}/when`, cx);
  out.label = parseTpl(b.label, `${at}/label`, cx);
  // Literal props: checked against the catalog's own spec, so a value its renderers don't draw is refused here.
  const spec = component ? own(cx.cat.components, component) : undefined;
  for (const [mod, prop] of Object.entries(LITERAL_PROPS)) {
    if (!def.mods.includes(mod) || b[mod] === undefined) continue;
    const t = spec && own(spec.props, prop)?.type;
    const v = b[mod];
    const ok = t?.kind === "enum" ? typeof v === "string" && t.values.includes(v) : t?.kind === "boolean" ? typeof v === "boolean" : t?.kind === "level" ? v === 1 || v === 2 || v === 3 : false;
    if (!ok) cx.problems.push({ path: `${at}/${mod}`, message: `${mod} is ${t?.kind === "enum" ? `one of ${t.values.join(", ")}` : t?.kind === "level" ? "1, 2 or 3" : "true or false"}.` });
    else out.props[prop] = v as Json;
  }
  const flag = (mod: string) => {
    if (b[mod] !== undefined && typeof b[mod] !== "boolean") cx.problems.push({ path: `${at}/${mod}`, message: `${mod} is true or false.` });
    return b[mod] === true;
  };
  const value = b[kind];
  const here = `${at}/${kind}`;
  switch (kind) {
    case "card":
    case "column":
    case "row":
      if (kind !== "card") out.props.direction = kind === "row" ? "horizontal" : "vertical";
      out.children = compileBlocks(value, here, cx);
      break;
    case "heading":
    case "text":
    case "badge":
    case "alert":
      out.text = parseTpl(value, here, cx);
      if (kind === "text" && flag("muted")) out.props.tone = "muted";
      if (kind === "alert") out.detail = parseTpl(b.detail, `${at}/detail`, cx);
      break;
    case "image":
      if (typeof value !== "string") cx.problems.push({ path: here, message: "image is the picture's https URL, or a reference to one." });
      else out.url = parseVal(value, here, cx);
      out.alt = parseTpl(b.alt, `${at}/alt`, cx);
      break;
    case "list":
      if (typeof value === "string") {
        out.source = parseSource(value, here, cx);
        out.itemTpl = parseTpl(b.item ?? "{.}", `${at}/item`, { ...cx, item: true });
      } else if (Array.isArray(value)) {
        if (b.item !== undefined) cx.problems.push({ path: `${at}/item`, message: "item formats a list read from a reference; this list is written out." });
        out.items = value.map((t, i) => parseTpl(t, `${here}/${i}`, cx) ?? []);
      } else cx.problems.push({ path: here, message: "list is a list of text, or a reference to a list with item saying how each reads." });
      break;
    case "terms":
      if (!Array.isArray(value) || !value.every((p) => Array.isArray(p) && p.length === 2)) cx.problems.push({ path: here, message: "terms is a list of [term, detail] pairs of text." });
      else out.terms = (value as Json[][]).map((p, i) => [parseTpl(p[0], `${here}/${i}/0`, cx) ?? [], parseTpl(p[1], `${here}/${i}/1`, cx) ?? []]);
      break;
    case "separator":
      if (value !== true) cx.problems.push({ path: here, message: "separator is true." });
      break;
    case "field":
    case "check":
    case "choose": {
      out.text = parseTpl(value, here, cx);
      out.hint = parseTpl(b.hint, `${at}/hint`, cx);
      if (kind === "field" && flag("number")) out.props.type = "number";
      const bind = b.bind;
      const wants: StateType = kind === "check" ? "flag" : "text";
      if (typeof bind !== "string") {
        if (bind !== undefined) cx.problems.push({ path: `${at}/bind`, message: "bind is @state or a pointer into the app's data, such as /servings." });
        break;
      }
      if (bind.startsWith("@")) {
        const type = own(cx.states, bind.slice(1));
        if (type !== wants || (kind === "field" && out.props.type === "number")) cx.problems.push({ path: `${at}/bind`, message: `${kind} writes ${kind === "field" && out.props.type === "number" ? "a number, which only a data pointer holds" : `${wants === "flag" ? "true or false" : "text"}`}; ${bind} is ${type ? `a ${type} state` : "no state of this program"}.` });
        else out.bind = `${FLUID_STATE_ROOT}/${bind.slice(1)}`;
      } else if (!isDataPointer(bind) || bind.startsWith(`${FLUID_STATE_ROOT}/`) || bind === FLUID_STATE_ROOT || bind === "/" || bind.split("/").some((s) => s.startsWith("@"))) cx.problems.push({ path: `${at}/bind`, message: `bind is @state or a fixed pointer into the app's data, such as /servings, never under ${FLUID_STATE_ROOT} and never naming __proto__, constructor or prototype.` });
      else out.bind = bind;
      if (kind === "choose") {
        if (typeof b.options === "string") {
          out.source = parseSource(b.options, `${at}/options`, cx);
          out.itemTpl = [{ ref: { kind: "item", segs: [] } }];
        } else if (Array.isArray(b.options)) out.items = b.options.map((t, i) => parseTpl(t, `${at}/options/${i}`, cx) ?? []);
        else if (b.options !== undefined) cx.problems.push({ path: `${at}/options`, message: "options is a list of text, or a reference to one." });
      }
      break;
    }
    case "button":
      out.text = parseTpl(value, here, cx);
      if (typeof b.on !== "string" || !(cx.events.has(b.on) || b.on === FLUID_BACK)) cx.problems.push({ path: `${at}/on`, message: `${JSON.stringify(b.on)} is not one of this program's events: ${[...cx.events].join(", ") || "none"}.` });
      else out.on = b.on;
      out.with = parseVal(b.with, `${at}/with`, cx);
      if (flag("primary")) out.props.emphasis = "primary";
      out.current = parseCond(b.current, `${at}/current`, cx);
      break;
    case "action": {
      const a = typeof value === "string" ? own(cx.cat.actions, value) : undefined;
      if (!a || typeof value !== "string") {
        cx.problems.push({ path: here, message: `${JSON.stringify(value)} is not one of the app's actions: ${Object.keys(cx.cat.actions).join(", ") || "none"}.` });
        break;
      }
      out.action = value;
      if (flag("primary")) out.props.emphasis = "primary";
      const input = b.input ?? {};
      if (!isObj(input)) cx.problems.push({ path: `${at}/input`, message: "input is an object of the action's fields." });
      else if (a.personOnly && Object.keys(input).length) cx.problems.push({ path: `${at}/input`, message: a.personOnly.refusal.summary, refusal: a.personOnly.refusal });
      else {
        out.input = parseInput(cx, `${at}/input`, value, a, input as Obj);
      }
      break;
    }
    case "part": {
      const spec = own(cx.cat.components, component!)!;
      out.part = component!;
      const given = b.props ?? {};
      if (!isObj(given)) {
        cx.problems.push({ path: `${at}/props`, message: "props is an object of the part's props." });
        break;
      }
      out.partProps = [];
      for (const [key, p] of Object.entries(spec.props)) {
        const v = own(given, key) as Json | undefined;
        const where = `${at}/props/${ptrEscape(key)}`;
        if (p.type.kind === "children") continue;
        if (v === undefined) {
          if (p.required) cx.problems.push({ path: where, message: `${component} needs ${key}: ${p.description}` });
          continue;
        }
        const t = p.type;
        if (t.kind === "string") {
          const tpl = parseTpl(v, where, cx);
          if (tpl) out.partProps.push([key, { tpl }]);
        } else if (t.kind === "boolean") {
          if (typeof v === "boolean") out.partProps.push([key, { val: { lit: v } }]);
          else {
            const cond = parseCond(v, where, cx);
            if (cond) out.partProps.push([key, { cond }]);
          }
        } else if ((t.kind === "strings" || t.kind === "terms") && typeof v === "string") {
          const val = parseSource(v, where, cx);
          if (val) out.partProps.push([key, { val }]);
        } else if (t.kind === "strings" && Array.isArray(v)) out.partProps.push([key, { tpls: v.map((x, i) => parseTpl(x, `${where}/${i}`, cx) ?? []) }]);
        else {
          const fault = partLiteralFault(t, v);
          if (fault) cx.problems.push({ path: where, message: `${component}'s ${key} ${fault}; got ${JSON.stringify(v)}.` });
          else out.partProps.push([key, { val: { lit: v } }]);
        }
      }
      for (const key of Object.keys(given)) if (!own(spec.props, key) || spec.props[key]!.type.kind === "children") cx.problems.push({ path: `${at}/props/${ptrEscape(key)}`, message: `${component} has no prop ${key}${spec.props[key]?.type.kind === "children" ? "; its children are the part's children" : ""}.` });
      const holds = Object.values(spec.props).some((p) => p.type.kind === "children");
      if (b.children !== undefined) {
        if (!holds) cx.problems.push({ path: `${at}/children`, message: `${component} has no children.` });
        else out.children = compileBlocks(b.children, `${at}/children`, cx);
      }
      break;
    }
    case "for": {
      if (typeof value !== "string") cx.problems.push({ path: here, message: "for is a reference to a list." });
      else out.source = parseSource(value, here, cx);
      const inner: BlockCtx = { ...cx, item: true };
      out.where = parseCond(b.where, `${at}/where`, inner);
      out.sort = parseVal(b.sort, `${at}/sort`, inner);
      out.key = parseVal(b.key, `${at}/key`, inner);
      if (b.take !== undefined) {
        if (typeof b.take !== "number" || !Number.isInteger(b.take) || b.take < 1) cx.problems.push({ path: `${at}/take`, message: "take is a whole number from 1." });
        else out.take = b.take;
      }
      out.children = compileBlocks(b.each, `${at}/each`, inner);
      if (b.empty !== undefined) out.empty = compileBlocks(b.empty, `${at}/empty`, cx);
      break;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------------------------------------------

type CStep =
  | { op: "set"; name: string; to: Val; when?: Cond }
  | { op: "toggle" | "next" | "prev" | "pause" | "stop"; name: string; when?: Cond }
  | { op: "start"; name: string; seconds?: Val; when?: Cond }
  | { op: "peek" | "go"; view: string; when?: Cond }
  | { op: "back"; when?: Cond };

/** Each step, and what it works on: the kinds of state, a view, or the view the person came from. */
export const FLUID_STEPS: Readonly<Record<string, readonly StateType[] | "view" | "back">> = {
  set: ["text", "flag", "index"],
  toggle: ["flag"],
  next: ["index"],
  prev: ["index"],
  start: ["timer"],
  pause: ["timer"],
  stop: ["timer"],
  peek: "view",
  go: "view",
  back: "back",
};

function compileSteps(v: Json, at: string, cx: Ctx, views: ReadonlySet<string>): CStep[] {
  if (!Array.isArray(v)) {
    cx.problems.push({ path: at, message: "An event is a list of steps." });
    return [];
  }
  const out: CStep[] = [];
  v.forEach((s, i) => {
    const here = `${at}/${i}`;
    const ops = isObj(s) ? Object.keys(s).filter((k) => Object.hasOwn(FLUID_STEPS, k)) : [];
    if (!isObj(s) || ops.length !== 1) return void cx.problems.push({ path: here, message: `A step is an object with one of ${Object.keys(FLUID_STEPS).join(", ")}.` });
    const op = ops[0]!;
    const allowed = op === "set" ? ["to"] : op === "start" ? ["seconds"] : [];
    for (const key of Object.keys(s)) if (key !== op && key !== "when" && !allowed.includes(key)) cx.problems.push({ path: `${here}/${key}`, message: `${op} has no ${key}.` });
    const when = parseCond(s.when, `${here}/when`, cx);
    const target = s[op];
    const kind = FLUID_STEPS[op]!;
    if (kind === "back") {
      if (target !== true) cx.problems.push({ path: `${here}/back`, message: "back is true." });
      return void out.push(when ? { op: "back", when } : { op: "back" });
    }
    if (kind === "view") {
      if (typeof target !== "string" || !views.has(target)) return void cx.problems.push({ path: `${here}/${op}`, message: `${JSON.stringify(target)} is not one of this program's views: ${[...views].join(", ")}.` });
      return void out.push({ op: op as "peek" | "go", view: target, ...(when ? { when } : {}) });
    }
    const type = typeof target === "string" ? own(cx.states, target) : undefined;
    if (typeof target !== "string" || !type || !kind.includes(type)) return void cx.problems.push({ path: `${here}/${op}`, message: `${op} works on ${kind.map((k) => (k === "index" ? "an index" : `a ${k}`)).join(" or ")} state; ${JSON.stringify(target)} is ${type ? (type === "index" ? "an index" : `a ${type}`) : "no state of this program"}.` });
    if (op === "set") {
      if (s.to === undefined) return void cx.problems.push({ path: `${here}/to`, message: "set needs to: a value or a reference." });
      const to = parseVal(s.to, `${here}/to`, cx);
      if (to) out.push({ op, name: target, to, ...(when ? { when } : {}) });
    } else if (op === "start") {
      const seconds = parseVal(s.seconds, `${here}/seconds`, cx);
      out.push({ op, name: target, ...(seconds ? { seconds } : {}), ...(when ? { when } : {}) });
    } else out.push({ op: op as "toggle" | "next" | "prev" | "pause" | "stop", name: target, ...(when ? { when } : {}) });
  });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Lowering a program
// ---------------------------------------------------------------------------------------------------------------

/** A program lowered and checked against a catalog: what `renderFluid` and `pressFluid` run. Opaque to callers. */
export interface CompiledFluid {
  readonly catalog: Catalog;
  readonly program: FluidProgram;
  readonly states: Readonly<Record<string, StateType>>;
  readonly starts: Readonly<Record<string, Json>>;
  readonly indexes: Readonly<Record<string, Val>>;
  readonly views: Readonly<Record<string, CBlock[]>>;
  readonly events: Readonly<Record<string, CStep[]>>;
  readonly reads: readonly (readonly [string, string, readonly (readonly [string, Val])[]])[];
}

/**
 * Lowers a program against an app's catalog, when the app builds or live, with the same checks: every block, state,
 * reference, event, view and action, each against what the catalog and the program hold. It gives the lowered program,
 * or every problem with its path in the program, and nothing that can run. ViewButton joins the catalog (`fluidCatalog`).
 */
export function compileFluid(cat: Catalog, program: unknown): { fluid: CompiledFluid } | { problems: FluidProblem[] } {
  if (!isObj(cat) || typeof cat.catalogId !== "string" || !isObj(cat.components) || !isObj(cat.actions)) {
    return { problems: [{ path: "/catalog", message: "Expected a loaded catalog. Fix: pass the A2UI catalog JSON through loadCatalog before compileFluid." }] };
  }
  const catalogProblems = agentCatalogProblems(cat);
  if (catalogProblems.length) return { problems: catalogProblems };
  const shape = 'A program is { "fluid": 1, "start": view, "views": { view: [blocks] }, "state"?: { name: { type: start } }, "on"?: { event: [steps] } }.';
  if (!isObj(program)) return { problems: [{ path: "", message: shape }] };
  const deep = tooDeep(program);
  if (deep) return { problems: [deep] };
  const big = tooBig(program);
  if (big) return { problems: [big] };
  const problems: FluidProblem[] = [];
  if (program.rev !== undefined && typeof program.rev !== "string") problems.push({ path: "/rev", message: "rev is text." });
  for (const key of Object.keys(program)) if (!["fluid", "rev", "start", "views", "state", "on", "reads"].includes(key)) problems.push({ path: `/${ptrEscape(key)}`, message: `A program has no ${key}. ${shape}` });
  if (program.fluid !== FLUID_VERSION) problems.push({ path: "/fluid", message: `fluid is ${FLUID_VERSION}, the version of the program format this core reads.` });
  const full = fluidCatalog(cat);
  const states: Record<string, StateType> = {};
  const starts: Record<string, Json> = {};
  const indexSources: Record<string, Json> = {};
  const stateDecls = program.state ?? {};
  if (!isObj(stateDecls)) problems.push({ path: "/state", message: "state is an object of { name: { type: start } }." });
  else
    for (const [name, decl] of Object.entries(stateDecls)) {
      const at = `/state/${ptrEscape(name)}`;
      const types = isObj(decl) ? Object.keys(decl) : [];
      const type = types[0] as StateType | undefined;
      if (!NAME.test(name)) problems.push({ path: at, message: "A state's name starts with a lower-case letter and holds letters and digits, and is never constructor or prototype." });
      else if (!isObj(decl) || types.length !== 1 || !STATE_TYPES.includes(type!)) problems.push({ path: at, message: 'A state is one of {"text": "" or null}, {"flag": false}, {"index": "/a/list"} or {"timer": null}.' });
      else {
        const start = decl[type!] as Json;
        const ok = type === "text" ? typeof start === "string" || start === null : type === "flag" ? typeof start === "boolean" : type === "index" ? typeof start === "string" && isRefText(start) : start === null;
        if (!ok) problems.push({ path: `${at}/${type}`, message: type === "text" ? "A text state starts as text or null." : type === "flag" ? "A flag state starts true or false." : type === "index" ? "An index state names its list, such as /recipe/steps." : "A timer state starts null." });
        else {
          states[name] = type!;
          starts[name] = type === "index" ? 0 : start;
          if (type === "index") indexSources[name] = start;
        }
      }
    }
  const views = isObj(program.views) ? program.views : {};
  if (!isObj(program.views) || !Object.keys(program.views).length) problems.push({ path: "/views", message: "views is an object of at least one { view: [blocks] }." });
  const viewNames = new Set(Object.keys(views));
  if (typeof program.start !== "string" || !viewNames.has(program.start)) problems.push({ path: "/start", message: `start is one of the program's views: ${[...viewNames].join(", ") || "none"}.` });
  const on = program.on ?? {};
  if (!isObj(on)) problems.push({ path: "/on", message: "on is an object of { event: [steps] }." });
  const eventNames = new Set(isObj(on) ? Object.keys(on) : []);
  const base: Ctx = { problems, states, item: false, value: false };
  const indexes: Record<string, Val> = {};
  // An index's list may turn on a text or flag state, never on an index or a timer, so reading one never loops.
  const listStates = Object.fromEntries(Object.entries(states).filter(([, t]) => t === "text" || t === "flag"));
  for (const [name, source] of Object.entries(indexSources)) {
    const v = parseVal(source, `/state/${ptrEscape(name)}/index`, { ...base, states: listStates });
    if (v) indexes[name] = v;
  }
  const ids = new Map<string, string>([[FLUID_ROOT, "the surface's own root"]]);
  for (const v of viewNames) {
    if (ids.has(v)) problems.push({ path: `/views/${ptrEscape(v)}`, message: `${v} is the surface's own root; give the view another name.` });
    if (!ID.test(v)) problems.push({ path: `/views/${ptrEscape(v)}`, message: "A view's name starts with a letter and holds letters, digits, - and _, and is never constructor or prototype." });
    ids.set(v, `/views/${ptrEscape(v)}`);
  }
  const bx: BlockCtx = { ...base, cat: full, events: eventNames, ids, count: { blocks: 0 } };
  const compiled: Record<string, CBlock[]> = {};
  for (const [v, blocks] of Object.entries(views)) compiled[v] = compileBlocks(blocks as Json, `/views/${ptrEscape(v)}`, bx);
  const reads: [string, string, [string, Val][]][] = [];
  const readDecls = program.reads ?? {};
  if (!isObj(readDecls)) problems.push({ path: "/reads", message: "reads is an object of { pointer: { action, input? } }." });
  else
    for (const [pointer, r] of Object.entries(readDecls)) {
      const at = `/reads/${ptrEscape(pointer)}`;
      const a = isObj(r) && typeof r.action === "string" ? own(full.actions, r.action) : undefined;
      if (!isDataPointer(pointer) || pointer === "/" || pointer === FLUID_STATE_ROOT || pointer.startsWith(`${FLUID_STATE_ROOT}/`)) problems.push({ path: at, message: `A read writes at a pointer into the app's data, such as /transcript, never / or under ${FLUID_STATE_ROOT}.` });
      else if (!isObj(r) || Object.keys(r).some((k) => k !== "action" && k !== "input") || (r.input !== undefined && !isObj(r.input))) problems.push({ path: at, message: "A read is { action, input? }." });
      else if (!a) problems.push({ path: `${at}/action`, message: `${JSON.stringify(r.action)} is not one of the app's actions: ${Object.keys(full.actions).join(", ") || "none"}.` });
      else if (a.consent !== "read") problems.push({ path: `${at}/action`, message: `${r.action} is a ${a.consent} action; a surface reads only by an action whose consent is read, and changes nothing by reading.` });
      else {
        reads.push([pointer, r.action as string, parseInput(base, `${at}/input`, r.action as string, a, (r.input ?? {}) as Obj)]);
      }
    }
  const events: Record<string, CStep[]> = {};
  if (isObj(on))
    for (const [e, steps] of Object.entries(on)) {
      if (!NAME.test(e)) problems.push({ path: `/on/${ptrEscape(e)}`, message: "An event's name starts with a lower-case letter and holds letters and digits, and is never constructor or prototype." });
      events[e] = compileSteps(steps as Json, `/on/${ptrEscape(e)}`, { ...base, value: true }, viewNames);
    }
  if (problems.length) return { problems };
  return { fluid: { catalog: full, program: structuredClone(program) as unknown as FluidProgram, states, starts, indexes, views: compiled, events, reads } };
}

/** The problem with a program or a patch nested past FLUID_MAX_DEPTH, where it first does, or undefined. */
function tooDeep(v: unknown): FluidProblem | undefined {
  const at = tooNestedAt(v, "", MAX_NESTING - FLUID_MAX_DEPTH);
  return at === undefined ? undefined : { path: at, message: `This value is more than ${FLUID_MAX_DEPTH} lists and objects deep; a program or a patch nests less.` };
}

/** The problem with a program or a patch over FLUID_MAX_BYTES as UTF-8 JSON, or undefined. */
function tooBig(v: unknown): FluidProblem | undefined {
  const bytes = utf8Length(JSON.stringify(v));
  return bytes > FLUID_MAX_BYTES ? { path: "", message: `This is ${bytes} bytes of JSON; a program or a patch is at most ${FLUID_MAX_BYTES}.` } : undefined;
}

// ---------------------------------------------------------------------------------------------------------------
// Running a program
// ---------------------------------------------------------------------------------------------------------------

/** A run at the program's start: every state at its start value, on the start view. */
export function startRun(f: CompiledFluid): FluidRun {
  return { values: structuredClone(f.starts) as { [name: string]: Json }, stack: [{ view: f.program.start }] };
}

interface Scope {
  data: Json;
  run: FluidRun;
  now: number;
  item?: Json;
  value?: Json;
}

const timerLeft = (t: Json | undefined, now: number): number | null => {
  if (!isObj(t)) return null;
  if (typeof t.endsAt === "number") return Math.max(0, Math.ceil((t.endsAt - now) / 1000));
  if (typeof t.left === "number") return t.left;
  return null;
};

function listAt(f: CompiledFluid, name: string, s: Scope): Json[] {
  const src = own(f.indexes, name);
  const list = src ? evalVal(f, src, s) : undefined;
  return Array.isArray(list) ? list : [];
}

/** An index as it reads now: within its list, from 0. */
function indexNow(f: CompiledFluid, name: string, s: Scope): number {
  const count = listAt(f, name, s).length;
  const v = s.run.values[name];
  const n = typeof v === "number" && Number.isInteger(v) ? v : 0;
  return Math.max(0, Math.min(n, count - 1));
}

function stateValue(f: CompiledFluid, name: string, prop: string, s: Scope): Json | undefined {
  const type = f.states[name];
  const v = s.run.values[name];
  if (type === "index") {
    const count = listAt(f, name, s).length;
    const n = indexNow(f, name, s);
    return prop === "n" ? n + 1 : prop === "count" ? count : prop === "first" ? n === 0 : prop === "last" ? n >= count - 1 : n;
  }
  if (type === "timer") {
    const left = timerLeft(v, s.now);
    const paused = isObj(v) && typeof v.left === "number";
    if (prop === "running") return left !== null && left > 0 && !paused;
    if (prop === "paused") return paused;
    if (prop === "done") return left === 0;
    return left;
  }
  return v;
}

function segText(f: CompiledFluid, seg: Seg, s: Scope): string {
  return typeof seg === "string" ? seg : asText(stateValue(f, seg.state, "", s));
}

function evalRef(f: CompiledFluid, r: Ref, s: Scope): Json | undefined {
  if (r.kind === "value") return s.value ?? null;
  if (r.kind === "state") return stateValue(f, r.name, r.prop, s);
  const pointer = r.segs.map((g) => `/${ptrEscape(segText(f, g, s))}`).join("");
  return getPointer(r.kind === "item" ? (s.item ?? null) : s.data, pointer);
}

const evalVal = (f: CompiledFluid, v: Val, s: Scope): Json | undefined => ("lit" in v ? v.lit : evalRef(f, v.ref, s));

const clock = (v: Json | undefined): string => {
  if (typeof v !== "number" || !Number.isFinite(v)) return "";
  const total = Math.max(0, Math.round(v));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};

function evalTpl(f: CompiledFluid, t: Tpl, s: Scope): string {
  return t.map((p) => (typeof p === "string" ? p : p.fmt === "clock" ? clock(evalRef(f, p.ref, s)) : p.fmt === "count" ? String(((v) => (Array.isArray(v) ? v.length : 0))(evalRef(f, p.ref, s))) : asText(evalRef(f, p.ref, s)))).join("");
}

const truthy = (v: Json | undefined): boolean => !(v === undefined || v === null || v === false || v === "" || v === 0 || (Array.isArray(v) && v.length === 0));

function evalCond(f: CompiledFluid, c: Cond, s: Scope): boolean {
  if ("truthy" in c) return truthy(evalRef(f, c.truthy, s)) !== (c.not === true);
  if ("c" in c) return !evalCond(f, c.c, s);
  if ("cs" in c) return c.op === "all" ? c.cs.every((x) => evalCond(f, x, s)) : c.cs.some((x) => evalCond(f, x, s));
  const a = evalVal(f, c.a, s);
  const b = evalVal(f, c.b, s);
  if (c.op === "eq") return sameJson(a ?? null, b ?? null);
  if (Array.isArray(a)) return a.some((x) => sameJson(x, b ?? null));
  return asText(a).toLowerCase().includes(asText(b).toLowerCase());
}

/** Sorts numbers by value, then everything else by its text, code unit by code unit, so every kit sorts alike. */
function compareSort(a: Json | undefined, b: Json | undefined): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "number") return -1;
  if (typeof b === "number") return 1;
  const x = asText(a);
  const y = asText(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

const keyPart = (k: string) => k.replace(/~/g, "~0").replace(/\./g, "~1");

interface RenderCx {
  f: CompiledFluid;
  count: number;
  problems: FluidProblem[];
}

/**
 * The list a for, a list or a choose reads: nothing yet when its reference holds nothing (data still to arrive), and a
 * problem, never an empty list, when it holds something that isn't a list.
 */
function listOf(rx: RenderCx, b: CBlock, s: Scope): Json[] {
  const v = b.source ? evalVal(rx.f, b.source, s) : undefined;
  if (v === undefined || v === null) return [];
  if (Array.isArray(v)) return v;
  rx.problems.push({ path: `${b.at}/${b.kind === "choose" ? "options" : b.kind}`, message: `reads ${JSON.stringify(v).slice(0, 80)}, which is not a list.` });
  return [];
}

function renderBlocks(rx: RenderCx, blocks: readonly CBlock[], s: Scope, parent: string, suffix: string): ComposedNode[] {
  const nodes: ComposedNode[] = [];
  blocks.forEach((b, i) => {
    if (rx.problems.length) return;
    if (b.when && !evalCond(rx.f, b.when, s)) return;
    const id = b.id !== undefined ? `${b.id}${suffix}` : `${parent}.${i}`;
    if (b.kind === "for") {
      const list = listOf(rx, b, s);
      let items = list.map((item, index) => ({ item, index }));
      if (b.where) items = items.filter((it) => evalCond(rx.f, b.where!, { ...s, item: it.item }));
      if (b.sort) items = items.map((it) => ({ ...it, by: evalVal(rx.f, b.sort!, { ...s, item: it.item }) })).sort((x, y) => compareSort(x.by, y.by) || x.index - y.index);
      if (b.take !== undefined) items = items.slice(0, b.take);
      if (!items.length && b.empty) nodes.push(...renderBlocks(rx, b.empty, s, id, suffix));
      const seen = new Map<string, number>();
      for (const it of items) {
        const raw = b.key ? asText(evalVal(rx.f, b.key, { ...s, item: it.item })) : String(it.index);
        const n = seen.get(raw) ?? 0;
        seen.set(raw, n + 1);
        // Escaping leaves a ~ only before 0 or 1, so ~d and a count never meet an escaped key.
        const key = `${keyPart(raw)}${n ? `~d${n}` : ""}`;
        nodes.push(...renderBlocks(rx, b.children ?? [], { ...s, item: it.item }, `${id}.${key}`, `${suffix}.${key}`));
      }
      return;
    }
    if (++rx.count > FLUID_MAX_NODES) return void rx.problems.push({ path: b.at, message: `This view renders more than ${FLUID_MAX_NODES} nodes; show fewer, such as with take.` });
    const node = renderNode(rx, b, s, id, suffix);
    if (node) nodes.push(node);
  });
  return nodes;
}

function renderNode(rx: RenderCx, b: CBlock, s: Scope, id: string, suffix: string): ComposedNode | undefined {
  const f = rx.f;
  const tpl = (t: Tpl | undefined) => (t ? evalTpl(f, t, s) : "");
  const props: Obj = {};
  const component = b.kind === "part" ? b.part! : FLUID_BLOCKS[b.kind].component!;
  let children: ComposedNode[] = [];
  switch (b.kind) {
    case "card":
    case "column":
    case "row":
      if (b.kind !== "card") Object.assign(props, { direction: "vertical", gap: "medium" });
      children = renderBlocks(rx, b.children ?? [], s, id, suffix);
      break;
    case "heading":
      Object.assign(props, { text: tpl(b.text), level: 2 });
      break;
    case "text":
      Object.assign(props, { text: tpl(b.text), tone: "default" });
      break;
    case "badge":
      Object.assign(props, { text: tpl(b.text), tone: "neutral" });
      break;
    case "alert":
      Object.assign(props, { title: tpl(b.text), ...(b.detail ? { text: tpl(b.detail) } : {}), tone: "info" });
      break;
    case "image":
      Object.assign(props, { url: asText(b.url ? evalVal(f, b.url, s) : null), description: tpl(b.alt), aspect: "landscape" });
      break;
    case "list": {
      const items = b.items ? b.items.map(tpl) : listOf(rx, b, s).map((item) => evalTpl(f, b.itemTpl ?? [], { ...s, item }));
      Object.assign(props, { items, ordered: false });
      break;
    }
    case "terms":
      props.items = (b.terms ?? []).map(([t, d]) => ({ term: tpl(t), detail: tpl(d) }));
      break;
    case "separator":
      break;
    case "field":
      Object.assign(props, { label: tpl(b.text), value: b.bind!, ...(b.hint ? { hint: tpl(b.hint) } : {}), type: "text", multiline: false });
      break;
    case "check":
      Object.assign(props, { label: tpl(b.text), value: b.bind!, ...(b.hint ? { hint: tpl(b.hint) } : {}) });
      break;
    case "choose": {
      const options = b.items ? b.items.map(tpl) : listOf(rx, b, s).map((item) => evalTpl(f, b.itemTpl ?? [], { ...s, item }));
      Object.assign(props, { label: tpl(b.text), value: b.bind!, options, ...(b.hint ? { hint: tpl(b.hint) } : {}) });
      break;
    }
    case "button": {
      const value = b.with ? evalVal(f, b.with, s) : undefined;
      Object.assign(props, { label: tpl(b.text), event: b.on!, ...(value === undefined || value === null ? {} : { value: asText(value) }), emphasis: "secondary", current: b.current ? evalCond(f, b.current, s) : false });
      break;
    }
    case "action": {
      const input = resolveInput(f, b.action!, b.input ?? [], s, `${b.at}/input`, rx.problems);
      Object.assign(props, actionButtonProps(f.catalog, b.action!, input), { emphasis: "secondary" });
      break;
    }
    case "part":
      for (const [key, p] of b.partProps ?? []) {
        if ("tpl" in p) props[key] = tpl(p.tpl);
        else if ("cond" in p) props[key] = evalCond(f, p.cond, s);
        else if ("tpls" in p) props[key] = p.tpls.map(tpl);
        else {
          const v = evalVal(f, p.val, s);
          if (v !== undefined) props[key] = v;
        }
      }
      children = renderBlocks(rx, b.children ?? [], s, id, suffix);
      break;
    case "for":
      return undefined;
  }
  Object.assign(props, b.props);
  if (b.label) props["@label"] = tpl(b.label);
  return { id, component, props, children };
}

/**
 * An action's input as it stands: each reference read now, a field whose reference holds nothing left out, and every
 * value checked against its field's kind, so no malformed value reaches the app.
 */
function resolveInput(f: CompiledFluid, action: string, input: readonly (readonly [string, Val])[], s: Scope, at: string, problems: FluidProblem[]): Obj {
  const out: Obj = {};
  const a = f.catalog.actions[action]!;
  for (const [k, v] of input) {
    const got = evalVal(f, v, s);
    if (got === undefined || got === null) continue;
    const fault = inputFault(a.input[k]!, got);
    if (fault) problems.push({ path: `${at}/${ptrEscape(k)}`, message: `${action}'s ${k} ${fault}.` });
    else out[k] = got;
  }
  return out;
}

/** The data model a renderer's fields read and write: the app's data, and the surface's text and flag states under `/@`. */
function modelFor(f: CompiledFluid, data: Json, run: FluidRun): Obj {
  const states: Obj = {};
  for (const [name, type] of Object.entries(f.states)) if (type === "text" || type === "flag") states[name] = run.values[name] ?? f.starts[name] ?? null;
  return { ...(isObj(data) ? (data as Obj) : {}), "@": states };
}

/** A number a value gives: a finite number, or text that reads as one ("60"), else undefined. */
function numberOf(v: Json | undefined): number | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : Number.NaN;
  return Number.isFinite(n) ? n : undefined;
}

const nowProblem = (now: unknown): FluidProblem[] => (typeof now === "number" && Number.isSafeInteger(now) ? [] : [{ path: "/now", message: "now is whole milliseconds since the epoch." }]);

/**
 * Every problem with a run against its program: it is what startRun, pressFluid and carryRun give, each state's value
 * of its type and the views the program's, at most FLUID_MAX_STACK deep. A run a host kept is checked before it runs, so
 * a malformed one is refused rather than drawn; carryRun mends one from an older program.
 */
export function runProblems(f: CompiledFluid, run: unknown): FluidProblem[] {
  if (!isObj(run) || !isObj(run.values) || !Array.isArray(run.stack) || Object.keys(run).some((k) => k !== "values" && k !== "stack")) return [{ path: "", message: "A run is { values, stack }. Fix: startRun, or carryRun to mend one." }];
  const problems: FluidProblem[] = [];
  const stack = run.stack as unknown[];
  if (stack.length < 1 || stack.length > FLUID_MAX_STACK) problems.push({ path: "/stack", message: `A run's stack holds 1 to ${FLUID_MAX_STACK} views; this one holds ${stack.length}.` });
  stack.forEach((fr, i) => {
    if (!frameFits(f, fr) || Object.keys(fr as object).some((k) => !["view", "focus", "anchor"].includes(k)) || ((fr as Obj).focus !== undefined && typeof (fr as Obj).focus !== "string") || ((fr as Obj).anchor !== undefined && typeof (fr as Obj).anchor !== "string")) problems.push({ path: `/stack/${i}`, message: `A frame is { view, focus?, anchor? }, its view one of this program's: ${Object.keys(f.views).join(", ")}.` });
  });
  const values = run.values as Obj;
  for (const key of Object.keys(values)) if (!Object.hasOwn(f.states, key)) problems.push({ path: `/values/${ptrEscape(key)}`, message: `${key} is no state of this program. Fix: carryRun.` });
  for (const [name, type] of Object.entries(f.states)) {
    const v = values[name];
    if (!valueFits(type, v)) problems.push({ path: `/values/${ptrEscape(name)}`, message: `${name} is ${type === "text" ? "text or null" : type === "flag" ? "true or false" : type === "index" ? "a whole number from 0" : "null, { endsAt } in whole milliseconds, or { left } in whole seconds above 0"}.` });
  }
  return problems;
}

/** Whether a value is one a state of this type holds: text or null, true or false, a whole number from 0, or a timer. */
function valueFits(type: StateType, v: unknown): boolean {
  if (type === "text") return typeof v === "string" || v === null;
  if (type === "flag") return typeof v === "boolean";
  if (type === "index") return Number.isSafeInteger(v) && (v as number) >= 0;
  if (v === null) return true;
  if (!isObj(v) || Object.keys(v).length !== 1) return false;
  // Own keys only: a value with another prototype never passes on a key it inherits.
  if (Object.hasOwn(v, "endsAt")) return Number.isSafeInteger(v.endsAt);
  return Object.hasOwn(v, "left") && Number.isSafeInteger(v.left) && (v.left as number) > 0;
}

/** Whether a frame names one of this program's views: the part of a frame carryRun can keep. */
const frameFits = (f: CompiledFluid, fr: unknown): fr is Obj & { view: string } => isObj(fr) && typeof fr.view === "string" && Object.hasOwn(f.views, fr.view);

/** Every problem with what a call was given: the time, the run, and data no deeper than MAX_NESTING. */
function givenProblems(f: CompiledFluid, data: Json, run: FluidRun, now: number): FluidProblem[] {
  const deep = tooNestedAt(data, "/data");
  return [...nowProblem(now), ...runProblems(f, run).map((p) => ({ ...p, path: `/run${p.path}` })), ...(deep === undefined ? [] : [{ path: deep, message: `The data is more than ${MAX_NESTING} lists and objects deep.` }])];
}

/**
 * What the person sees now: the tree of the view they are on, checked against the catalog (`validateTree`); the data
 * model its fields read and write; and `wakeAt`, the time the tree next changes by itself (a running timer's next
 * second), when it does. Or every problem, and nothing to draw.
 */
export function renderFluid(f: CompiledFluid, data: Json, run: FluidRun, now: number): { tree: ComposedNode; data: Obj; wakeAt?: number } | { problems: FluidProblem[] } {
  const bad = givenProblems(f, data, run, now);
  if (bad.length) return { problems: bad };
  const frame = run.stack.at(-1)!;
  const blocks = f.views[frame.view]!;
  const rx: RenderCx = { f, count: 1, problems: [] };
  const s: Scope = { data, run, now };
  const children = renderBlocks(rx, blocks, s, frame.view, "");
  if (rx.problems.length) return { problems: rx.problems };
  // The root keeps one id while the view changes, so a renderer that applies updates can follow a peek (updateBetween).
  const view: ComposedNode = { id: frame.view, component: "Stack", props: { direction: "vertical", gap: "medium" }, children };
  const tree: ComposedNode = { id: FLUID_ROOT, component: "Stack", props: { direction: "vertical", gap: "medium" }, children: [view] };
  const invalid = validateTree(f.catalog, tree);
  if (invalid.length) return { problems: invalid };
  let wakeAt: number | undefined;
  for (const [name, type] of Object.entries(f.states)) {
    const t = run.values[name];
    if (type !== "timer" || !isObj(t) || typeof t.endsAt !== "number" || t.endsAt <= now) continue;
    const step = (t.endsAt - now) % 1000 || 1000;
    wakeAt = Math.min(wakeAt ?? Infinity, now + step);
  }
  return { tree, data: modelFor(f, data, run), ...(wakeAt === undefined ? {} : { wakeAt }) };
}

/**
 * The reads the host runs for the surface as it stands: for each of the program's `reads`, the pointer it fills, the
 * read action and its input, resolved against the data and the run (so it changes when a state its input reads
 * changes). The surface itself never fetches: the host runs each through its own door for the person, with its own
 * authority, and puts what it gives at the pointer.
 */
export function fluidReads(f: CompiledFluid, data: Json, run: FluidRun, now: number): { reads: { path: string; action: string; input: Obj }[] } | { problems: FluidProblem[] } {
  const bad = givenProblems(f, data, run, now);
  if (bad.length) return { problems: bad };
  const s: Scope = { data, run, now };
  const problems: FluidProblem[] = [];
  const reads = f.reads.map(([path, action, input]) => ({ path, action, input: resolveInput(f, action, input, s, `/reads/${ptrEscape(path)}/input`, problems) }));
  return problems.length ? { problems } : { reads };
}

/**
 * What a press does: runs the event's steps in order, each `when` read as the steps before it left the state, and gives
 * the new run, plus `focus` (the id to move focus to) and `anchor` (the id to bring into view) when the view changed. A
 * press never reaches the app. `$back` is the platform's own back, which leaves a peek as a `back` step does. An event
 * the program lacks is a problem, never ignored.
 */
export function pressFluid(f: CompiledFluid, data: Json, run: FluidRun, press: FluidPress, now: number): { run: FluidRun; focus?: string; anchor?: string } | { problems: FluidProblem[] } {
  const bad = givenProblems(f, data, run, now);
  if (bad.length) return { problems: bad };
  if (!isObj(press) || typeof press.on !== "string") return { problems: [{ path: "/on", message: "A press is { on: event, value?, from?, anchor? }." }] };
  for (const key of ["value", "from", "anchor"] as const) if (press[key] !== undefined && typeof press[key] !== "string") return { problems: [{ path: `/${key}`, message: `${key} is text.` }] };
  const steps: CStep[] | undefined = press.on === FLUID_BACK ? [{ op: "back" }] : own(f.events, press.on);
  if (!steps) return { problems: [{ path: "/on", message: `${JSON.stringify(press.on)} is not one of this program's events: ${Object.keys(f.events).join(", ") || "none"}, or ${FLUID_BACK}.` }] };
  const next: FluidRun = structuredClone(run);
  let focus: string | undefined;
  let anchor: string | undefined;
  // A press changes all or nothing: a step that can't do what it says refuses the whole press, with the step's path.
  const refuse = (i: number, message: string) => ({ problems: [{ path: press.on === FLUID_BACK ? "/on" : `/on/${ptrEscape(press.on)}/${i}`, message }] });
  for (const [i, step] of steps.entries()) {
    const s: Scope = { data, run: next, now, value: press.value ?? null };
    if (step.when && !evalCond(f, step.when, s)) continue;
    const top = next.stack.at(-1)!;
    switch (step.op) {
      case "set": {
        const v = evalVal(f, step.to, s);
        const type = f.states[step.name];
        if (type === "text") next.values[step.name] = v === undefined || v === null ? null : asText(v);
        else if (type === "flag") next.values[step.name] = truthy(v);
        else {
          const n = numberOf(v);
          if (n === undefined || !Number.isInteger(n) || n < 0) return refuse(i, `set ${step.name} takes a whole number from 0; got ${JSON.stringify(v ?? null)}.`);
          next.values[step.name] = Math.max(0, Math.min(n, listAt(f, step.name, s).length - 1));
        }
        break;
      }
      case "toggle":
        next.values[step.name] = next.values[step.name] !== true;
        break;
      case "next":
      case "prev": {
        const count = listAt(f, step.name, s).length;
        next.values[step.name] = Math.max(0, Math.min(indexNow(f, step.name, s) + (step.op === "next" ? 1 : -1), count - 1));
        break;
      }
      case "start": {
        const t = next.values[step.name];
        let endsAt: number;
        if (step.seconds) {
          const given = evalVal(f, step.seconds, s);
          const secs = numberOf(given);
          if (secs === undefined || secs <= 0) return refuse(i, `start ${step.name} takes seconds above 0, as a number or as text such as "60"; got ${JSON.stringify(given ?? null)}.`);
          endsAt = now + Math.round(secs * 1000);
        } else if (isObj(t) && typeof t.left === "number") endsAt = now + t.left * 1000;
        else break;
        // A deadline past what a whole number of milliseconds holds exactly would leave the run malformed.
        if (!Number.isSafeInteger(endsAt)) return refuse(i, `start ${step.name} would end later than a run can hold. Fix: fewer seconds.`);
        next.values[step.name] = { endsAt };
        break;
      }
      case "pause": {
        const left = timerLeft(next.values[step.name], now);
        if (left !== null && left > 0) next.values[step.name] = { left };
        break;
      }
      case "stop":
        next.values[step.name] = null;
        break;
      case "peek":
        if (top.view === step.view) break;
        if (next.stack.length >= FLUID_MAX_STACK) return refuse(i, `peek ${step.view} would go ${FLUID_MAX_STACK + 1} views deep; a person goes back before peeking past ${FLUID_MAX_STACK}.`);
        if (press.from !== undefined) top.focus = press.from;
        else delete top.focus;
        if (press.anchor !== undefined) top.anchor = press.anchor;
        else delete top.anchor;
        next.stack.push({ view: step.view });
        focus = step.view;
        anchor = undefined;
        break;
      case "go":
        if (top.view === step.view) break;
        next.stack[next.stack.length - 1] = { view: step.view };
        focus = step.view;
        anchor = undefined;
        break;
      case "back": {
        if (next.stack.length < 2) break;
        next.stack.pop();
        const back = next.stack.at(-1)!;
        focus = back.focus ?? back.view;
        anchor = back.anchor;
        break;
      }
    }
  }
  return { run: next, ...(focus === undefined ? {} : { focus }), ...(anchor === undefined ? {} : { anchor }) };
}

/**
 * A run after a field wrote `value` at `pointer` in the data model `renderFluid` gave. A write under `/@` sets the text
 * or flag state it names; any other write is the app's data, which the renderer keeps, and leaves the run as it was. A
 * write to a state the program lacks, or of the wrong type, is a problem.
 */
export function writeFluid(f: CompiledFluid, run: FluidRun, pointer: string, value: Json): { run: FluidRun } | { problems: FluidProblem[] } {
  const bad = runProblems(f, run).map((p) => ({ ...p, path: `/run${p.path}` }));
  if (bad.length) return { problems: bad };
  if (pointer !== FLUID_STATE_ROOT && !pointer.startsWith(`${FLUID_STATE_ROOT}/`)) return { run };
  const name = ptrUnescape(pointer.slice(FLUID_STATE_ROOT.length + 1));
  const type = own(f.states, name);
  if (type !== "text" && type !== "flag") return { problems: [{ path: "/pointer", message: `${pointer} is no text or flag state of this program, so no field writes there.` }] };
  if (type === "flag" ? typeof value !== "boolean" : value !== null && typeof value !== "string") return { problems: [{ path: "/value", message: `${name} is ${type === "flag" ? "true or false" : "text or null"}.` }] };
  return { run: { ...structuredClone(run), values: { ...structuredClone(run.values), [name]: value } } };
}

/**
 * A run carried to a new lowering of its program, as a live patch gives: each value whose state keeps its name and
 * type stays, a new state starts at its start value, a removed one goes, and the person stays on each view that is
 * still there (the start view when none is).
 */
export function carryRun(f: CompiledFluid, run: unknown): FluidRun {
  const given = isObj(run) && isObj(run.values) ? run.values : {};
  const values: { [name: string]: Json } = {};
  for (const [name, type] of Object.entries(f.states)) {
    const v = own(given, name);
    values[name] = structuredClone((valueFits(type, v) ? v : f.starts[name]) as Json);
  }
  // Each frame keeps its view, and its focus and anchor only where they are text, so the run it gives is well formed.
  const frames = isObj(run) && Array.isArray(run.stack) ? (run.stack as unknown[]) : [];
  const stack = frames
    .filter((fr) => frameFits(f, fr))
    .slice(-FLUID_MAX_STACK)
    .map((fr) => ({ view: fr.view, ...(typeof fr.focus === "string" ? { focus: fr.focus } : {}), ...(typeof fr.anchor === "string" ? { anchor: fr.anchor } : {}) }));
  return { values, stack: stack.length ? stack : [{ view: f.program.start }] };
}

// ---------------------------------------------------------------------------------------------------------------
// Live edits
// ---------------------------------------------------------------------------------------------------------------

/**
 * A program after a patch (`FluidPatch`), or every problem and no change: views, states and events by name, then each
 * of `blocks` by id. A block id the program lacks is a problem, never ignored. Lower the result with compileFluid,
 * then carry the run over with carryRun.
 */
export function patchFluid(program: FluidProgram, patch: unknown): { program: FluidProgram } | { problems: FluidProblem[] } {
  const shape = "A patch is { base?, rev?, start?, state?, views?, on?, reads?, blocks? }: each by name or id, and null removes.";
  if (!isObj(patch)) return { problems: [{ path: "", message: shape }] };
  const deep = tooDeep(patch);
  if (deep) return { problems: [deep] };
  const big = tooBig(patch);
  if (big) return { problems: [big] };
  const problems: FluidProblem[] = [];
  const next = structuredClone(program) as unknown as Obj & { views: Obj; state?: Obj; on?: Obj; reads?: Obj };
  for (const key of Object.keys(patch)) if (!["base", "rev", "start", "state", "views", "on", "blocks", "reads"].includes(key)) problems.push({ path: `/${ptrEscape(key)}`, message: `A patch has no ${key}. ${shape}` });
  if ((program.rev !== undefined || patch.base !== undefined) && patch.base !== program.rev) problems.push({ path: "/base", message: program.rev === undefined ? `This patch is to ${JSON.stringify(patch.base)}, and the program has no revision, so it was written for another one. Fix: patch the program as it is now, without base.` : `This patch is to ${JSON.stringify(patch.base ?? null)}, and the program is at ${JSON.stringify(program.rev)}; patch the program as it is now.` });
  if (patch.rev !== undefined) {
    if (typeof patch.rev !== "string") problems.push({ path: "/rev", message: "rev is text." });
    else next.rev = patch.rev;
  }
  if (patch.start !== undefined) next.start = patch.start as Json;
  for (const part of ["state", "views", "on", "reads"] as const) {
    const edits = patch[part];
    if (edits === undefined) continue;
    if (!isObj(edits)) {
      problems.push({ path: `/${part}`, message: `${part} is an object by name; null removes one.` });
      continue;
    }
    const target = (isObj(next[part]) ? next[part] : {}) as Obj;
    for (const [name, v] of Object.entries(edits)) {
      if (!isSafePointer(`/${name}`)) problems.push({ path: `/${part}/${ptrEscape(name)}`, message: "A name is never __proto__, constructor or prototype." });
      else if (v === null) delete target[name];
      else target[name] = v as Json;
    }
    next[part] = target;
  }
  const blocks = patch.blocks;
  if (blocks !== undefined) {
    if (!isObj(blocks)) problems.push({ path: "/blocks", message: "blocks is an object of { id: block }; null removes one." });
    else
      for (const [id, block] of Object.entries(blocks)) {
        const found = replaceBlock(next.views, id, block as Json);
        if (!found) problems.push({ path: `/blocks/${ptrEscape(id)}`, message: `${JSON.stringify(id)} is no block's id in the program; replace a block it has, or the block that should hold this one.` });
      }
  }
  return problems.length ? { problems } : { program: next as unknown as FluidProgram };
}

/** Replaces, or with null removes, the block with this id in any view; false when no block has it. */
function replaceBlock(views: Obj, id: string, by: Json): boolean {
  const walk = (list: Json[]): boolean => {
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (!isObj(b)) continue;
      if (b.id === id) {
        if (by === null) list.splice(i, 1);
        else list[i] = isObj(by) && by.id === undefined ? { ...by, id } : by;
        return true;
      }
      for (const v of Object.values(b)) if (Array.isArray(v) && walk(v)) return true;
    }
    return false;
  };
  return Object.values(views).some((v) => Array.isArray(v) && walk(v));
}

// ---------------------------------------------------------------------------------------------------------------
// Sending what changed
// ---------------------------------------------------------------------------------------------------------------

/**
 * The composed update (`TreeUpdate`) that turns one render into the next, for a renderer that applies Ouro's updates
 * (`applyTreeUpdate`) and runs no program itself: each node whose own props or children's ids changed is replaced, and
 * each top-level data key that changed is set, or deleted with null. A key whose new value is null, which an update can't
 * set apart from deleting it, or the empty key, whose pointer names the whole data model, sends the whole data model. Trees with different roots, or an id twice, have no
 * update by id: a problem says to send the next tree whole.
 */
export function updateBetween(prevTree: ComposedNode, prevData: Obj, nextTree: ComposedNode, nextData: Obj): { update: TreeUpdate } | { problems: FluidProblem[] } {
  const twice = (t: ComposedNode, at: string): FluidProblem[] => {
    const seen = new Set<string>();
    const found: FluidProblem[] = [];
    const walk = (n: ComposedNode) => {
      if (seen.has(n.id)) found.push({ path: at, message: `${JSON.stringify(n.id)} names more than one node, so no update can name it. Fix: send the tree whole.` });
      seen.add(n.id);
      n.children.forEach(walk);
    };
    walk(t);
    return found;
  };
  const problems = [...twice(prevTree, "/prevTree"), ...twice(nextTree, "/nextTree")];
  if (prevTree.id !== nextTree.id) problems.push({ path: "/nextTree/id", message: `The trees have different roots, ${JSON.stringify(prevTree.id)} and ${JSON.stringify(nextTree.id)}, so no update turns one into the other. Fix: send the next tree whole.` });
  if (problems.length) return { problems };
  const nodes: ComposedNode[] = [];
  const kids = (n: ComposedNode) => n.children.map((c) => [c.id, c.component] as Json);
  const visit = (a: ComposedNode, b: ComposedNode) => {
    if (a.component !== b.component || !sameJson(a.props, b.props) || !sameJson(kids(a), kids(b))) return void nodes.push(structuredClone(b));
    a.children.forEach((c, i) => visit(c, b.children[i]!));
  };
  visit(prevTree, nextTree);
  const keys = [...new Set([...Object.keys(prevData), ...Object.keys(nextData)])].filter((k) => !sameJson(prevData[k], nextData[k]));
  // An update writes null as deleting, and the pointer of an empty key, "/", as the whole data model: either sends it whole.
  const whole = keys.some((k) => k === "" || (Object.hasOwn(nextData, k) && nextData[k] === null));
  const data = whole ? [{ path: "/", value: structuredClone(nextData) as Json }] : keys.map((k) => ({ path: `/${ptrEscape(k)}`, value: Object.hasOwn(nextData, k) ? structuredClone(nextData[k]!) : null }));
  return { update: { ...(nodes.length ? { nodes } : {}), ...(data.length ? { data } : {}) } };
}
