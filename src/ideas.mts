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

/** Somebody else's idea, as the board reads it. It never says whose it is. */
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

/** The newest finished thing somebody else asked for, which this person hasn't met yet. */
interface IdeaNew {
  id: string;
  spot: string;
  name: string;
}

/** Everything on the board for one person. */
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
  /** False while the app takes no new ideas. */
  open?: boolean | undefined;
  yours?: readonly IdeaMineInput[] | undefined;
  others?: readonly IdeaOtherInput[] | undefined;
  new?: IdeaNew | null | undefined;
  /** The companies whose AI reads an idea first, when it differs from what the app said. */
  readBy?: readonly string[] | null | undefined;
}

/**
 * What a store throws when its service said no and gave a reason to show. Any other error means the service may not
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

/** The words every Ouro UI kit's board uses. */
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
  tryAgain: "Try again",
  didNotLoad: "This didn't load. Check your connection.",
  didNotSend: "That didn't send. Check your connection and send it again.",
  didNotGoThrough: "That didn't go through. Check your connection and try again.",
} as const;

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string | undefined => (typeof value === "string" && value.trim() !== "" ? value : undefined);
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

function readDrawing(value: unknown): IdeaDrawing | undefined {
  if (!isFields(value)) return undefined;
  const screen = text(value.screen);
  const says = text(value.says);
  return screen && says ? { screen, alone: text(value.alone), says } : undefined;
}

// A state newer than this file has no words here, so its idea is left out rather than shown wrong.
const mineStates: Readonly<Record<string, IdeaMineState>> = { sent: "sent", deciding: "sent", asked: "asked", yes: "yes", no: "no", kept: "no", in: "in" };
const places: readonly string[] = ["idea", "building", "in", "no"] satisfies IdeaPlace[];

/** One of the person's own ideas as a store gave it, or undefined when this version can't read it. */
function readMine(value: unknown): IdeaMine | undefined {
  if (!isFields(value)) return undefined;
  const id = text(value.id);
  const given = text(value.state);
  const state = given !== undefined && Object.hasOwn(mineStates, given) ? mineStates[given] : undefined;
  if (!id || !given || !state || typeof value.words !== "string") return undefined;
  return {
    id,
    words: value.words,
    state,
    given,
    answer: text(value.answer),
    line: text(value.line),
    drawing: readDrawing(value.drawing),
    spot: text(value.spot),
    unseen: value.unseen === true,
    update: value.update === true,
    canChange: typeof value.canChange === "boolean" ? value.canChange : state === "sent" || state === "asked",
  };
}

/** Somebody else's idea as a store gave it, or undefined when this version can't read it. */
function readOther(value: unknown): IdeaOther | undefined {
  if (!isFields(value)) return undefined;
  const id = text(value.id);
  const place = text(value.place);
  if (!id || !place || !places.includes(place)) return undefined;
  const wanted = value.wanted === true;
  const other: IdeaOther = {
    id,
    words: text(value.words),
    place: place as IdeaPlace,
    answer: text(value.answer),
    line: text(value.line),
    drawing: readDrawing(value.drawing),
    wanted,
    count: wanted && typeof value.count === "number" && value.count > 0 ? value.count : undefined,
    canReport: value.canReport !== false,
    spot: text(value.spot),
    unseen: value.unseen === true,
    update: value.update === true,
  };
  // Once its sender took it back, what's left is its line or its drawing. With neither there is nothing to show.
  return other.words || other.line || other.drawing ? other : undefined;
}

/**
 * The page a store gave, with what this version can't read left out, so a newer service never empties the board.
 * It throws when the reply is no page at all.
 */
function readPage(value: unknown): IdeasPage {
  if (!isFields(value)) throw new TypeError("The store's load() gave no page.");
  const made = isFields(value.new) ? { id: text(value.new.id), spot: text(value.new.spot), name: text(value.new.name) } : undefined;
  const readBy = Array.isArray(value.readBy) && value.readBy.every((name) => text(name) !== undefined) ? (value.readBy as string[]) : undefined;
  return {
    open: value.open !== false,
    yours: list(value.yours).flatMap((idea) => readMine(idea) ?? []),
    others: list(value.others).flatMap((idea) => readOther(idea) ?? []),
    new: made?.id && made.spot && made.name ? { id: made.id, spot: made.spot, name: made.name } : undefined,
    readBy,
  };
}

/** The words to show for a failure: the service's own when it said no, or `otherwise`. */
function problemWords(error: unknown, otherwise: string): string {
  return error instanceof IdeasRefusal ? error.says : otherwise;
}

function listed(names: readonly string[]): string {
  const owned = names.map((name) => `${name}'s`);
  return owned.length < 2 ? owned.join("") : `${owned.slice(0, -1).join(", ")} and ${owned[owned.length - 1]}`;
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

/** How many want it with this person, and that they'll hear. Undefined until they want it: a count is never a reason to. */
function wantedCount(idea: IdeaOther): string | undefined {
  if (!idea.wanted || !canWant(idea)) return undefined;
  if (idea.count === undefined) return ideasWords.willTell;
  return `You and ${idea.count} other${idea.count === 1 ? "" : "s"} want this. ${ideasWords.willTell}`;
}

/** The line under somebody else's idea. */
function statusFor(idea: IdeaOther): string | undefined {
  if (idea.place === "no") return idea.answer;
  if (idea.place !== "in") return wantedCount(idea);
  if (idea.update) return ideasWords.newer;
  return idea.wanted ? ideasWords.wantedIn : undefined;
}

const oneLine = (words: string) => words.replace(/[\s\p{Cc}]+/gu, " ").trim();

/** A button's name when several on the page share its title: "I want this: a shopping list for two". */
function nameFor(title: string, idea: { words?: string | undefined; line?: string | undefined; drawing?: IdeaDrawing | undefined }): string {
  const about = oneLine(idea.words ?? idea.line ?? idea.drawing?.says ?? "");
  return /[\p{L}\p{N}]/u.test(about) ? `${title}: ${about}` : title;
}

/** The first of the person's own ideas that asks them something. */
const askedIn = (page: IdeasPage) => page.yours.find((idea) => idea.state === "asked");

/** The first finished idea they sent or wanted and haven't seen. */
const arrivedIn = (page: IdeasPage) =>
  page.yours.find((idea) => idea.state === "in" && idea.unseen) ?? page.others.find((idea) => idea.place === "in" && idea.wanted && idea.unseen);

/** The news the row says under "Got an idea?", with what it's about; undefined when there's none. */
function newsFor(page: IdeasPage | undefined, drawings: boolean): { says: string; asked?: IdeaMine; arrived?: IdeaMine | IdeaOther } | undefined {
  if (!page) return undefined;
  const asked = askedIn(page);
  if (asked) return { says: drawings && asked.drawing ? "There's a drawing of your idea" : "There's an answer", asked };
  const arrived = arrivedIn(page);
  if (arrived) return { says: "state" in arrived ? `It's in: ${oneLine(arrived.words)}` : "Something you wanted is in", arrived };
  if (page.yours.some((idea) => idea.unseen)) return { says: "There's an answer" };
  if (page.others.some((idea) => idea.wanted && idea.unseen)) return { says: "There's news on one you wanted" };
  return undefined;
}

// Words too common to find an idea by.
const common = new Set(
  "the and for you your can could would should that this with have want wish when what from like more make add get let its but not are was were one some there they them then than app please into just also how who why all".split(" "),
);

function keys(words: string): string[] {
  const folded = words.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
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

/** What a rule gives for a case. Null means the board says nothing there. */
export function runIdeasCase({ do: what, with: given }: Pick<IdeasCase, "do" | "with">, rule: IdeasRule = ideasRule): Record<string, unknown> {
  switch (what) {
    case "read": {
      const page = rule.readPage(given["page"]);
      return {
        open: page.open,
        yours: page.yours.map(({ id, state, unseen, canChange }) => ({ id, state, unseen, canChange })),
        others: page.others.map(({ id, place, wanted, canReport }) => ({ id, place, wanted, canReport })),
        new: page.new?.name ?? null,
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
    case "news":
      return { says: rule.newsFor(rule.readPage(given["page"]), given["drawings"] !== false)?.says ?? null };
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
