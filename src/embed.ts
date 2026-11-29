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
  /**
   * The host puts the editor's commands in a native menu of its own
   * (`commands()`, `run()`). The in-page menu bar is then not shown, and the
   * editor's own shortcuts stand down: the menu's accelerators run them, as
   * they do under easy-usfm's own native menu, and handling both would run
   * every command twice.
   */
  hostMenu?: boolean;
}

/** One of the editor's commands, for a host's menu. */
export interface EditorCommand {
  /** What `run` takes. */
  id: string;
  /** The menu it belongs in: File, Edit, Insert, Go to, View or Help. */
  category: string;
  label: string;
  /** The shortcut, written as the palette shows it: `Ctrl Shift S`, `F8`. */
  keys?: string;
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
  /**
   * Every command this editor offers, in menu order. Without New, Open and
   * Print when the host opened it on one book (`offered`), so a host's menu
   * shows only what would run.
   */
  commands(): EditorCommand[];
  /** Runs one, by its id. */
  run(id: string): Promise<void>;
}

/**
 * Commands the native menu has and the palette does not, because they are
 * keys rather than things anyone searches for. A host's menu is the only
 * place their shortcuts can live once the editor's own handler stands down.
 */
const MENU_ONLY: readonly EditorCommand[] = [
  { id: "find-next", category: "Edit", label: "Find Next", keys: "F3" },
  { id: "find-previous", category: "Edit", label: "Find Previous", keys: "Shift F3" },
  { id: "cycle-pane", category: "Go to", label: "Cycle Pane Focus", keys: "F6" },
  { id: "palette", category: "View", label: "Command Palette…", keys: "Ctrl K" },
];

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
  setEmbedding({ host, root, onstate: options.onstate, hostMenu: options.hostMenu });

  const [{ default: App }, { theme }, { readProfile, offered }, { PALETTE }] = await Promise.all([
    import("./App.svelte"),
    import("./lib/theme.svelte"),
    import("./lib/shell"),
    import("./lib/commands"),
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
    commands(): EditorCommand[] {
      return [...PALETTE, ...MENU_ONLY]
        .filter((command) => offered(command.id))
        .map(({ id, category, label, keys }) => ({ id, category, label, keys }));
    },
    async run(id: string): Promise<void> {
      const runCommand = app["runCommand"] as ((id: string) => Promise<void>) | undefined;
      await runCommand?.(id);
    },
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
