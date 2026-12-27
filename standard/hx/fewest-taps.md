# Ouro HX: as few taps as the job needs

The thing people open an app for takes as few taps as it can, and no screen on the way is there only to be tapped through. This holds on every platform.

Ari, 2026-12-26, about a page where everything was already filled in and most people only pressed Send: "we want to minimize clicks, no?" and "we want app super simple easy minimal clicks surprising and delightful :)"

Before you add a screen to that path, ask: **what would most people change here?** If the answer is nothing, it isn't a screen. It's a line on the one before.

## Rules

| Id | Rule |
| --- | --- |
| `FT-01` | Name the app's main job, and count the taps from opening the app to finishing it the way most people do. Count again when a change touches that path, and say the old number and the new one in the pull request. |
| `FT-02` | Question every screen on that path that can be passed with nothing changed on it: the choices are already made, the words are already written, and the only thing left to press is Next or Send. Put what it shows on the screen before, and let that screen's button finish the job. |
| `FT-03` | Taking the screen away takes away no choice. What people could change there stays within reach, beside what it changes, and what is about to happen (who gets it, what it says) shows before the tap that does it. |
| `FT-04` | The button that finishes says what it does, such as Send. Next on the screen before is a sign that there's a page to question. |

These screens are worth their tap, so leave them alone:

- one that needs a choice the app can't make for somebody, such as a seat or a name;
- one that shows what something costs before it's paid, or what will be lost before it's gone for good;
- one people came to read.

## Before you take a page away

Ask what it was quietly doing. The page Poopalz took out did two jobs nobody had listed ([what that taught](https://github.com/ourostack/ouro-ui/issues/7235)):

- **It caught stray taps.** With it gone, a second fast tap, or a tap that only stops something moving, must not send.
- **It hid the wait.** With it gone, the button itself has to show that the job is under way.

Then look at the screen that took its contents, at the largest text and with the keyboard up. What people are about to send mustn't change as they tap.

Fewer taps never means a page that closes or sends by itself: a page stays until somebody closes it or finishes it (`OA-05` in [things open and close when asked](opens-when-asked.md)). Nor does it mean one crowded screen: if moving something makes the screen before harder to understand, ask first whether anybody needs it at all.

## How a review uses it

A review shows what it found and the builder decides. It never fails a build.

- **A script can count the steps.** It can't tell which one to question: a payment page and a pointless page both let you straight through. So the question goes to a reader who sees the whole job in order: the screen the app opens on, before any tap, then one picture after each tap. A picture of each screen by itself doesn't show it either.
- **Web:** Ouro Feel's [critic](https://github.com/ourostack/ouro-ui/blob/main/feel/README.md#the-critic) asks it of a recording, or of a folder of pictures named by number (`1.png`, `2.png`).
- **Apple:** save each step as `Main job 1: …`, `Main job 2: …`, and the [review before a build goes out](https://github.com/ourostack/ouro-ui-apple/blob/main/docs/ouro-feel/taste-rubric.md) counts them and asks about each step between the first and the last. Asked about the first one too, a reader faulted a basket for being a basket, so question the opening screen yourself.
- **Windows and Android:** take the same numbered pictures of each step and give the folder to the same critic. From a checkout of [ouro-ui](https://github.com/ourostack/ouro-ui), run `node feel/critic/critic.mts <folder> --out <report folder> --note "<what the app is>"`. It asks a model through the Copilot CLI, so use made-up data.

## Prior art

Read on 2026-12-26.

- [Nielsen Norman Group: the 3-click rule](https://www.nngroup.com/articles/3-click-rule/): **borrow**. The rule "has not been supported by data in any published studies to date", so there's no limit here to stay under. The count shows what a change did, and the question is about each screen.
- [Nielsen Norman Group: confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/): **adopt**. "Use a confirmation dialog before committing to actions with serious consequences" and "Do not use confirmation dialogs for routine actions."
