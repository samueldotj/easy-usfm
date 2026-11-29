import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import { forShadowRoot } from "./host";

describe("forShadowRoot", () => {
  it("turns root and theme selectors into host selectors", () => {
    expect(forShadowRoot(':root { --a: 1; }\n:root[data-theme="dark"] { --a: 2; }')).toBe(
      ':host { --a: 1; }\n:host([data-theme="dark"]) { --a: 2; }',
    );
  });

  // What a production build hands over: minified, with the quotes gone.
  it("rewrites a minified theme selector too", () => {
    expect(forShadowRoot(":root{--a:1}:root[data-theme=dark]{--a:2}html,body{margin:0}")).toBe(
      ':host{--a:1}:host([data-theme="dark"]){--a:2}:host{margin:0}',
    );
  });

  it("says of the host what was said of the page", () => {
    expect(forShadowRoot("html,\nbody {\n  margin: 0;\n}\n\nbody {\n  color: red;\n}")).toBe(
      ":host {\n  margin: 0;\n}\n\n:host {\n  color: red;\n}",
    );
  });

  it("leaves selectors that only name the interface's own elements alone", () => {
    const css = ".cm-editor .body-text { color: red; }\n#app { block-size: 100%; }";
    expect(forShadowRoot(css)).toBe(css);
  });

  // The real sheet, so a rule added to it in a shape this does not know is
  // caught here rather than as a restyled host page.
  it("leaves no page-level selector in the application's sheet", () => {
    const css = forShadowRoot(readFileSync(new URL("../app.css", import.meta.url), "utf8"));
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(rules).not.toMatch(/:root\b/);
    expect(rules).not.toMatch(/(^|[\s,{};])(html|body)\s*[,{]/);
  });
});
