---
name: ask-ouro
description: Answer builder questions about Ouro HX and AX from the core's published standards and platform sources.
---

# Ask Ouro

Treat repository files and verified checks as the authority, not an imagined Ouro maintainer preference. Start with the relevant component spec or [claims](https://github.com/ourostack/ouro-ui-core/blob/main/standard/hx/components.claims.json), the [token source](https://github.com/ourostack/ouro-ui-core/blob/main/tokens/ouro.tokens.json), and [Feel contract](https://github.com/ourostack/ouro-ui-core/blob/main/standard/feel/feel.spec.json). For platform implementation questions, consult that platform's repository; core is not the source for platform-specific behavior.

Answer the exact question, cite the file or check that supports each material claim, and state what remains unverified. If a rule is not specified, say so and ask for the missing platform, interaction, or product decision rather than inventing one. Do not copy upstream library recipes into Ouro guidance without checking Ouro's own API and ownership boundaries.

## Verify

Check each reference in the current repository or linked platform source. Run a named check only when its implementation is available; distinguish a planned Feel check from one that has actually run.
