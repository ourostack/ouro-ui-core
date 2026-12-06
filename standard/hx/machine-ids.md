# No machine ids in anything a person sees

Ari, verbatim: "no human-facing hex-ids, ever!!!!! no human will ever know what to do with that information. we are not machines ;)"

The rule holds on every platform and for every kit, Ouro HX and the apps built on it.

## The rule

Anything a person reads or hears shows no machine id: a commit hash or other hex run, a GUID or UUID, an opaque record or session id, a base64-like token. That covers visible text, titles, accessible names (`aria-label` on web, the accessibility label on Apple, `AutomationProperties.Name` on Windows, `contentDescription` on Android), image descriptions, placeholders, error messages and docs written for people.

A person is shown a name, a title, a time or plain words. When the thing has no name, say what it is ("the call you started this morning"), never its id.

## No exemptions

A monospace font does not make an id fit for a person, and neither does a label such as "commit" or "ID", or a link's text. The id belongs in code, in a log, or behind a developer's copy action that a person never meets by accident. Code the person asked to read (a code block) is not an id shown to them.

## How it is checked

Ouro HX for web gates it: Ouro check's `machine-id` rule fails a page that shows a GUID, a hex run of 7 or more characters with a letter and a digit, or a base64-like token of 20 or more characters, in text, a title, an aria-label, an alt or a placeholder. A page that teaches what an id looks like marks that element with `data-ouro-allow="machine-id"` and a reason. Other kits meet the same rule with their own check, and name it in their repository's AGENTS.md.
