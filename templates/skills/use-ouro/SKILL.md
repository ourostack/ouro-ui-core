---
name: use-ouro
description: Decide whether a shared Ouro HX component or contract fits a builder's task before choosing a platform implementation.
---

# Choose Ouro for the task

Read [Ouro UI core's repository map](https://github.com/ourostack/ouro-ui-core/blob/main/README.md) and the [HX component standard](https://github.com/ourostack/ouro-ui-core/tree/main/standard/hx).

1. Identify the user's task and platform. Check whether a shared component exists in the component claims and its spec describes the needed API, states and conformance behavior.
2. If the shared contract fits, prefer its published component and tokens in the platform kit rather than creating a parallel component or selecting a dependency by habit.
3. If there is no matching shared contract, do not claim that Ouro supports it. The platform repository owns its implementation and dependency choices; propose a core spec only when the component should have the same contract across platforms.
4. Explain the decision with links to the relevant claim/spec and name any unsupported platform, state or behavior. Do not infer platform support from a component name alone.

## Verify

Check the claims and spec together, and verify that the target platform implements the contract. Core's component admission rule requires both web and Apple tree views before a composed component joins; this is not evidence that every component exists on every stack.
