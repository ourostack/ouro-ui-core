# Ouro HX: "Got an idea?"

The idea board is a screen any app can put in, where the people who use the app say what they'd like it to do, see what came of it, and say "I want this" to somebody else's idea. Each kit draws it natively. What they share is here: how the board reads its page of ideas, and every word it says. The rule is [`src/ideas.mts`](../../src/ideas.mts), its words and cases are [`ideas.cases.json`](ideas.cases.json), and the decision is [here](../../docs/decisions/2026-12-31-idea-board.md).

## What an app gives it

The board keeps nothing and sends nothing by itself. An app gives it its name and a few calls to the app's own service: get the page, send an idea, answer a question about one, change its words, take one down, take everything back, want one, report one, and say what the person has seen. An app that gives none of them has no board: its row doesn't show and nothing leaves the app.

## The screens

- **The row**, where the app's settings or menu are, says "Got an idea?". When there is news it says what, such as "There's an answer", with a dot.
- **The board** starts with a paper to write on. Under it are the person's own ideas with what came of each, then what is new, what is being built, and other people's ideas. There are no tabs and no filters: in a long list, what somebody writes also finds the ideas like it.
- **The question** comes when the app isn't sure it understood: "Is this what you meant?", with the drawing or line it has in mind. A person says yes, changes their words, or leaves it.
- **The spot** is the place in the app where something new went in. It says "New" there until the person has seen it.

## The rules

- **It speaks as the app.** No screen names an agent, and there is no chat.
- **It says who sees an idea before Send**, and names each company whose AI reads it.
- **The app's own answer comes first.** A fixed sentence stands in only where the app gave none.
- **A count shows only to somebody who wants the idea too**, and it never says nobody else does.
- **A no shows only to whoever sent the idea or wanted it.**
- **An idea is in one place on the board**, and nothing the person sent, wanted or hasn't seen is cut from a long list.
- **A page from a newer service is read for what this version knows.** An idea in a state it doesn't know is left out, never guessed at.
- **A button that repeats down the list is named after its idea** for a screen reader and for an agent, such as "I want this: a shopping list".

## Words

`words` in the cases file holds every fixed sentence. A name in braces is filled in: `{app}` is the app's name, `{company}` a company whose AI reads ideas, `{device}` what the person holds, `{count}` how many others want an idea, `{name}` what the new thing is called, and `{words}` the idea's own words on one line. A kit's own copy of a sentence matches it exactly, apart from that.

## Cases and release

Each case has `why`, `do`, `with` and `expect`. `do` is one of:

| `do` | What is worked out |
| --- | --- |
| `read` | what the board takes from a page its app gives it |
| `before-send` | the line that says who sees an idea |
| `came-back` | the line under one of the person's own ideas |
| `status` | the line under somebody else's |
| `name` | a repeated button's full name |
| `news` | what the row says |
| `sections` | which ideas are in which part of the board, by id |

A null means the board says nothing there. The expected results are written by hand from the rules above, not taken from the rule's output. `version` changes when a word or a case does.

`pnpm tokens` checks the cases against the rule and publishes `dist/hx/ouro-ideas.mts` and `dist/hx/ideas.cases.json`. The module imports nothing. Each kit vendors or ports it and passes the same cases.
