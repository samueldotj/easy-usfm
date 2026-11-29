/**
 * Where the interface lives: its own page, or a part of someone else's.
 *
 * The editor is a whole page in easy-usfm's own window and in the browser.
 * BibleCompose mounts it inside its own window instead (`src/embed.ts`),
 * inside a shadow root on an element of BibleCompose's page. The two style
 * sheets then cannot touch each other, but anything here that reaches for
 * "the document" would reach for BibleCompose's.
 *
 * So the few places that do go through this module: where root-level
 * properties are put (`rootElement`), where the interface's own elements are
 * looked for (`scope`), and what has focus (`activeElement`). Each answers
 * for the whole page when nothing is embedded, which is every case but one.
 */

/** What a host told `mountEditor`. */
export interface Embedding {
  /** The element in the host's page the editor was mounted on. */
  host: HTMLElement;
  /** The shadow root on it that the interface renders into. */
  root: ShadowRoot;
  /** Told whenever the title or the unsaved state changes. */
  onstate?: (state: { title: string; dirty: boolean }) => void;
  /**
   * The host shows the editor's commands in a native menu of its own
   * (`commands()` and `run()` on the handle), so the in-page menu bar stands
   * down, and so do the editor's own shortcuts — the menu's accelerators are
   * the ones that run, exactly as under easy-usfm's own native menu.
   */
  hostMenu?: boolean;
}

let current: Embedding | null = null;

/** Records the embedding before anything that asks about it is loaded. */
export function setEmbedding(embedding: Embedding | null): void {
  current = embedding;
}

/** The embedding, when another application is hosting the interface. */
export function embedding(): Embedding | null {
  return current;
}

/** Whether another application's page is hosting the interface. */
export function isEmbedded(): boolean {
  return current !== null;
}

/** Whether the host carries the editor's commands in a native menu. */
export function hostHasMenu(): boolean {
  return current?.hostMenu === true;
}

/**
 * Where the theme, the zoom level and the line height are set.
 *
 * `<html>` on a page of our own. The host element when embedded: custom
 * properties set there are inherited by everything in the shadow root, and
 * the style sheet's `:host` rules match it.
 */
export function rootElement(): HTMLElement {
  return current?.host ?? document.documentElement;
}

/** Where the interface's own elements are found. */
export function scope(): Document | ShadowRoot {
  return current?.root ?? document;
}

/** What has focus, inside the interface when it is embedded. */
export function activeElement(): Element | null {
  return current ? current.root.activeElement : document.activeElement;
}

/** Whether an event happened inside the interface. */
export function inside(event: Event): boolean {
  return current ? event.composedPath().includes(current.host) : true;
}

/**
 * Rewrites the page-level selectors of a sheet written for a page of its own
 * so that they match the shadow host instead.
 *
 * `:root` is `:host`, a theme on the root is a theme on the host, and what
 * was said of `html` and `body` is said of the element the editor fills.
 * Everything else is left as it is: inside a shadow root it can only match
 * the interface's own elements.
 */
export function forShadowRoot(css: string): string {
  return css
    // Quoted or not: a production build's minifier drops the quotes, and a
    // theme rule left as `:host[data-theme=dark]` matches nothing at all.
    .replace(/:root\[data-theme=(["']?)([a-z-]+)\1\]/g, ':host([data-theme="$2"])')
    .replace(/:root\b/g, ":host")
    .replace(/(^|[\s,{};])html,\s*body(\s*\{)/g, "$1:host$2")
    .replace(/(^|[\s{};])body(\s*\{)/g, "$1:host$2");
}
