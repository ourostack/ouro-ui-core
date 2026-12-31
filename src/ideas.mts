// "Got an idea?", the board every app can put in: how it reads the page of ideas its app gives it, and what it says.
//
// Pure functions from one page of ideas to the words and sections on the board. The drawing, the calls to the app's
// own service and the buttons are each kit's own. Web, Apple, Android and Windows port this and pass
// `ideas.cases.json`. It imports nothing, keeps nothing and sends nothing.

export {
  beforeSend,
  comeBack,
  IdeasRefusal,
  ideasWords,
  nameFor,
  newsFor,
  problemWords,
  readMine,
  readOther,
  readPage,
  sectionsFor,
  statusFor,
  wantedCount,
};
export type {
  IdeaDrawing,
  IdeaMine,
  IdeaMineInput,
  IdeaMineState,
  IdeaNew,
  IdeaOther,
  IdeaOtherInput,
  IdeaPlace,
  IdeasPage,
  IdeasPageInput,
  IdeasSections,
};

/** A drawing of an idea: the app's screen with it pencilled in, the pencil lines alone, and what a screen reader reads. */
interface IdeaDrawing {
  /** The app's screen with the idea pencilled on it. */
  screen: string;
  /** The pencil lines alone, on a clear background. */
  alone?: string | undefined;
  /** What the drawing shows, in words. */
  says: string;
}

/** Where one of the person's own ideas stands. */
type IdeaMineState = "sent" | "asked" | "yes" | "no" | "in";

/** Where somebody else's idea stands. */
type IdeaPlace = "idea" | "building" | "in" | "no";

/** One of the person's own ideas, as the board reads it. */
interface IdeaMine {
  id: string;
  words: string;
  state: IdeaMineState;
  /** The state as the store gave it, which `saw` hands back. */
  given: string;
  answer?: string | undefined;
  line?: string | undefined;
  drawing?: IdeaDrawing | undefined;
  spot?: string | undefined;
  unseen: boolean;
  update: boolean;
  canChange: boolean;
}

/**
 * Somebody else's idea, as the board reads it. It never says whose it is.
 */
interface IdeaOther {
  id: string;
  words?: string | undefined;
  place: IdeaPlace;
  answer?: string | undefined;
  line?: string | undefined;
  drawing?: IdeaDrawing | undefined;
  wanted: boolean;
  /** How many others want it: only for somebody who wants it too, and only when there's anyone. */
  count?: number | undefined;
  canReport: boolean;
  spot?: string | undefined;
  unseen: boolean;
  update: boolean;
}

/** A finished thing somebody else asked for, which this person hasn't met yet. */
interface IdeaNew {
  id: string;
  spot: string;
  name: string;
}

/** The board as one person sees it. */
interface IdeasPage {
  open: boolean;
  yours: readonly IdeaMine[];
  others: readonly IdeaOther[];
  new?: IdeaNew | undefined;
  readBy?: readonly string[] | undefined;
}

/** One of the person's own ideas, as a store gives it. */
interface IdeaMineInput {
  id: string;
  words: string;
  /** `sent`, `asked` ("Is this what you meant?"), `yes`, `no`, `kept` (off the board, and why) or `in`. */
  state: string;
  /** What came back, in the app's words. */
  answer?: string | null | undefined;
  /** What it would do, in one line. */
  line?: string | null | undefined;
  drawing?: IdeaDrawing | null | undefined;
  /** Where in the app it is, once it's in. */
  spot?: string | null | undefined;
  /** There's news on it that the person hasn't seen. */
  unseen?: boolean | undefined;
  /** It's in a newer version than the one that's open. */
  update?: boolean | undefined;
  /** Its words can still change. Left out: while it is `sent` or `asked`. */
  canChange?: boolean | undefined;
}

/** Somebody else's idea, as a store gives it. Leave out who sent it: the board never shows that. */
interface IdeaOtherInput {
  id: string;
  /** Left out once its sender took it back. */
  words?: string | null | undefined;
  /** `idea`, `building`, `in` or `no`. */
  place: string;
  answer?: string | null | undefined;
  line?: string | null | undefined;
  drawing?: IdeaDrawing | null | undefined;
  /** This person said they want it. */
  wanted?: boolean | undefined;
  /** How many others want it. The board shows it only to somebody who wants it too. */
  count?: number | null | undefined;
  /** False for an idea of the app's own. */
  canReport?: boolean | undefined;
  spot?: string | null | undefined;
  unseen?: boolean | undefined;
  update?: boolean | undefined;
}

/** The page a store's `load` gives. */
interface IdeasPageInput {
  /** False while sending is shut. */
  open?: boolean | undefined;
  yours?: readonly IdeaMineInput[] | undefined;
  others?: readonly IdeaOtherInput[] | undefined;
  new?: IdeaNew | null | undefined;
  /** The companies whose AI reads an idea first, when it differs from what the app said. */
  readBy?: readonly string[] | null | undefined;
}

/**
 * What a store throws to refuse with a reason to show. Any other error means the service may not
 * have been reached, so the person is asked to try again.
 *
 * @example
 * throw new IdeasRefusal("That idea isn't here any more.");
 */
class IdeasRefusal extends Error {
  readonly says: string;
  constructor(says: string) {
    super(says);
    this.name = "IdeasRefusal";
    this.says = says;
  }
}

/** The board's words, which Ouro UI's kits share. */
const ideasWords = {
  title: "Got an idea?",
  yourIdea: "Your idea",
  yours: "Yours",
  building: "Being built",
  ideas: "Ideas",
  findRest: "Start writing to find the rest.",
  addPicture: "Add a picture",
  removePicture: "Take the picture off",
  pictureAdded: "Added. Only we see it.",
  pictureFailed: "That picture didn't open. Try another.",
  send: "Send",
  sending: "Sending",
  sent: "Sent. You'll usually get an answer in a few minutes.",
  replaces: "This replaces what you sent.",
  leaveIt: "Leave it as it was",
  shut: "We're behind, so this is shut for now.",
  meant: "Is this what you meant?",
  question: "We like it! Is this what you meant?",
  yes: "Yes, that!",
  changeWords: "Change my words",
  seeOthers: "See the other ideas",
  notNow: "Not now",
  showMe: "Show me",
  takeDown: "Take it down",
  tellMe: "Tell me on this device",
  want: "I want this",
  wantBuilding: "Tell me when it's in",
  wantedIn: "You wanted this too",
  willTell: "We'll tell you when it's in the app.",
  report: "Report this",
  takeBack: "Take back my ideas",
  takeBackSays: "This takes down everything you've sent, and everything you said you want.",
  takeBackYes: "Take them back",
  takeBackNo: "Keep them",
  newer: "It's in the newest version. Update the app to get it.",
  isNew: "New",
  anIdea: "An idea",
  tryAgain: "Try again",
  didNotLoad: "This didn't load. Check your connection.",
  didNotSend: "That didn't send. Check your connection and send it again.",
  didNotGoThrough: "That didn't go through. Check your connection and try again.",
} as const;

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);

/** A field as it was given: undefined when it's left out or null. It throws when it holds another kind of thing. */
function given(fields: Fields, key: string, kind: "string"): string | undefined;
function given(fields: Fields, key: string, kind: "boolean"): boolean | undefined;
function given(fields: Fields, key: string, kind: "string" | "boolean"): unknown {
  const value = fields[key] ?? undefined;
  if (value !== undefined && typeof value !== kind) throw new TypeError(`The store gave "${key}" as something other than a ${kind}.`);
  return value;
}

function needed(fields: Fields, key: string): string {
  const value = given(fields, key, "string");
  if (value === undefined) throw new TypeError(`The store left out "${key}".`);
  return value;
}

function listOf(fields: Fields, key: string): readonly unknown[] {
  const value = fields[key] ?? [];
  if (!Array.isArray(value)) throw new TypeError(`The store gave "${key}" as something other than a list.`);
  return value;
}

/** What `read` makes of some fields, or undefined when they can't be read: that part is left out, and the rest stays. */
function readable<T>(value: unknown, read: (fields: Fields) => T): T | undefined {
  if (!isFields(value)) return undefined;
  try {
    return read(value);
  } catch {
    return undefined;
  }
}

const readDrawing = (value: unknown): IdeaDrawing | undefined =>
  readable(value, (fields) => ({ screen: needed(fields, "screen"), alone: given(fields, "alone", "string"), says: needed(fields, "says") }));

// A state newer than this file has no words here, so its idea is left out rather than shown wrong.
const mineStates = new Map<string, IdeaMineState>([["sent", "sent"], ["deciding", "sent"], ["asked", "asked"], ["yes", "yes"], ["no", "no"], ["kept", "no"], ["in", "in"]]);
const places: readonly string[] = ["idea", "building", "in", "no"] satisfies IdeaPlace[];

/** One of the person's own ideas as a store gave it, or undefined when this version can't read it. */
function readMine(value: unknown): IdeaMine | undefined {
  return readable(value, (fields) => {
    const from = needed(fields, "state");
    const state = mineStates.get(from);
    if (!state) throw new TypeError(`"${from}" is not a state this version knows.`);
    return {
      id: needed(fields, "id"),
      words: needed(fields, "words"),
      state,
      given: from,
      answer: given(fields, "answer", "string"),
      line: given(fields, "line", "string"),
      drawing: readDrawing(fields.drawing),
      spot: given(fields, "spot", "string"),
      unseen: given(fields, "unseen", "boolean") ?? false,
      update: given(fields, "update", "boolean") ?? false,
      canChange: given(fields, "canChange", "boolean") ?? (state === "sent" || state === "asked"),
    };
  });
}

/** Somebody else's idea as a store gave it, or undefined when this version can't read it. */
function readOther(value: unknown): IdeaOther | undefined {
  return readable(value, (fields) => {
    const place = needed(fields, "place");
    if (!places.includes(place)) throw new TypeError(`"${place}" is not a place this version knows.`);
    const count = fields.count ?? 0;
    if (!Number.isInteger(count)) throw new TypeError('The store gave "count" as something other than a whole number.');
    const wanted = given(fields, "wanted", "boolean") ?? false;
    return {
      id: needed(fields, "id"),
      words: given(fields, "words", "string"),
      place: place as IdeaPlace,
      answer: given(fields, "answer", "string"),
      line: given(fields, "line", "string"),
      drawing: readDrawing(fields.drawing),
      wanted,
      count: wanted && (count as number) > 0 ? (count as number) : undefined,
      canReport: given(fields, "canReport", "boolean") ?? true,
      spot: given(fields, "spot", "string"),
      unseen: given(fields, "unseen", "boolean") ?? false,
      update: given(fields, "update", "boolean") ?? false,
    };
  });
}

/**
 * The page a store gave, with what this version can't read left out, so a newer service never empties the board.
 * It throws when the reply is no page at all.
 */
function readPage(value: unknown): IdeasPage {
  if (!isFields(value)) throw new TypeError("The store's load() gave no page.");
  const { readBy } = value;
  return {
    open: given(value, "open", "boolean") ?? true,
    yours: listOf(value, "yours").flatMap((idea) => readMine(idea) ?? []),
    others: listOf(value, "others").flatMap((idea) => readOther(idea) ?? []),
    new: readable(value.new, (made) => ({ id: needed(made, "id"), spot: needed(made, "spot"), name: needed(made, "name") })),
    readBy: Array.isArray(readBy) && readBy.every((name) => typeof name === "string") ? readBy : undefined,
  };
}

/** The words to show for a failure: the service's own after a refusal, or `otherwise`. */
function problemWords(error: unknown, otherwise: string): string {
  return error instanceof IdeasRefusal ? error.says : otherwise;
}

function listed(names: readonly string[]): string {
  const owned = names.map((name) => `${name}'s`);
  if (owned.length < 3) return owned.join(" and ");
  return `${owned.slice(0, -1).join(", ")}, and ${owned[owned.length - 1]}`;
}

/** What the writer says before Send: who can see the idea, and whose AI reads it first. */
function beforeSend({ whoSees, board, readBy }: { whoSees?: string | undefined; board: boolean; readBy: readonly string[] }): string {
  const who = whoSees ?? (board ? "Everyone can see your idea, without your name." : "Only we see your idea.");
  return readBy.length === 0 ? who : `${who} ${listed(readBy)} AI ${readBy.length === 1 ? "reads" : "read"} it first.`;
}

/** What came back on one of the person's own ideas. `sent` is what to say right after they sent it here. */
function comeBack(idea: IdeaMine, sent?: string): string | undefined {
  switch (idea.state) {
    case "sent":
      return idea.answer ?? sent ?? "No answer yet.";
    case "yes":
      return idea.answer ?? "Yes! We'll tell you when it's in the app.";
    case "no":
      return idea.answer ?? "We're not doing this one.";
    case "in":
      return idea.update ? ideasWords.newer : idea.answer;
    case "asked":
      return idea.answer;
  }
}

const canWant = (idea: IdeaOther) => idea.place === "idea" || idea.place === "building";

/**
 * How many want it with this person, and that they'll hear. Undefined until they want it: a count is never a reason to.
 */
function wantedCount(idea: IdeaOther): string | undefined {
  if (!idea.wanted || !canWant(idea)) return undefined;
  if (idea.count === undefined) return ideasWords.willTell;
  return `You and ${idea.count.toLocaleString("en-US")} other${idea.count === 1 ? "" : "s"} want this. ${ideasWords.willTell}`;
}

/** The line under somebody else's idea. */
function statusFor(idea: IdeaOther): string | undefined {
  if (idea.place === "no") return idea.answer;
  if (idea.place !== "in") return wantedCount(idea);
  if (idea.update) return ideasWords.newer;
  return idea.wanted ? ideasWords.wantedIn : undefined;
}

const oneLine = (words: string) => words.replace(/[\s\u0085]+/g, " ").trim();

// ---- Ouro HX's accessible-name rule (standard/hx/accessible-names.md). src/accessible-name.mts is its source, and
// ---- pnpm hx:names copies it into src/actions.mts, src/composed.mts, src/chat-choice.mts and src/ideas.mts byte for byte. Begin.

/** What can be wrong with an accessible name, in the order the rule checks it. */
export type NameProblem = "empty" | "not-one-line" | "no-letter-or-number" | "machine-id" | "visible-words-missing";

/** A machine id found in text: its kind, as Ouro check's `machine-id` rule names it, and the id. */
export interface MachineId {
  kind: "a GUID" | "a hex id" | "a token";
  id: string;
}

// A line break, a tab or another control character: a name is read as one line.
const NAME_BREAK = /[\p{Cc}\p{Zl}\p{Zp}]/u;
// A letter or a number, in any script: something a screen reader reads as a word and a person can say.
const NAME_SAYABLE = /[\p{L}\p{N}]/u;
// Web's machine-id detectors (Ouro check's `machine-id` rule), with \w written out so every kit's regex engine reads them alike.
const NAME_GUID = /(?<![A-Za-z0-9_-])[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![A-Za-z0-9_-])/i;
const NAME_HEX = /(?<![A-Za-z0-9_#])(?=[0-9a-f]*[0-9])(?=[0-9a-f]*[a-f])[0-9a-f]{7,}(?![A-Za-z0-9_])/i;
const NAME_TOKEN = /(?<![A-Za-z0-9_+/=-])[A-Za-z0-9+/_-]{20,}={0,2}(?![A-Za-z0-9_+/=-])/g;

/**
 * The first machine id in some text, or null (standard/hx/machine-ids.md): a GUID; a hex run of 7 or more characters
 * with a letter and a digit, such as a commit hash; or a token of 20 or more letters and digits that switches between
 * lowercase, uppercase and digits as a random string does. A colour (`#3b82f6`), a version, a path and a slug with a
 * word in it pass.
 */
export function machineIdIn(text: string): MachineId | null {
  const guid = NAME_GUID.exec(text);
  if (guid) return { kind: "a GUID", id: guid[0] };
  const hex = NAME_HEX.exec(text);
  if (hex) return { kind: "a hex id", id: hex[0] };
  for (const [t] of text.matchAll(NAME_TOKEN)) {
    if (!/[0-9]/.test(t) || !/[a-z]/.test(t) || !/[A-Z]/.test(t)) continue;
    if (t.includes("/") && !/[+=]/.test(t)) continue;
    if (/[-_]/.test(t) && t.split(/[-_]/).some((part) => /^[A-Za-z]{4,}$/.test(part))) continue;
    const kind = (c: string) => (/[0-9]/.test(c) ? 0 : /[a-z]/.test(c) ? 1 : /[A-Z]/.test(c) ? 2 : 3);
    let switches = 0;
    for (let i = 1; i < t.length; i++) if (kind(t.charAt(i)) !== kind(t.charAt(i - 1))) switches++;
    if (switches >= 6 && switches / t.length >= 0.3) return { kind: "a token", id: t };
  }
  return null;
}

/**
 * The words voice control listens for in some text, in order: W3C's label-in-name algorithm (ACT rule 2ee8b8), in the
 * order axe-core runs it, made to give the same words on every kit. A symbol (™, ©, an emoji) becomes a space first, so
 * it never turns into letters. Then the text is put in Unicode's NFKD form and lowercased, with ß read as ss, final ς
 * as σ and dotless ı as i, as axe-core's case folding reads them; words in round brackets are left out, as people don't
 * usually say them; and combining marks are dropped, so an accent, a point or a vowel sign doesn't change a word. A run
 * of letters that have case, and digits, is a word. A letter of a script without case (Chinese, Japanese, Thai, Hebrew,
 * Arabic) is a word by itself, since such a script may not put spaces between words, and anything else (a space, a
 * hyphen, an apostrophe) ends a word.
 */
export function nameWords(text: string): string[] {
  let folded = text.replace(/\p{S}/gu, " ").normalize("NFKD").toLowerCase();
  folded = folded.replace(/\u00df/g, "ss").replace(/\u03c2/g, "\u03c3").replace(/\u0131/g, "i");
  for (let before = ""; before !== folded; ) [before, folded] = [folded, folded.replace(/\([^()]*\)/g, " ")];
  const words: string[] = [];
  let word = "";
  for (const c of folded.replace(/\p{M}/gu, "")) {
    if (/[\p{Lu}\p{Ll}\p{Lt}\p{N}]/u.test(c)) word += c;
    else {
      if (word) words.push(word);
      word = "";
      if (/[\p{Lm}\p{Lo}]/u.test(c)) words.push(c);
    }
  }
  if (word) words.push(word);
  return words;
}

/** Whether `want` appears in `have` as a run of whole words, in its order; nothing to want is always there. */
function nameIncludes(have: readonly string[], want: readonly string[]): boolean {
  for (let i = 0; i + want.length <= have.length; i++) if (want.every((w, j) => have[i + j] === w)) return true;
  return false;
}

/**
 * Every way a name breaks the rule, in order; empty when it is well formed. `visible` is the words the control shows,
 * when it shows any: the name includes them, in their order, so a person using voice control can say what they see.
 * An empty name has only that problem.
 */
export function nameProblems(name: unknown, visible?: string): NameProblem[] {
  if (typeof name !== "string" || name.trim() === "") return ["empty"];
  const problems: NameProblem[] = [];
  if (NAME_BREAK.test(name)) problems.push("not-one-line");
  if (!NAME_SAYABLE.test(name)) problems.push("no-letter-or-number");
  if (machineIdIn(name)) problems.push("machine-id");
  if (visible !== undefined && !nameIncludes(nameWords(name), nameWords(visible))) problems.push("visible-words-missing");
  return problems;
}

/**
 * What is wrong with a name, as sentences a developer reads, each with its fix; undefined when it is well formed. It
 * reads after the name's own field: `label is empty, so a screen reader says only what kind of thing it is. Fix: …`.
 */
export function nameFault(name: unknown, visible?: string): string | undefined {
  const said = nameProblems(name, visible).map((p) => {
    if (p === "empty") return "is empty, so a screen reader says only what kind of thing it is. Fix: the words a person sees on it, or a few words saying what it does.";
    if (p === "not-one-line") return "breaks the line or holds a tab or another control character. Fix: one line of plain words.";
    if (p === "no-letter-or-number") return "holds no letter or number, so a screen reader reads out symbols and a person using voice control has nothing to say. Fix: words, such as \"Close\" for ×.";
    if (p === "machine-id") {
      const found = machineIdIn(String(name));
      return `holds ${found?.kind ?? "a machine id"}, ${JSON.stringify(found?.id ?? "")}, which no person can read or say (standard/hx/machine-ids.md). Fix: the thing's name, a title or plain words; keep the id in code.`;
    }
    return `leaves out ${JSON.stringify(visible)}, the words it shows, so voice control can't find it by what a person sees. Fix: include those words in their order, best at the start.`;
  });
  return said.length ? said.map((s, i) => (i ? `It also ${s}` : s)).join(" ") : undefined;
}

// ---- End of Ouro HX's accessible-name rule.

/**
 * A button's name when several on the page share its title: "I want this: a shopping list". It is the title alone when
 * the idea has nothing that can be read aloud in one line.
 */
function nameFor(title: string, idea: { words?: string | undefined; line?: string | undefined; drawing?: IdeaDrawing | undefined }): string {
  const about = oneLine(idea.words ?? idea.line ?? idea.drawing?.says ?? "");
  return about === "" || NAME_BREAK.test(about) || machineIdIn(about) ? title : `${title}: ${about}`;
}

/**
 * The first of the person's own ideas that asks them something. One they have read and left gives way to news they
 * haven't seen, or leaving it would hide every later answer.
 */
const askedIn = (page: IdeasPage) =>
  page.yours.find((idea) => idea.state === "asked" && idea.unseen) ??
  (page.yours.some((idea) => idea.unseen) || page.others.some((idea) => idea.wanted && idea.unseen) ? undefined : page.yours.find((idea) => idea.state === "asked"));

/** The first finished idea they sent or wanted and haven't seen. */
const arrivedIn = (page: IdeasPage) =>
  page.yours.find((idea) => idea.state === "in" && idea.unseen) ?? page.others.find((idea) => idea.place === "in" && idea.wanted && idea.unseen);

/** The news the row says under "Got an idea?", with what it's about; undefined without news. */
function newsFor(page: IdeasPage | undefined, drawings: boolean): { says: string; asked?: IdeaMine; arrived?: IdeaMine | IdeaOther } | undefined {
  if (!page) return undefined;
  const asked = askedIn(page);
  if (asked) return { says: drawings && asked.drawing ? "There's a drawing of your idea" : "There's an answer", asked };
  const arrived = arrivedIn(page);
  if (arrived) return { says: arrived.words === undefined ? "Something you wanted is in" : `It's in: ${oneLine(arrived.words)}`, arrived };
  if (page.yours.some((idea) => idea.unseen)) return { says: "There's an answer" };
  if (page.others.some((idea) => idea.wanted && idea.unseen)) return { says: "There's news on one you wanted" };
  return undefined;
}

// Words too common to find an idea by.
const common = new Set(
  "the and for you your can could would should that this with have want wish when what from like more make add get let its but not are was were one some there they them then than app please into just also how who why all".split(" "),
);

function keys(words: string): string[] {
  // Capitals first, because ß becomes SS only that way.
  const folded = words.normalize("NFKD").replace(/\p{M}/gu, "").toUpperCase().toLowerCase();
  return folded.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2 && !common.has(word));
}

/** The board's sections, in order. */
interface IdeasSections {
  /** The person's own ideas that aren't in yet. */
  waiting: readonly IdeaMine[];
  /** The person's own ideas that are in. */
  arrived: readonly IdeaMine[];
  /** Everybody else's that are in. */
  isNew: readonly IdeaOther[];
  building: readonly IdeaOther[];
  ideas: readonly IdeaOther[];
  /** Some aren't shown until the person writes. */
  isCut: boolean;
}

const shownAtOnce = 12;

/**
 * The board's sections for what the person is writing. A board of more than twelve is cut to its first twelve, plus
 * any they want or have news on, until their words find the rest.
 */
function sectionsFor(page: IdeasPage, others: readonly IdeaOther[], draft: string): IdeasSections {
  const all = {
    isNew: others.filter((idea) => idea.place === "in"),
    building: others.filter((idea) => idea.place === "building"),
    ideas: [...others.filter((idea) => idea.place === "no" && idea.wanted), ...others.filter((idea) => idea.place === "idea")],
  };
  const own = { waiting: page.yours.filter((idea) => idea.state !== "in"), arrived: page.yours.filter((idea) => idea.state === "in") };
  if (Object.values(all).every((ideas) => ideas.length <= shownAtOnce)) return { ...own, ...all, isCut: false };
  const wanted = keys(draft);
  const matches = (idea: IdeaOther) =>
    keys(`${idea.words ?? ""} ${idea.line ?? ""}`).some((has) => wanted.some((want) => has.startsWith(want) || want.startsWith(has)));
  const found = new Set(Object.values(all).flat().filter(matches));
  let plain = 0;
  const keep = (idea: IdeaOther) => (found.size > 0 ? found.has(idea) : idea.wanted || idea.unseen || plain++ < shownAtOnce);
  const cut = (ideas: readonly IdeaOther[]) => {
    plain = 0;
    return ideas.filter(keep);
  };
  return { ...own, isNew: cut(all.isNew), building: cut(all.building), ideas: cut(all.ideas), isCut: found.size === 0 };
}

/** What a kit's own copy of the rule gives, by the name each case uses. */
export interface IdeasRule {
  readMine: typeof readMine;
  readOther: typeof readOther;
  readPage: typeof readPage;
  beforeSend: typeof beforeSend;
  comeBack: typeof comeBack;
  statusFor: typeof statusFor;
  nameFor: typeof nameFor;
  newsFor: typeof newsFor;
  sectionsFor: typeof sectionsFor;
}

/** One case in standard/hx/ideas.cases.json: what is worked out, from what, and what must come of it. */
export interface IdeasCase {
  why: string;
  do: "read" | "before-send" | "came-back" | "status" | "name" | "news" | "sections";
  with: Record<string, unknown>;
  expect: Record<string, unknown>;
}
export interface IdeasCases {
  version: string;
  /** Every fixed sentence on the board. A name in braces is filled in. */
  words: Record<string, string>;
  cases: IdeasCase[];
}

const ids = (ideas: readonly { id: string }[]) => ideas.map((idea) => idea.id);
const drawn = (drawing: IdeaDrawing | undefined) => {
  if (!drawing) return null;
  const { screen, alone, says, ...extra } = drawing;
  return { screen, alone: alone ?? null, says, ...extra };
};

/** What a rule gives for a case. Null means the board says nothing there, and `refused` that the page is no page. */
export function runIdeasCase({ do: what, with: given }: Pick<IdeasCase, "do" | "with">, rule: IdeasRule = ideasRule): Record<string, unknown> {
  switch (what) {
    case "read": {
      let page: IdeasPage;
      try {
        page = rule.readPage(given["page"]);
      } catch {
        return { refused: true };
      }
      return {
        open: page.open,
        yours: page.yours.map(({ id, words, state, given, answer, line, drawing, spot, unseen, update, canChange, ...extra }) => ({
          id, words, state, given, answer: answer ?? null, line: line ?? null, drawing: drawn(drawing), spot: spot ?? null, unseen, update, canChange, ...extra,
        })),
        others: page.others.map(({ id, words, place, answer, line, drawing, wanted, count, canReport, spot, unseen, update, ...extra }) => ({
          id, words: words ?? null, place, answer: answer ?? null, line: line ?? null, drawing: drawn(drawing), wanted, count: count ?? null, canReport, spot: spot ?? null, unseen, update, ...extra,
        })),
        new: page.new ?? null,
        readBy: page.readBy ?? null,
      };
    }
    case "before-send":
      return { says: rule.beforeSend(given as unknown as Parameters<typeof beforeSend>[0]) };
    case "came-back":
      return { says: rule.comeBack(rule.readMine(given["idea"])!, given["sent"] as string | undefined) ?? null };
    case "status":
      return { says: rule.statusFor(rule.readOther(given["idea"])!) ?? null };
    case "name":
      return { says: rule.nameFor(given["title"] as string, given["idea"] as Parameters<typeof nameFor>[1]) };
    case "news": {
      const news = rule.newsFor(rule.readPage(given["page"]), given["drawings"] !== false);
      return { says: news?.says ?? null, asked: news?.asked?.id ?? null, arrived: news?.arrived?.id ?? null };
    }
    case "sections": {
      const page = rule.readPage(given["page"]);
      const { waiting, arrived, isNew, building, ideas, isCut } = rule.sectionsFor(page, page.others, (given["draft"] as string | undefined) ?? "");
      return { waiting: ids(waiting), arrived: ids(arrived), new: ids(isNew), building: ids(building), ideas: ids(ideas), cut: isCut };
    }
  }
}

const ideasRule: IdeasRule = { readMine, readOther, readPage, beforeSend, comeBack, statusFor, nameFor, newsFor, sectionsFor };

/** Each field where a rule differs from a case, or nothing. A kit passes its own functions. */
export function ideasCaseDifferences(ideasCase: IdeasCase, rule: IdeasRule = ideasRule): string[] {
  const got = runIdeasCase(ideasCase, rule);
  return [...new Set([...Object.keys(ideasCase.expect), ...Object.keys(got)])]
    .filter((name) => JSON.stringify(got[name]) !== JSON.stringify(ideasCase.expect[name]))
    .map((name) => `${name}: ${JSON.stringify(got[name])} where the case says ${JSON.stringify(ideasCase.expect[name])}`);
}
