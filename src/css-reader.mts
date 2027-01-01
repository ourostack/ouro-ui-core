// Reads the custom property declarations out of one of web's token stylesheets, line by line,
// and says which colour mode each belongs to. The stylesheets are formatted one declaration per
// line, which the importer checks before it trusts this reader.

export type Mode = "light" | "dark" | "both";

/**
 * A rule that applies a token to elements (`@layer base { selector { --x: var(--token) } }`, or the same under
 * `@supports`, such as web's squircle fallback, or a Tailwind `@utility`, such as web's rounded-full): not a token, kept as written.
 */
const RULE = "rule";

export interface Declaration {
  line: number;
  indent: string;
  name: string;
  value: string;
  comment: string | undefined;
  mode: Mode;
}

const DECLARATION = /^(\s*)(--[\w-]+): (.*?);(?: \/\* (.*) \*\/)?$/;

function modeOf(stack: string[]): Mode | typeof RULE | null {
  const selector = stack.at(-1);
  // A `:root` rule under `@supports` overrides a token where the engine lacks a feature (web's --ouro-corner-fallback: 0.7); the token's own value is the one outside it.
  if (stack.length === 2 && stack[0]!.startsWith("@supports ") && selector === ":root") return RULE;
  // A bare `:root` in the base layer sizes things for the screen it is on (web's --ouro-sf rounds a stroke to a device pixel at each density), not a token. Web's tokens there are under `:root, .dark`.
  if (stack.length > 1 && stack[0] === "@layer base" && selector === ":root") return RULE;
  if (selector === "@theme inline" || selector === ":root, .dark") return "both";
  if (selector === ":root") return "light";
  if (selector === ".dark") return "dark";
  if (selector === ":root:where(:not(.light, .dark))" && stack.at(-2) === "@media (prefers-color-scheme: dark)") return "dark";
  if (stack.length === 2 && (stack[0] === "@layer base" || stack[0]!.startsWith("@supports "))) return RULE;
  if (stack.length === 1 && stack[0]!.startsWith("@utility ")) return RULE;
  if (stack.length === 2 && stack[0]!.startsWith("@utility ") && selector!.startsWith("@media ")) return RULE;
  // Keyframe declarations set animated element values, not theme tokens.
  if (stack.at(-2)?.startsWith("@keyframes ")) return RULE;
  // A container style query (`@container style(--corner-shape: superellipse(1.05)) { [data-ouro-squircle] > [data-ouro-surface] { --ouro-sq-o: ... } }`, web v1.3.444) sets properties for the elements it matches, not tokens.
  if (stack.length === 2 && stack[0]!.startsWith("@container ")) return RULE;
  // One of Ouro's own classes in the static stylesheet (`.ouro-skip-link { --corner-shape: ... }`) sets a property for its elements, not a token.
  if (stack.length === 1 && stack[0]!.startsWith(".ouro-")) return RULE;
  // A rule scoped by the focus modality (`:root[data-ouro-modality="pointer"] .ouro-field-cue:focus-within { --ouro-bd: ... }`) sets a property for those elements, not a token.
  if (stack.length === 1 && stack[0]!.startsWith(':root[data-ouro-modality=')) return RULE;
  return null;
}

export function readDeclarations(css: string): { lines: string[]; declarations: Declaration[] } {
  const lines = css.split("\n");
  const stack: string[] = [];
  const declarations: Declaration[] = [];
  // Inside a comment that spans lines, a wrapped line can begin with a property's name (web's ouro-base.css at
  // v1.3.270: "--radius-* steps into an app's theme"), which is prose, not a declaration.
  let inComment = false;
  let inValue = false;
  lines.forEach((text, index) => {
    if (inComment) {
      inComment = !text.includes("*/");
      return;
    }
    if (text.trimStart().startsWith("/*")) {
      inComment = !text.includes("*/");
      return;
    }
    if (inValue) {
      if (/;\s*(?:\/\*.*\*\/\s*)?$/.test(text)) inValue = false;
      return;
    }
    const open = /^\s*(.*?)\s*\{\s*$/.exec(text);
    if (open && !text.trimStart().startsWith("--")) {
      stack.push(open[1]!);
      return;
    }
    if (/^\s*\}\s*$/.test(text)) {
      stack.pop();
      return;
    }
    if (/^\s*[\w-]+\s*:/.test(text) && !/^\s*--/.test(text)) {
      inValue = !/;\s*(?:\/\*.*\*\/\s*)?$/.test(text);
      return;
    }
    if (!/^\s*--/.test(text)) return;
    const m = DECLARATION.exec(text);
    if (!m) throw new Error(`line ${index + 1}: a custom property this reader cannot split: ${text}`);
    const mode = modeOf(stack);
    if (!mode) throw new Error(`line ${index + 1}: ${m[2]} sits in a block with no colour mode: ${stack.join(" > ")}`);
    if (mode === RULE) return;
    declarations.push({ line: index, indent: m[1]!, name: m[2]!, value: m[3]!, comment: m[4], mode });
  });
  return { lines, declarations };
}
