// The chat adapter for a choice: a card that asks a person to pick one of 1 to 5 options, drawn for Telegram, Microsoft
// Teams and any chat that carries only text, and the reader that turns the person's answer back into the option they
// picked. Decision: docs/decisions/2026-12-13-chat-choice-cards.md.
//
// A harness builds the card from fields it has already checked, such as a letter it filed: an id a person can type
// (`L7`), a title, an optional line of context, and each option's label and one-line effect. An agent never writes a
// card or answers one. Every field stays on one line and none can pass for the card's own option block, so the text
// form reads as the card and nothing else.
//
// A reader issues each card to one person, and takes back only that person's answer to a card it issued, once, before
// the card expires. Each issue gets its own key, which the card's buttons carry and a person never sees, so a stale
// button, another person's press or a forged one answers nothing.
//
// It imports nothing. Apps vendor it from a release as `ouro-chat-choice.mts`.

/** An option's number: its place on the card, which an answer carries. */
export type ChoiceOptionId = 1 | 2 | 3 | 4 | 5;

/** One option, as a person reads it. */
export interface ChoiceOption {
  readonly id: ChoiceOptionId;
  /** Short, since its button says it. */
  readonly label: string;
  /** What picking it does, in one line. */
  readonly effect: string;
}

/** A choice, as a person reads it in any chat. */
export interface ChoiceCard {
  /** The card's stable id, which a person types to answer in text: a capital letter, then capitals or digits, such as `L7`. */
  readonly id: string;
  readonly title: string;
  /** One line of context under the title, when there is one. */
  readonly context?: string;
  /** 1 to 5 options, numbered in order. */
  readonly options: readonly ChoiceOption[];
}

/** What a card is built from: a harness's checked fields, or a card. An option's id, when given, is its place on the card. */
export interface ChoiceCardInput {
  readonly id: string;
  readonly title: string;
  readonly context?: string;
  readonly options: readonly { readonly label: string; readonly effect: string; readonly id?: number | string }[];
}

/** The longest each field may be, in characters, and the most options a card holds. */
export const CHOICE_LIMITS = Object.freeze({ id: 12, title: 200, context: 200, label: 40, effect: 160, options: 5 });

/** The line above the text form's option block, which only the card writes. */
export const OPTIONS_LINE = "Options (from Ouro):";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

const deepFreeze = <T,>(v: T): T => {
  if (typeof v === "object" && v !== null) {
    for (const x of Object.values(v)) deepFreeze(x);
    Object.freeze(v);
  }
  return v;
};

const ID = /^[A-Z][A-Z0-9]*$/;
// A run Ouro HX's machine-ids rule (standard/hx/machine-ids.md) reads as a hex id when it holds a letter and a digit.
const HEX_RUN = /[0-9A-F]{7,}/g;
// A line break, a control character or a direction override would show the person something other than what was checked.
const NOT_ONE_LINE = /[\p{Cc}\p{Zl}\p{Zp}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/u;
const DIRECTION = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;
const HEADER = /options\s*\(\s*from\s+ouro\s*\)\s*:/iu;
const WORD = /^[\p{L}\p{N}]$/u;
const CARD_FIELDS = new Set(["id", "title", "context", "options"]);
const OPTION_FIELDS = new Set(["id", "label", "effect"]);

/** A field a person reads, trimmed: there, on one line, within its limit, and never the option block's own line. */
function line(card: string, name: string, value: unknown, limit: number, fix: string): string {
  if (value === undefined || (typeof value === "string" && value.trim() === "")) throw new Error(`choice card ${card}: ${name} is missing. Fix: ${fix}`);
  if (typeof value !== "string") throw new Error(`choice card ${card}: ${name} is not text. Fix: ${fix}`);
  const text = value.trim();
  if (NOT_ONE_LINE.test(text)) throw new Error(`choice card ${card}: ${name} breaks the line or holds a control or direction character, which would show the person something other than what was checked. Fix: one line of plain text.`);
  const length = [...text].length;
  if (length > limit) throw new Error(`choice card ${card}: ${name} is ${length} characters, over ${limit}. Fix: shorten it.`);
  if (HEADER.test(text.normalize("NFKC"))) throw new Error(`choice card ${card}: ${name} holds "${OPTIONS_LINE}", which only the card writes. Fix: say it another way.`);
  return text;
}

/** Whether a label has a dash other than a hyphen inside a word ("Re-run"): any other reads as the dash before an effect. */
function strayDash(label: string): boolean {
  const chars = [...label];
  return chars.some((c, i) => /[\p{Pd}\u2212]/u.test(c) && !((c === "-" || c === "\u2010") && WORD.test(chars[i - 1] ?? "") && WORD.test(chars[i + 1] ?? "")));
}

/**
 * The card for a choice, from fields the harness checked. Options are numbered by their place. Throws, with the fix, for
 * an id a person couldn't type or that reads as a machine id, a field that is missing, too long or more than one line,
 * a line of context that starts like an option, a label with a dash or only digits, two options with one label, fewer
 * than 1 or more than 5 options, and any field the card doesn't show, so nothing reaches the person unchecked.
 */
export function choiceCard(input: ChoiceCardInput): ChoiceCard {
  if (!isRec(input)) throw new Error(`a choice card is not { id, title, options }. Fix: build it from the fields you checked, such as { id: "L7", title, options: [{ label, effect }] }.`);
  const id = input.id;
  if (typeof id !== "string" || !ID.test(id) || id.length > CHOICE_LIMITS.id) throw new Error(`choice card id ${JSON.stringify(id)}: a person types it to answer, so it is a capital letter, then capitals or digits, at most ${CHOICE_LIMITS.id}. Fix: such as "L7".`);
  if ((id.match(HEX_RUN) ?? []).some((run) => /[A-F]/.test(run) && /\d/.test(run))) throw new Error(`choice card id "${id}" reads as a machine id (a run of 7 or more hex characters with a letter and a digit), and Ouro HX never shows a person one. Fix: a short code such as "L7".`);
  for (const key of Object.keys(input)) if (!CARD_FIELDS.has(key)) throw new Error(`choice card ${id}: ${key} is not a card field. Fix: send only id, title, context and options, and say anything else in a message of its own.`);
  const title = line(id, "title", input.title, CHOICE_LIMITS.title, `ask the question, such as "Slugger asks: Which name ships?".`);
  const blank = input.context === undefined || (typeof input.context === "string" && input.context.trim() === "");
  const context = blank ? undefined : line(id, "context", input.context, CHOICE_LIMITS.context, "one line of context, or leave it out.");
  if (context !== undefined && /^\p{Nd}{1,2}[\s.)]/u.test(context.normalize("NFKC"))) throw new Error(`choice card ${id}: context starts with a number, which would read as one of the options. Fix: start it with a word.`);
  const given: unknown = input.options;
  if (!Array.isArray(given)) throw new Error(`choice card ${id} has no options. Fix: give it 1 to ${CHOICE_LIMITS.options}, each { label, effect }.`);
  if (given.length < 1 || given.length > CHOICE_LIMITS.options) throw new Error(`choice card ${id} has ${given.length} options. Fix: give it 1 to ${CHOICE_LIMITS.options}.`);
  const labels = new Map<string, number>();
  const options = given.map((option: unknown, i): ChoiceOption => {
    const n = i + 1;
    if (!isRec(option)) throw new Error(`choice card ${id}: option ${n} is not { label, effect }. Fix: such as { label: "Orca", effect: "Ship as Orca." }.`);
    for (const key of Object.keys(option)) if (!OPTION_FIELDS.has(key)) throw new Error(`choice card ${id}: option ${n}'s ${key} is not an option field. Fix: give only its label and effect.`);
    if (option.id !== undefined && String(option.id) !== String(n)) throw new Error(`choice card ${id}: option ${n} says its id is ${JSON.stringify(option.id)}, but an option's id is its place on the card. Fix: put the options in order, or leave id out.`);
    const label = line(id, `option ${n}'s label`, option.label, CHOICE_LIMITS.label, "name the choice in a word or two.");
    const folded = label.normalize("NFKC");
    if (/^\p{Nd}+$/u.test(folded)) throw new Error(`choice card ${id}: option ${n}'s label is only digits, which would read as an answer. Fix: name the choice in words.`);
    if (strayDash(label)) throw new Error(`choice card ${id}: option ${n}'s label has a dash that isn't a hyphen inside a word, which reads as the dash between a label and its effect. Fix: drop the dash.`);
    const twin = labels.get(folded.toLowerCase());
    if (twin !== undefined) throw new Error(`choice card ${id}: options ${twin} and ${n} are both labelled "${label}". Fix: give each its own label.`);
    labels.set(folded.toLowerCase(), n);
    const effect = line(id, `option ${n}'s effect`, option.effect, CHOICE_LIMITS.effect, "say in one line what picking it does.");
    return { id: n as ChoiceOptionId, label, effect };
  });
  return deepFreeze({ id, title, ...(context === undefined ? {} : { context }), options });
}

const heading = (card: ChoiceCard) => `${card.id} · ${card.title}`;

/** The card as text, for a chat with no buttons (iMessage, SMS): the option block, then the exact replies that answer it. */
export function textChoice(input: ChoiceCardInput): string {
  const card = choiceCard(input);
  const answers = card.options.map((o) => `"${card.id} ${o.id}"`);
  const replies = answers.length === 1 ? answers[0] : `${answers.slice(0, -1).join(", ")} or ${answers.at(-1)}`;
  return [heading(card), ...(card.context === undefined ? [] : [card.context]), OPTIONS_LINE, ...card.options.map((o) => `${o.id} ${o.label} — ${o.effect}`), `Reply ${replies}.`].join("\n");
}

/** One issue of a card to one person, as a reader keeps it: plain JSON, to save across a restart. */
export interface IssuedChoice {
  /** The reader's key for this issue, which the card's buttons carry. A person never sees it. */
  readonly key: string;
  /** Who the card went to: the chat's own id for the person, which their answer's `from` must equal. */
  readonly to: string;
  /** When the card stops taking an answer, as an ISO time. */
  readonly expiresAt?: string;
  readonly card: ChoiceCard;
}

const KEY = /^[0-9a-f]{20}$/;

function drawn(issued: IssuedChoice): { card: ChoiceCard; key: string } {
  if (!isRec(issued) || typeof issued.key !== "string" || !KEY.test(issued.key)) throw new Error("a choice card's buttons carry the key its reader issued it under. Fix: draw what reader.issue returned.");
  return { card: choiceCard(issued.card), key: issued.key };
}

const html = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The card as a Telegram `sendMessage`'s text, parse mode and inline keyboard: one button per option, whose callback data is `ouro:c:<key>:<option>`. */
export function telegramChoice(issued: IssuedChoice) {
  const { card, key } = drawn(issued);
  return {
    text: [`<b>${html(heading(card))}</b>`, ...(card.context === undefined ? [] : [html(card.context)]), "", ...card.options.map((o) => `<b>${html(o.label)}</b> — ${html(o.effect)}`)].join("\n"),
    parse_mode: "HTML" as const,
    reply_markup: { inline_keyboard: card.options.map((o) => [{ text: o.label, callback_data: `ouro:c:${key}:${o.id}` }]) },
  };
}

/** The card as a Microsoft Teams Adaptive Card (1.5): the title as a heading, the options as facts, a submit per option, and the text form for a client that can't draw it. */
export function teamsChoice(issued: IssuedChoice) {
  const { card, key } = drawn(issued);
  return {
    type: "AdaptiveCard" as const,
    $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
    version: "1.5" as const,
    fallbackText: textChoice(card),
    body: [
      { type: "TextBlock", text: heading(card), style: "heading", weight: "Bolder", wrap: true },
      ...(card.context === undefined ? [] : [{ type: "TextBlock", text: card.context, wrap: true }]),
      { type: "FactSet", facts: card.options.map((o) => ({ title: o.label, value: o.effect })) },
    ],
    actions: card.options.map((o) => ({ type: "Action.Submit", title: o.label, data: { ouro: "c", key, option: o.id } })),
  };
}

/**
 * An answer as the chat delivers it: a Telegram button's callback data, a Teams submit's data, or a text message. `from`
 * is the chat's own id for whoever answered (a Telegram callback query's `from.id`, a Teams activity's
 * `from.aadObjectId`), and `at`, when the chat says, is when they answered.
 */
export type ChoicePress = { readonly from: string; readonly at?: Date | string } & ({ readonly callbackData: string } | { readonly submit: unknown } | { readonly text: string });

/** What the person picked: the card's id and the option's number, and the note a text reply added after a dash. */
export interface ChoiceAnswer {
  readonly id: string;
  readonly option: ChoiceOptionId;
  /** The person's own words after the option, as in "L7 2 — after lunch", without direction characters. */
  readonly note?: string;
}

export interface ChoiceReader {
  /** Issues a card to one person, under a key of its own. Draw what it returns. */
  issue(card: ChoiceCardInput, delivery: { readonly to: string; readonly expiresAt?: Date | string }): IssuedChoice;
  /**
   * The person's pick, from a press on a card this reader issued them, before it expired: the first one answers the
   * card. A text reply is the card's id and an option's number on one line, as the text form asks, and may add a note
   * after a dash. Anything else gives undefined: another person's press, a key it never issued, an option the card
   * lacks, a reply with more than a note after it, or a card that expired, was answered or was closed.
   */
  read(press: ChoicePress): ChoiceAnswer | undefined;
  /** Stops a card taking an answer, as when it was answered somewhere else or withdrawn. True when one was waiting. */
  close(to: string, id: string): boolean;
  /** The cards still waiting, as JSON: give them back to a new reader after a restart, and their buttons keep working. */
  waiting(): IssuedChoice[];
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
const millis = (v: unknown): number | undefined => {
  const t = v instanceof Date ? v.getTime() : typeof v === "string" && ISO.test(v) ? Date.parse(v) : NaN;
  return Number.isNaN(t) ? undefined : t;
};
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(16).padStart(2, "0")).join("");
// An Ouroboros letter's answer form (parseAnswer in its src/heart/letters/answer-reader.ts): the id, a space, the option's
// number, and optionally a note after a dash. Quotes copied from the text form's reply line, and a closing stop, are fine.
const REPLY = /^["'“”‘’]*([A-Za-z][A-Za-z0-9]*)[ \t]+([1-5])["'“”‘’]*(?:[.!]*|[ \t]*[—–-][ \t]*(\S.*))$/u;
const WAITING_FIELDS = ["key", "to", "expiresAt", "card"];

/**
 * A reader for the cards it issues. `waiting` is what an earlier reader's `waiting()` returned, so buttons sent before a
 * restart still answer; `now` is its clock, in epoch milliseconds.
 */
export function choiceReader(options: { readonly waiting?: readonly IssuedChoice[]; readonly now?: () => number } = {}): ChoiceReader {
  const now = options.now ?? Date.now;
  const issued = new Map<string, IssuedChoice>();
  const expired = (r: IssuedChoice, at: number) => r.expiresAt !== undefined && at >= Date.parse(r.expiresAt);
  const sweep = () => {
    const at = now();
    for (const [key, r] of issued) if (expired(r, at)) issued.delete(key);
  };
  const record = (key: string, to: unknown, expiresAt: unknown, card: ChoiceCardInput): IssuedChoice => {
    if (typeof to !== "string" || to.trim() === "") throw new Error(`to is ${JSON.stringify(to)}. Fix: the chat's own id for the person the card goes to, which their answers carry.`);
    const expires = expiresAt === undefined ? undefined : millis(expiresAt);
    if (expiresAt !== undefined && expires === undefined) throw new Error(`expiresAt is ${JSON.stringify(expiresAt)}. Fix: a Date, or an ISO time such as "2026-12-14T10:00:00Z".`);
    const r: IssuedChoice = { key, to, ...(expires === undefined ? {} : { expiresAt: new Date(expires).toISOString() }), card: choiceCard(card) };
    for (const other of issued.values()) {
      if (other.to === r.to && other.card.id === r.card.id && JSON.stringify(other.card) !== JSON.stringify(r.card)) throw new Error(`choice card ${r.card.id} already waits for this person with other text, and their answer names only its id. Fix: give the new card its own id, or close the waiting one first.`);
    }
    issued.set(key, deepFreeze(r));
    return r;
  };
  const close = (to: string, id: string) => {
    sweep();
    let closed = false;
    for (const [key, r] of issued) if (r.to === to && r.card.id === id) closed = issued.delete(key);
    return closed;
  };

  for (const [i, r] of (options.waiting ?? []).entries()) {
    try {
      if (!isRec(r)) throw new Error("it is not { key, to, card }. Fix: give back what reader.waiting() returned.");
      for (const key of Object.keys(r)) if (!WAITING_FIELDS.includes(key)) throw new Error(`${key} is not a field of a waiting card. Fix: give back what reader.waiting() returned.`);
      if (typeof r.key !== "string" || !KEY.test(r.key)) throw new Error("key is not one a reader issues. Fix: give back what reader.waiting() returned.");
      if (issued.has(r.key)) throw new Error("key comes twice. Fix: give back each waiting card once.");
      record(r.key, r.to, r.expiresAt, r.card as ChoiceCardInput);
    } catch (e) {
      throw new Error(`waiting card ${i + 1}: ${(e as Error).message}`);
    }
  }

  return {
    issue(card, delivery) {
      if (!isRec(delivery)) throw new Error("issue needs who the card goes to. Fix: reader.issue(card, { to: personId }).");
      sweep();
      let key = newKey();
      while (issued.has(key)) key = newKey();
      return record(key, delivery.to, delivery.expiresAt, card);
    },
    read(answer) {
      // A press comes from the chat, so every field is checked here, whatever its type says.
      const press: Rec | undefined = isRec(answer) ? (answer as unknown as Rec) : undefined;
      if (press === undefined || typeof press.from !== "string" || press.from === "") return undefined;
      const from = press.from;
      const at = press.at === undefined ? now() : millis(press.at);
      if (at === undefined) throw new Error(`a press's at is ${JSON.stringify(press.at)}. Fix: when the person answered, as a Date or an ISO time, or leave it out for now.`);
      let found: IssuedChoice | undefined;
      let option: unknown;
      let note = "";
      if (typeof press.callbackData === "string") {
        const m = /^ouro:c:([0-9a-f]{20}):([1-5])$/.exec(press.callbackData);
        if (!m) return undefined;
        found = issued.get(m[1]!);
        option = Number(m[2]);
      } else if ("submit" in press) {
        const data = press.submit;
        if (!isRec(data) || data.ouro !== "c" || typeof data.key !== "string") return undefined;
        found = issued.get(data.key);
        option = data.option;
      } else if (typeof press.text === "string") {
        const m = REPLY.exec(press.text.normalize("NFKC").trim());
        if (!m) return undefined;
        const id = m[1]!.toUpperCase();
        found = [...issued.values()].find((r) => r.to === from && r.card.id === id && !expired(r, at));
        option = Number(m[2]);
        note = (m[3] ?? "").replace(DIRECTION, "").replace(/\p{Cc}/gu, " ").trim();
      } else return undefined;
      if (found === undefined || found.to !== from || expired(found, at)) return undefined;
      const picked = found.card.options.find((o) => o.id === option);
      if (picked === undefined) return undefined;
      close(found.to, found.card.id);
      return Object.freeze({ id: found.card.id, option: picked.id, ...(note === "" ? {} : { note }) });
    },
    close,
    waiting() {
      sweep();
      return [...issued.values()];
    },
  };
}
