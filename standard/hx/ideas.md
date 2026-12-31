# Ouro HX: "Got an idea?"

The idea board is a screen any app can put in, where the people who use the app say what they'd like it to do, see what came of it, and say "I want this" to somebody else's idea. Each kit draws it natively. What they share is here: how the board reads its page of ideas, and every word it says. The rule is [`src/ideas.mts`](../../src/ideas.mts), its words and cases are [`ideas.cases.json`](ideas.cases.json), and the decision is [here](../../docs/decisions/2026-12-31-idea-board.md).

## What an app gives it

An app gives the board its name and a few calls to the app's own service: get the page, send an idea, answer a question about one, change its words, take one down, take everything back, want one, report one, and say what the person has seen. It can also give the address or bytes of a drawing by its name. A kit never takes a picture from the page of ideas itself, so nothing on the page can make the board call somewhere else: without that call, a drawing's words show in its place. The board stores nothing and calls nothing else. An app that gives none of this has no board: its row doesn't show, and no request is made.

The first reply to a call can be lost, so the app's service makes each one safe to run twice:

- **A send with an id it already has** gives back that idea, and makes no second one.
- **A take-down of an idea that hasn't arrived** succeeds, and the idea stays down if it arrives later. Otherwise a slow send could bring back a picture the person took off.
- **New words for an idea that hasn't arrived** are refused, and so is that idea if it arrives later. The board then sends the words as a new idea, and a slow first send can't turn up beside them. Only the service can tell a late idea from one whose words can't change any more. An answer of any other kind would leave the board trying the same change for good.
- **An idea's words come back as they were sent**, until the person changes them. The board knows by them whether a change that lost its reply has arrived.
- **A refusal is told apart from a call that failed.** After a refusal the board knows the service said no. After anything else it treats the call as one that may have arrived.

## The screens

- **The row**, where the app's settings or menu are, says "Got an idea?". When there is news it says what, such as "There's an answer". It has a dot only while something the person sent or wanted has news they haven't seen, so when a question they saw and left is all there is, it is still named, without the dot. Pressing it goes back to words they were changing, or else to the question it names, or else to the place of the finished idea it names, when the app can go there. Otherwise it opens the board where the news it names is on screen, or at the top when there is none. Nothing opens until the person presses.
- **The board** starts with a paper to write on. Under it are the person's own ideas with what came of each, then what is new, what is being built, and other people's ideas. There are no tabs and no filters.
- **The question** comes when the app isn't sure it understood: "Is this what you meant?", with the drawing or line it has in mind. The answers stay in one place while the drawing loads, so nobody presses the wrong one. A person says yes, changes their words, or leaves it. Once a new page says the idea is no longer a question, it can't be answered again.
- **The spot** is the place in the app where something new went in. Somebody taken there for their own idea, or one they wanted, is told so. Anybody else gets one line, "New: {name}", which counts as seen when it shows and stays until they leave.

## The rules

What it says:

- **It speaks as the app.** No screen names an agent, and there is no chat.
- **It says who sees an idea before Send**, and names each company whose AI reads it. A list of readers on the page comes before what the app said, and an empty list means none.
- **The app's own answer comes first.** A fixed sentence stands in only where the app gave none. The one exception is an idea that is in a newer version than the one that is open: the board then says how to get it, whatever the answer was.
- **A count shows only to somebody who wants the idea too**, and it never says nobody else does.
- **A no shows only to whoever sent the idea or wanted it**, with its reason in the row. Any other note on somebody else's idea shows only once that idea is opened.
- **An idea with nothing left to say** (its sender took the words back) is called "An idea".

What it shows:

- **An idea is in one place on the board.** A part with more than twelve ideas is cut to the first twelve, plus any the person wants or that has news.
- **Writing finds the rest.** Once the words on the paper match any idea in a cut list, the parts with other people's ideas show only the matches. Capitals and accents don't matter. The board searches only the ideas on its page, so an app with more than its page holds puts the ones worth finding there. Apple's kit can also ask the service to search, which isn't part of this rule.
- **News is one thing at a time**, in this order: a question for them they haven't seen, an idea of theirs that is in, one they wanted that is in, any other answer, other news on one they wanted, and last a question they saw and left. That one gives way, or leaving it would hide every later answer.

What it does with a page:

- **A page from a newer service is read for what this version knows.** A missing or null field takes its default. A field it doesn't know is dropped, so a sender's name never reaches a screen or an agent. An idea with an unknown state, or a field of the wrong kind, is left out, never guessed at. A drawing, a new thing or a list of readers that can't be read is left out by itself. A page whose `open`, `yours` or `others` is of the wrong kind is no page. The board says it didn't load and offers to try again, unless it already has a page, which it then keeps showing.
- **What the person has seen is told in the state the service sent**, not the one the board shows for it. An idea's news is told once the idea has been on screen, whether or not the person wanted it. A question's is told once the question itself has been on screen, with its drawing or the words in its place; its row on the board isn't enough. News further down the board than they went stays news, and so does news a search is hiding.

What the buttons do:

- **While sending is shut**, a line takes the empty paper's place, and the rest of the board stays. A paper with something on it stays too, under that line, with Send off, until the person clears it and leaves it. An empty paper stays while the person is on it, whether they cleared it or the page showed that what was on it arrived, so it's never taken from under them. New words for an idea already sent can still go.
- **A send that fails keeps the words and the picture**, and sending again is still one idea. The first may have arrived without its reply, so the same words and picture go again with the same id, new words change that idea, and a new or removed picture takes it down and sends another. When the service refuses to change it or take it down, the words go as a new idea. Once the page shows that the first arrived, whatever its words are there, the paper lets go of it, and the line that said the send failed goes: the same words and picture come off the paper, and anything else on it is an idea of its own. A refusal's reason stays, since it's about the words on the paper now. An idea the person can see is never replaced by what they write next. An agent's send with no answer keeps its id for the same words, too, until the page shows that idea; sending the same words then changes nothing, whatever that idea's words are by now. Once a change to that idea or its take-down has gone through, the same words are a new idea. One that was refused leaves things as they were, and so does one with no answer until the page shows it. One the service refused gets a new id the next time. When a page showed that idea once and the service now refuses it, it was taken down somewhere else, so the same words go again at once with a new id. The same words sent again while the first are still on their way are the same send, until that idea is taken down or changed.
- **Changing words** gives them a paper of their own. Whatever was being written waits, with its picture, and comes back when the person is done. If the service refuses the new words, they stay on the paper with the reason, ready to send as a new idea, and the other paper comes back once they are sent, or cleared and left. A paper that is empty, because the person cleared it or because what was on it turned out to have arrived, stays empty while the person is still on it, on a shut board too. So what they type next never joins other words. Each paper keeps what is its own while it waits: its picture, even one that is still opening, the reason its words were refused, and a send that had no answer, so the refused words never replace it.
- **"I want this" is offered** on an idea and on one being built, not on one that is in or was turned down.
- **"Report this" is offered** only where the service allows it, and never on the person's own ideas.
- **"Take back my ideas" is offered** only to somebody who has sent something. It also takes back what they said they want, says so, and asks once, in place, with no popup. No idea is sent while that is going through.
- **A button that repeats down the list is named after its idea** for a screen reader and for an agent, such as "I want this: a shopping list". When the idea can't be read aloud in one line, or holds a [machine's id](machine-ids.md), the button keeps its own title.

## Words

`words` in the cases file holds every fixed sentence. A name in braces is filled in: `{app}` is the app's name, `{company}` a company whose AI reads ideas, `{companies}` several of them ("Cloudflare's and Anthropic's", and "A's, B's, and C's" for three), `{device}` what the person holds, `{count}` how many others want an idea ("1,200"), `{name}` what the new thing is called, and `{words}` the idea's own words on one line. "Tell me on my phone" is for a phone, and "Tell me on this {device}" for anything else. "Loading ideas", "Expanded" and "Collapsed" are spoken, for a kit whose platform doesn't say that itself. A kit's own copy of a sentence matches it exactly, apart from that.

## Cases and release

Each case has `why`, `do`, `with` and `expect`. `do` is one of:

| `do` | What is worked out |
| --- | --- |
| `read` | what the board takes from a page its app gives it, or `refused` when it is no page |
| `before-send` | the line that says who sees an idea |
| `came-back` | the line under one of the person's own ideas |
| `status` | the line under somebody else's |
| `name` | a repeated button's full name |
| `news` | what the row says, and the id of the idea it asks about or that has arrived |
| `sections` | which ideas are in which part of the board, by id |

A null means the board says nothing there. The expected results are written by hand from the rules above, not taken from the rule's output. `version` changes when a word or a case does.

`pnpm tokens` checks the cases against the rule and builds `dist/hx/ouro-ideas.mts` and `dist/hx/ideas.cases.json`; a release offers both as downloads. The module imports nothing. Each kit vendors or ports it and passes the same cases. The cases cover words, order and what is shown. The rules above about what the buttons do are each kit's own to test on its screen.
