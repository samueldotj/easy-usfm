/**
 * The editor, mounted inside another application's page.
 *
 * BibleCompose opens a book in its own window by calling `mountEditor` on an
 * element of its page (BibleCompose ADR-008). Everything easy-usfm does
 * natively is the same plugin its own window uses, registered by
 * BibleCompose with the book attached to that window; this is the interface
 * half.
 *
 * # In a shadow root
 *
 * The interface's style sheet is written for a page of its own: `:root`,
 * `html` and `body` rules, a universal box-sizing reset, a theme on `<html>`.
 * Loaded into the host's page any of those would restyle it, and the host's
 * rules would restyle this. A shadow root keeps both sides to themselves: the
 * sheets below are adopted into it with their root selectors rewritten to
 * `:host`, the components' own styles are injected into it by Svelte
 * (`css: "injected"` in `vite.embed.config.ts`), and CodeMirror mounts its
 * styles on whatever root its editor lives in.
 *
 * # One book at a time
 *
 * The interface's state — the document, the engine, the layout — lives in
 * modules, one copy per page. So a host mounts one editor, and closes it
 * (`close`, which asks about unsaved work) before mounting the next.
 */

import { mount, unmount } from "svelte";

import appCss from "./app.css?inline";
import codemirrorCss from "./styles/codemirror.css?inline";
import printCss from "./styles/print.css?inline";
import { forShadowRoot, setEmbedding } from "./lib/host";

/** What the host learns as the editor works. */
export interface EditorState {
  /** The file name and the unsaved marker, as easy-usfm's title bar has it. */
  title: string;
  /** Whether there is work that has not been saved. */
  dirty: boolean;
}

export interface MountOptions {
  /** Told whenever the title or the unsaved state changes. */
  onstate?: (state: EditorState) => void;
}

/** A mounted editor. */
export interface EditorHandle {
  /**
   * Asks to close, and closes if the answer is yes.
   *
   * Asks only if there is unsaved work. `false` means the person chose to keep
   * working: the editor is still mounted and nothing has changed.
   */
  close(): Promise<boolean>;
}

let mounted: { host: HTMLElement; app: Record<string, unknown> } | null = null;

function sheet(css: string): CSSStyleSheet {
  const made = new CSSStyleSheet();
  made.replaceSync(forShadowRoot(css));
  return made;
}

/**
 * Mounts the editor on `host` and opens the book the native side attached
 * to this window.
 *
 * Which book is not an argument: the host's Rust has already attached it
 * (`tauri_plugin_easy_usfm::attach`), and the shell opens only that one, so
 * a path sent from here could not be anything else anyway.
 */
export async function mountEditor(
  host: HTMLElement,
  options: MountOptions = {},
): Promise<EditorHandle> {
  if (mounted) {
    throw new Error("an editor is already mounted: close it before mounting another");
  }

  const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  root.replaceChildren();
  root.adoptedStyleSheets = [sheet(appCss), sheet(codemirrorCss), sheet(printCss)];
  const target = document.createElement("div");
  target.id = "app";
  root.append(target);

  // Before anything that asks where it is lives is loaded: the theme puts
  // itself on the root element as its module is evaluated, and on the host's
  // `<html>` it would be restyling the host.
  setEmbedding({ host, root, onstate: options.onstate });

  const [{ default: App }, { theme }, { readProfile }] = await Promise.all([
    import("./App.svelte"),
    import("./lib/theme.svelte"),
    import("./lib/shell"),
  ]);
  // Again, for a second book in the same page: the module was evaluated for
  // the first one's host.
  theme.apply();
  // Before the first render, so the in-page menu never offers a New that the
  // shell would refuse.
  await readProfile();

  const app = mount(App, { target }) as Record<string, unknown>;
  mounted = { host, app };

  return {
    async close(): Promise<boolean> {
      const request = app["requestClose"] as (() => Promise<boolean>) | undefined;
      if (request && !(await request())) return false;
      await unmount(app);
      root.replaceChildren();
      setEmbedding(null);
      mounted = null;
      return true;
    },
  };
}
