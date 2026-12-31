# Ouro HX: accessible names are well formed

A control's accessible name is what a screen reader speaks for it and what voice control listens for: `aria-label` or the visible words on web, the accessibility label on Apple, `AutomationProperties.Name` on Windows, `contentDescription` or the text on Android. A picture's description and each option of a choice are names too. This page is the rule every Ouro UI kit checks a name against before a person meets it. Its claim is `name.well-formed` in [`components.claims.json`](components.claims.json), beside `name.spoken`, which asks that every control has a name at all.

## The rule

A name is well formed when it:

1. is there: not missing and not only spaces (`empty`), as `name.spoken` asks of every control by [WCAG 4.1.2](https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html). Without one, voice control has nothing to match.
2. is one line (`not-one-line`): no line break, tab or other control character, and no Unicode line or paragraph separator. A name is "a short string, typically 1 to 3 words" ([WAI-ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/practices/names-and-descriptions/)), never more than a line.
3. holds at least one letter or number, in any script (`no-letter-or-number`). A "×", "→" or "👍" alone is a symbol, not words a person can say to voice control ([WCAG 2.5.3](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html) doesn't count a symbol as a label). A name says what the control does, so "Close" names a × (the Authoring Practices' "name it Close, not X").
4. holds no machine id (`machine-id`): no GUID, hex id or token, by [the machine-id rule](machine-ids.md).
5. includes the words the control shows, in their order (`visible-words-missing`), so a person using voice control can say what they see. The name may say more ("Delete Lunch plans" for a button that shows "Lunch plans"), but the words shown are best at its start, and a control that shows only a symbol needs words of its own. This is [WCAG 2.5.3, Label in Name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html).

An empty name has only the first problem; any other name can break several rules at once. Each problem's id above is what a kit reports, in this order.

## How words are compared

Voice control matches what a person says, not how it is spelled. The comparison is W3C's label-in-name algorithm ([ACT rule 2ee8b8](https://www.w3.org/WAI/standards-guidelines/act/rules/2ee8b8/proposed/#label-in-name-algorithm)), in the order axe-core's `label-content-name-mismatch` rule runs it on web ([its check](https://github.com/dequelabs/axe-core/blob/6890d81f92f698fd384f967827ac65a9413af196/lib/checks/label/label-content-name-mismatch-evaluate.js)), with three changes, each said below: how case is compared, combining marks, and scripts without spaces. Every kit can run it from its own standard library:

- A symbol (™, ©, an arrow, an emoji) becomes a space first, as in axe-core, so it never turns into letters: "Ouro™" is the word "ouro", not "ourotm".
- Both texts are put in Unicode's NFKD form and lowercased, so "ＳＡＶＥ" is "save". Where W3C's algorithm folds case, the rule lowercases, since JavaScript has no case folding (axe-core carries [its own table](https://github.com/dequelabs/axe-core/blob/6890d81f92f698fd384f967827ac65a9413af196/lib/commons/text/case-fold-unicode.js)), and reads "ß" as "ss", final "ς" as "σ" and dotless "ı" as "i", as axe-core's case folding does. So "Straße" matches a control styled in capitals that shows "STRASSE", and Greek reads the same on a platform whose lowercase writes a final "ς" (JavaScript lowercases "ΟΔΟΣ" to "οδος") and on one whose lowercase doesn't (Swift's gives "οδοσ").
- Words in round brackets are left out, brackets and all, as the W3C algorithm leaves them out: people don't usually say them, so "Inbox (12)" shows the word "inbox". This happens after NFKD, as in axe-core, so full-width brackets count too. Square and curly brackets are only punctuation.
- Combining marks are dropped, so an accent, a Hebrew point or a Thai vowel sign doesn't change a word: "Résumé" is "resume". W3C's algorithm turns a mark into a space instead, which splits "Résumé" into two words, so it doesn't match "Resume".
- A word is a run of letters that have case, and digits. Anything else ends a word: a space, a hyphen, an apostrophe or other punctuation, so "Don't" and "Don’t" are the same two words.
- A letter of a script without case, such as Chinese, Japanese, Thai, Hebrew or Arabic, is a word by itself. Such a script may not put spaces between words, and W3C's algorithm leaves the split to each language's rules, where axe-core uses the browser's word breaker; a letter at a time gives every kit the same words without a dictionary.
- The words shown must appear in the name as a run of whole words, in their order: "Add" is not in "Address", and "Send message" is not in "Message send". A ReactedBy's names aren't compared with its label ([its spec](components/reacted-by.spec.json) says why).

## Machine ids

The detector is Ouro check's `machine-id` rule for web, from [ourostack/ouro-ui#5444](https://github.com/ourostack/ouro-ui/pull/5444), with `\w` written out as `[A-Za-z0-9_]` so every kit's regular expressions read it alike:

- a GUID, such as `3f2504e0-4f89-11d3-9a0c-0305e82c3301`;
- a hex run of 7 or more characters with a letter and a digit, such as a commit hash; a colour such as `#3b82f6` passes, and so do hex letters without a digit ("deadbeef") and digits without a letter;
- a token: a run of 20 or more letters, digits, `+`, `/`, `-` or `_`, with up to two `=` at its end, that holds a digit, a lowercase and an uppercase letter, and changes between digits, lowercase, uppercase and the rest at least 6 times and at 3 or more of every 10 characters, as a random string does. A run with a `/` and no `+` or `=` is a path, and one split by `-` or `_` with a part of 4 or more letters is a slug; both pass.

## The cases

[`accessible-names.cases.json`](accessible-names.cases.json) is the rule's test vector: each case is a `name`, the `visible` words when the control shows any, the `problems` the rule gives, in order, and `why`. Every kit's copy of the rule passes every case; it is published as `dist/hx/accessible-names.cases.json`, and its `version` changes when a case does.

## Where core checks it

[`src/accessible-name.mts`](../../src/accessible-name.mts) is the rule: `nameProblems(name, visible?)` gives the problems above and `nameFault(name, visible?)` says them as sentences with their fix. It imports nothing, and ships as `dist/hx/ouro-accessible-name.mts`. The modules that may not import it carry its block byte for byte: `pnpm hx:names` writes the copies in `src/actions.mts`, `src/composed.mts`, `src/chat-choice.mts` and `src/ideas.mts`, and `test/accessible-name.test.mts` fails when one differs.

- The one action model: `defineAction` throws for an action's label or a field's label that isn't a well-formed name, so no App Intent, button, App Action, AppFunction, web form or tool is generated from one.
- Agent-composed UI: `validateTree` reports each malformed name in a composed tree, with its path: a node's `@label`, which must include the words the node shows; a control's label or a picture's description when no `@label` names it; and each option of a Select. The A2UI adapter's `validateMessages` checks the tree each surface resolves to, so a label bound to the data model is checked with the value it has, and `loadCatalog` refuses a catalog whose action or field has a malformed label. The MCP Apps adapter validates with `validateTree`.
- Chat cards: `approvalCard` refuses an action whose label isn't a well-formed name, and `choiceCard` an option whose label isn't one, since each becomes a button.
- Component specs: `checkSpec` checks every name a conformance case's agent reads. A control's name must be there; a group or words may go unnamed, but a name a case gives is well formed, and the top name includes the words of the case's `label`, `title` or `text`.

## Kits

Each kit checks the rule where its language lets it, with a copy of the rule that passes the cases:

- A control can't be built without a name: the name is a required parameter of its initializer or constructor, not an optional one, in Swift, C# and Kotlin.
- A name that breaks the rule fails when the control is built or rendered in a debug build and in the kit's tests, with the rule's message, and the kit's own components and gallery pass.
- On web, Ouro check reports a rendered control whose name breaks the rule.

Apple checks it. `OuroAccessibleName`, Apple's Swift port of the rule, passes every case ([AccessibleNameTests.swift](https://github.com/ourostack/ouro-ui-apple/blob/32c69975d9caeb459f01c901a9168732a7694954/Tests/OuroHXTests/AccessibleNameTests.swift)). Every OuroHX control checks its names where it is built, and a debug build stops on a bad one with the rule's message ([ComponentNameTests.swift](https://github.com/ourostack/ouro-ui-apple/blob/32c69975d9caeb459f01c901a9168732a7694954/Tests/OuroHXTests/ComponentNameTests.swift)). A button that shows only an icon takes its name as a required parameter, `OuroButton(name:)`, and OuroA2UI refuses a malformed name in a tree, a stream or a catalog ([ourostack/ouro-ui-apple#324](https://github.com/ourostack/ouro-ui-apple/pull/324)).

Web is [ourostack/ouro-ui#6186](https://github.com/ourostack/ouro-ui/issues/6186), Windows [ourostack/ouro-ui-windows#95](https://github.com/ourostack/ouro-ui-windows/issues/95) and Android [ourostack/ouro-ui-android#102](https://github.com/ourostack/ouro-ui-android/issues/102). Each kit names its check in the claim's `checks` once its tests prove it.
