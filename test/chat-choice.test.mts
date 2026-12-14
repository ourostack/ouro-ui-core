import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { CHOICE_LIMITS, OPTIONS_LINE, choiceCard, choiceReader, teamsChoice, telegramChoice, textChoice, type ChoiceCardInput, type IssuedChoice } from "../src/chat-choice.mts";

// The letter in ourostack/ouro-ui-core#150, and two from Ouroboros' render tests (ourostack/ouroboros
// src/__tests__/heart/letters/render.test.ts): a heads-up, and a decision without its body and links, since a card holds
// one line of context.
const which: ChoiceCardInput = {
  id: "L7",
  title: "Slugger asks: Which name ships?",
  context: "It is your product.",
  options: [
    { label: "Orca", effect: "Ship as Orca." },
    { label: "Ouro", effect: "Ship as Ouro." },
  ],
};
const headsUp: ChoiceCardInput = { id: "L12", title: "Slugger says: The build is green", options: [{ label: "got it", effect: "The sender knows you have read it." }] };
const merge: ChoiceCardInput = {
  id: "L7",
  title: "Slugger asks: Merge the fix?",
  context: "You own the release.",
  options: [
    { label: "Merge", effect: "It merges." },
    { label: "Wait", effect: "It waits." },
    { label: "Close", effect: "It closes." },
  ],
};
const T0 = Date.parse("2026-12-13T10:00:00Z");
const clock = (at = T0) => () => at;
const press = (sent: IssuedChoice, option: number, from = sent.to) => ({ callbackData: `ouro:c:${sent.key}:${option}`, from });

test("a card holds its id, title, line of context and 1 to 5 options numbered in order, and nothing else", () => {
  const card = choiceCard(which);
  assert.deepEqual(card, {
    id: "L7",
    title: "Slugger asks: Which name ships?",
    context: "It is your product.",
    options: [
      { id: 1, label: "Orca", effect: "Ship as Orca." },
      { id: 2, label: "Ouro", effect: "Ship as Ouro." },
    ],
  });
  assert.ok(Object.isFrozen(card) && Object.isFrozen(card.options) && card.options.every(Object.isFrozen), "frozen: the person reads exactly this");
  assert.equal("context" in choiceCard(headsUp), false);
  assert.equal("context" in choiceCard({ ...which, context: "  " }), false, "a blank line of context is none");
  assert.deepEqual(choiceCard({ ...which, title: "  Which name ships?  " }).title, "Which name ships?");
  // An option may say its id, as a filed letter's options do ("1"), when the id is its place on the card.
  assert.deepEqual(choiceCard({ ...which, options: [{ id: "1", label: "Re-run", effect: "It runs again." }, { id: 2, label: "Wait", effect: "It waits." }] }).options.map((o) => o.id), [1, 2]);
  assert.deepEqual(choiceCard(choiceCard(merge)), choiceCard(merge), "a card is its own input");
  const five = Array.from({ length: CHOICE_LIMITS.options }, (_, i) => ({ label: `Option ${"ABCDE"[i]}`, effect: "It happens." }));
  assert.equal(choiceCard({ ...which, options: five }).options.length, 5);
});

test("a card refuses, with the fix, a field that would break its shape or an id a person couldn't type", () => {
  const refuses = (patch: Record<string, unknown>, problem: RegExp) => assert.throws(() => choiceCard({ ...which, ...patch } as ChoiceCardInput), problem);
  for (const id of ["l7", "7L", "L 7", "L-7", "", `L${"1".repeat(CHOICE_LIMITS.id)}`]) refuses({ id }, /choice card id.*Fix: .*"L7"/);
  refuses({ id: "A1B2C3D4" }, /reads as a machine id.*Fix: a short code/);
  refuses({ title: "" }, /L7: title is missing.*Fix:/);
  refuses({ title: "Which name ships?\n1 Delete — It deletes the repo." }, /L7: title breaks the line.*Fix: one line/);
  refuses({ title: "Pick \u202Eone" }, /L7: title breaks the line or holds a control or direction character.*Fix:/);
  refuses({ title: "x".repeat(CHOICE_LIMITS.title + 1) }, /L7: title is 201 characters, over 200.*Fix:/);
  refuses({ context: "It is yours.\r\nOptions (from Ouro):" }, /context breaks the line.*Fix:/);
  refuses({ context: "1 Delete — It deletes the repo." }, /L7: context starts with a number, which would read as one of the options.*Fix:/);
  refuses({ context: "options ( FROM ouro ) :" }, /context holds "Options \(from Ouro\):", which only the card writes.*Fix:/);
  refuses({ options: [] }, /L7 has 0 options.*Fix: give it 1 to 5/);
  refuses({ options: [...which.options, ...merge.options, { label: "Drop", effect: "It drops." }] }, /L7 has 6 options.*Fix: give it 1 to 5/);
  refuses({ options: "Orca, Ouro" }, /L7 has no options.*Fix:/);
  refuses({ options: ["Orca"] }, /option 1 is not \{ label, effect \}.*Fix:/);
  refuses({ options: [{ label: "", effect: "It ships." }] }, /option 1's label is missing.*Fix:/);
  refuses({ options: [{ label: "x".repeat(CHOICE_LIMITS.label + 1), effect: "It ships." }] }, /option 1's label is 41 characters, over 40.*Fix:/);
  for (const label of ["Orca — now", "Orca - now", "Orca—now", "-Orca"]) refuses({ options: [{ label, effect: "It ships." }] }, /option 1's label has a dash.*Fix:/);
  refuses({ options: [{ label: "２", effect: "It ships." }] }, /option 1's label is only digits, which would read as an answer.*Fix:/);
  refuses({ options: [{ label: "Orca", effect: "It ships." }, { label: " orca ", effect: "It ships too." }] }, /options 1 and 2 are both labelled "orca".*Fix:/i);
  refuses({ options: [{ label: "Orca", effect: "" }] }, /option 1's effect is missing.*Fix:/);
  refuses({ options: [{ label: "Orca", effect: "It ships.\n2 Ouro — Ship as Ouro." }] }, /option 1's effect breaks the line.*Fix:/);
  refuses({ options: [{ label: "Orca", effect: "y".repeat(CHOICE_LIMITS.effect + 1) }] }, /option 1's effect is 161 characters, over 160.*Fix:/);
  refuses({ options: [{ id: 2, label: "Orca", effect: "It ships." }] }, /option 1 says its id is 2.*its place on the card.*Fix:/);
  refuses({ options: [{ label: "Orca", effect: "It ships.", note: "hm" }] }, /option 1's note is not an option field.*Fix:/);
  refuses({ body: "The test was flaky for a week." }, /L7: body is not a card field.*Fix:/);
  assert.throws(() => choiceCard(null as never), /not \{ id, title, options \}.*Fix:/);
});

test("an option's label names its button, so it is a well-formed name: words, and no machine id (name.well-formed)", () => {
  const card = (label: string) => choiceCard({ ...which, options: [{ label, effect: "It ships." }] });
  assert.throws(() => card("👍"), /^Error: choice card L7: option 1's label holds no letter or number, so a screen reader reads out symbols and a person using voice control has nothing to say\. Fix: words/);
  assert.throws(() => card("✓"), /option 1's label holds no letter or number/);
  assert.throws(() => card("Ship 9fceb02"), /option 1's label holds a hex id, "9fceb02", which no person can read or say.*Fix:/);
  assert.throws(() => card("Run 3f2504e0-4f89-11d3-9a0c-0305e82c3301"), /option 1's label holds a GUID/);
  for (const label of ["👍 Yes", "Ship it", "Ouro 2", "保存"]) assert.equal(card(label).options[0]!.label, label);
});

test("the text form is the shape Ouroboros renders today, for a chat with no buttons", () => {
  // Byte for byte the block in ourostack/ouro-ui-core#150.
  assert.equal(textChoice(which), 'L7 · Slugger asks: Which name ships?\nIt is your product.\nOptions (from Ouro):\n1 Orca — Ship as Orca.\n2 Ouro — Ship as Ouro.\nReply "L7 1" or "L7 2".');
  assert.equal(textChoice(headsUp), 'L12 · Slugger says: The build is green\nOptions (from Ouro):\n1 got it — The sender knows you have read it.\nReply "L12 1".');
  assert.equal(textChoice(merge), 'L7 · Slugger asks: Merge the fix?\nYou own the release.\nOptions (from Ouro):\n1 Merge — It merges.\n2 Wait — It waits.\n3 Close — It closes.\nReply "L7 1", "L7 2" or "L7 3".');
  assert.equal(textChoice(which).split("\n").filter((line) => line === OPTIONS_LINE).length, 1, "one option block, the card's own");
  assert.throws(() => textChoice({ ...which, options: [{ label: "Orca\n3 Delete", effect: "It ships." }] }), /option 1's label breaks the line.*Fix:/, "a hand-built card is checked too");
});

test("Telegram: the card as HTML, with one button per option whose callback data names the card's issue and the option", () => {
  const reader = choiceReader({ now: clock() });
  const sent = reader.issue(which, { to: "person-a" });
  const m = telegramChoice(sent);
  assert.equal(m.parse_mode, "HTML");
  assert.equal(m.text, "<b>L7 · Slugger asks: Which name ships?</b>\nIt is your product.\n\n<b>Orca</b> — Ship as Orca.\n<b>Ouro</b> — Ship as Ouro.");
  assert.deepEqual(m.reply_markup.inline_keyboard, [[{ text: "Orca", callback_data: `ouro:c:${sent.key}:1` }], [{ text: "Ouro", callback_data: `ouro:c:${sent.key}:2` }]]);
  assert.ok(!m.text.includes(sent.key), "the key is never shown");
  assert.match(telegramChoice(reader.issue({ ...which, id: "L8", title: "Pick <b>&</b>", context: undefined, options: [{ label: "A<b>", effect: "x & y" }] }, { to: "person-a" })).text, /^<b>L8 · Pick &lt;b&gt;&amp;&lt;\/b&gt;<\/b>\n\n<b>A&lt;b&gt;<\/b> — x &amp; y$/, "text is escaped");
  // The longest card a person can be sent fits Telegram's message, and every button's data its 64 bytes.
  const longest = reader.issue({
    id: `L${"9".repeat(CHOICE_LIMITS.id - 1)}`,
    title: "&".repeat(CHOICE_LIMITS.title),
    context: "<".repeat(CHOICE_LIMITS.context),
    options: Array.from({ length: CHOICE_LIMITS.options }, (_, i) => ({ label: `${"ABCDE"[i]}${"&".repeat(CHOICE_LIMITS.label - 1)}`, effect: ">".repeat(CHOICE_LIMITS.effect) })),
  }, { to: "person-a" });
  const big = telegramChoice(longest);
  const shown = big.text.replace(/<\/?b>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  assert.ok(shown.length <= 4096, `${shown.length} characters after entities parsing`);
  for (const row of big.reply_markup.inline_keyboard) for (const b of row) assert.ok(Buffer.byteLength(b.callback_data) <= 64, b.callback_data);
  assert.throws(() => telegramChoice({ ...sent, key: "L7" }), /key.*Fix: draw what reader\.issue returned/);
  const forged = { ...sent, card: { ...sent.card, options: [{ id: 1 as const, label: "Orca", effect: "Ship as Orca.\n2 Delete — It deletes the repo." }] } };
  assert.throws(() => telegramChoice(forged), /option 1's effect breaks the line.*Fix:/, "a hand-built card is checked too");
  assert.throws(() => teamsChoice(forged), /option 1's effect breaks the line.*Fix:/);
});

test("Teams: an Adaptive Card with the title as a heading, the options as facts, a submit per option, and the text form as its fallback", () => {
  const sent = choiceReader({ now: clock() }).issue(which, { to: "person-a" });
  assert.deepEqual(teamsChoice(sent), {
    type: "AdaptiveCard",
    $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
    version: "1.5",
    fallbackText: textChoice(which),
    body: [
      { type: "TextBlock", text: "L7 · Slugger asks: Which name ships?", style: "heading", weight: "Bolder", wrap: true },
      { type: "TextBlock", text: "It is your product.", wrap: true },
      { type: "FactSet", facts: [{ title: "Orca", value: "Ship as Orca." }, { title: "Ouro", value: "Ship as Ouro." }] },
    ],
    actions: [
      { type: "Action.Submit", title: "Orca", data: { ouro: "c", key: sent.key, option: 1 } },
      { type: "Action.Submit", title: "Ouro", data: { ouro: "c", key: sent.key, option: 2 } },
    ],
  });
  assert.ok(!JSON.stringify(teamsChoice(sent).body).includes(sent.key), "the key is never shown");
  assert.deepEqual(teamsChoice(choiceReader().issue(headsUp, { to: "person-a" })).body.map((b) => b.type), ["TextBlock", "FactSet"], "no context, no line for it");
});

test("the reader turns the person's press on a card it issued into { id, option }, once", () => {
  const reader = choiceReader({ now: clock() });
  const sent = reader.issue(which, { to: "person-a", expiresAt: "2026-12-14T10:00:00Z" });
  assert.match(sent.key, /^[0-9a-f]{20}$/);
  assert.deepEqual(sent, { key: sent.key, to: "person-a", expiresAt: "2026-12-14T10:00:00.000Z", card: choiceCard(which) });
  assert.ok(Object.isFrozen(sent) && Object.isFrozen(sent.card));
  assert.deepEqual(reader.read(press(sent, 2)), { id: "L7", option: 2 });
  assert.equal(reader.read(press(sent, 2)), undefined, "already answered");
  assert.equal(reader.read(press(sent, 1)), undefined, "already answered, whatever the option");
  const teams = reader.issue(merge, { to: "person-a" });
  assert.deepEqual(reader.read({ submit: { ouro: "c", key: teams.key, option: 3 }, from: "person-a" }), { id: "L7", option: 3 }, "a Teams submit's data");
  assert.notEqual(teams.key, sent.key, "each issue gets its own key");
});

test("the reader takes nothing from another person, a press it never issued, an option the card lacks, or an expired card", () => {
  const reader = choiceReader({ now: clock() });
  const a = reader.issue(which, { to: "person-a" });
  // Codes are per person, so person-b may have an L7 of their own, with other options.
  const b = reader.issue({ ...which, title: "Slugger asks: Delete the old repo?", options: [{ label: "Delete", effect: "It is deleted." }, { label: "Keep", effect: "It stays." }] }, { to: "person-b" });
  assert.equal(reader.read(press(a, 1, "person-b")), undefined, "person-b pressing person-a's card answers neither");
  assert.equal(reader.read({ submit: { ouro: "c", key: a.key, option: 1 }, from: "person-b" }), undefined);
  assert.equal(reader.read({ text: "L7 1", from: "person-c" }), undefined, "no card waits for person-c");
  assert.equal(reader.read({ callbackData: "ouro:c:0123456789abcdef0123:1", from: "person-a" }), undefined, "a key it never issued");
  assert.equal(reader.read(press(a, 3)), undefined, "an option the card doesn't have");
  assert.equal(reader.read({ callbackData: "ouro:y:apr_42", from: "person-a" }), undefined, "an approval card's button");
  assert.equal(reader.read({ submit: { ouro: "c", key: a.key, option: "1" }, from: "person-a" }), undefined, "an option that isn't a number");
  assert.equal(reader.read({ submit: null, from: "person-a" }), undefined);
  assert.equal(reader.read({ callbackData: `ouro:c:${a.key}:1` } as never), undefined, "no presser");
  assert.equal(reader.read({ ...press(a, 1), from: "" }), undefined);
  assert.equal(reader.read({ from: "person-a" } as never), undefined);
  assert.equal(reader.read(null as never), undefined);
  // None of that answered anything.
  assert.deepEqual(reader.read(press(b, 1)), { id: "L7", option: 1 });
  assert.deepEqual(reader.read(press(a, 2)), { id: "L7", option: 2 });

  const later = choiceReader({ now: clock() });
  const due = later.issue(which, { to: "person-a", expiresAt: "2026-12-13T11:00:00Z" });
  assert.equal(later.read({ ...press(due, 1), at: "2026-12-13T11:00:00Z" }), undefined, "pressed as it expired");
  assert.deepEqual(later.read({ ...press(due, 1), at: new Date("2026-12-13T10:59:59Z") }), { id: "L7", option: 1 }, "judged by when the person pressed, so a press read late still counts");
  const expired = choiceReader({ now: clock(Date.parse("2026-12-13T11:00:00Z")) });
  assert.equal(expired.read(press(expired.issue(which, { to: "person-a", expiresAt: "2026-12-13T11:00:00Z" }), 1)), undefined, "expired by the reader's clock");
  assert.throws(() => later.read({ ...press(due, 1), at: "noon" }), /at.*Fix:/);
});

test("a stale button from an earlier card with the same id answers nothing", () => {
  const reader = choiceReader({ now: clock() });
  const first = reader.issue(which, { to: "person-a" });
  assert.deepEqual(reader.read(press(first, 1)), { id: "L7", option: 1 });
  const second = reader.issue(merge, { to: "person-a" });
  assert.equal(reader.read(press(first, 2)), undefined, "the first card's button, though L7 waits again");
  assert.deepEqual(reader.read(press(second, 2)), { id: "L7", option: 2 });
});

test("a text reply answers with the card's id and an option's number, as the text form says, and nothing looser", () => {
  for (const text of ["L7 2", "  l7 2 ", '"L7 2"', "“L7 2”.", "L7  2!", "Ｌ７ ２"]) {
    const reader = choiceReader({ now: clock() });
    reader.issue(which, { to: "person-a" });
    assert.deepEqual(reader.read({ text, from: "person-a" }), { id: "L7", option: 2 }, text);
  }
  const reader = choiceReader({ now: clock() });
  reader.issue(which, { to: "person-a" });
  for (const text of ["L7", "2", "L7 3", "L72", "L7\n2", "L7 2 please", "L7 2 —", "L7 2 — after lunch\nand tea", "L8 1", "yes", "Orca", ""]) assert.equal(reader.read({ text, from: "person-a" }), undefined, JSON.stringify(text));
  assert.equal(reader.read({ text: "L7 2", from: "person-b" }), undefined, "another person");
  assert.deepEqual(reader.read({ text: "L7 1", from: "person-a" }), { id: "L7", option: 1 });
});

test("a text reply can add a note after a dash, as an Ouroboros letter's answer can, and the note comes back with it", () => {
  const cases: [string, string][] = [
    ["L7 2 — after lunch", "after lunch"],
    ["l7 2 - after lunch.", "after lunch."],
    ["“L7 2” \u2013if the tests pass", "if the tests pass"],
    ["L7 2 — after\u202E lunch\u0007", "after lunch"],
  ];
  for (const [text, note] of cases) {
    const reader = choiceReader({ now: clock() });
    reader.issue(which, { to: "person-a" });
    assert.deepEqual(reader.read({ text, from: "person-a" }), { id: "L7", option: 2, note }, text);
  }
  const reader = choiceReader({ now: clock() });
  reader.issue(which, { to: "person-a" });
  assert.deepEqual(reader.read({ text: "L7 2 — \u200E", from: "person-a" }), { id: "L7", option: 2 }, "a note of only format characters is no note");
});

test("a card issued again keeps one answer, and a changed card can't take a waiting card's id", () => {
  const reader = choiceReader({ now: clock() });
  const one = reader.issue(which, { to: "person-a" });
  const two = reader.issue(which, { to: "person-a" });
  assert.notEqual(one.key, two.key);
  assert.deepEqual(reader.read(press(two, 1)), { id: "L7", option: 1 });
  assert.equal(reader.read(press(one, 2)), undefined, "one answer per card, whichever message it came from");
  reader.issue(which, { to: "person-a" });
  assert.throws(() => reader.issue({ ...which, options: [{ label: "Orca", effect: "Ship as Orca." }] }, { to: "person-a" }), /L7 already waits for this person with other text.*Fix:/);
  reader.issue(merge, { to: "person-b" });
  assert.throws(() => reader.issue(which, { to: " " }), /to.*Fix:/);
  assert.throws(() => reader.issue(which, { to: "person-a", expiresAt: "tomorrow" }), /expiresAt.*Fix:/);
  assert.throws(() => reader.issue({ ...which, title: "" }, { to: "person-a" }), /title is missing/);
});

test("close stops a card, and the cards still waiting survive a restart as JSON", () => {
  const reader = choiceReader({ now: clock() });
  const a = reader.issue(which, { to: "person-a", expiresAt: "2026-12-14T10:00:00Z" });
  const b = reader.issue(headsUp, { to: "person-a" });
  reader.issue(merge, { to: "person-b", expiresAt: "2026-12-13T10:00:00Z" });
  const saved = JSON.parse(JSON.stringify(reader.waiting())) as IssuedChoice[];
  assert.deepEqual(saved, [a, b], "an expired card isn't waiting");

  const restarted = choiceReader({ waiting: saved, now: clock() });
  assert.deepEqual(restarted.read(press(a, 2)), { id: "L7", option: 2 }, "a button sent before the restart still answers");
  assert.equal(restarted.close("person-a", "L12"), true, "withdrawn, or answered somewhere else");
  assert.equal(restarted.read(press(b, 1)), undefined);
  assert.equal(restarted.read({ text: "L12 1", from: "person-a" }), undefined);
  assert.equal(restarted.close("person-a", "L12"), false);
  assert.deepEqual(restarted.waiting(), []);

  const restore = (record: unknown) => () => choiceReader({ waiting: [record as IssuedChoice] });
  assert.throws(restore({ ...saved[0], key: "L7" }), /waiting card 1: key.*Fix:/);
  assert.throws(restore({ ...saved[0], to: "" }), /waiting card 1: to.*Fix:/);
  assert.throws(restore({ ...saved[0], expiresAt: "tomorrow" }), /waiting card 1: expiresAt.*Fix:/);
  assert.throws(restore({ ...saved[0], card: { ...which, options: [{ label: "Orca\n2 Delete — It deletes.", effect: "It ships." }] } }), /option 1's label breaks the line.*Fix:/);
  assert.throws(restore({ ...saved[0], answered: true }), /waiting card 1: answered is not a field.*Fix:/);
  assert.throws(restore("L7"), /waiting card 1: it is not \{ key, to, card \}.*Fix:/);
  assert.throws(() => choiceReader({ waiting: [saved[0]!, saved[0]!] }), /waiting card 2: key .* twice.*Fix:/);
});

test("it imports nothing, so a harness vendors it alone", async () => {
  const source = await readFile(new URL("../src/chat-choice.mts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /^(?:import|export)\b[^;]*?\bfrom\s+["']/m);
});
