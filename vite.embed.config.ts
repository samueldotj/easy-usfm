import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

/**
 * The editor as a module another page mounts (`src/embed.ts`).
 *
 * Not library mode: that inlines every asset as base64, and the engine's
 * WebAssembly fetched from a `data:` URL is refused by a `connect-src 'self'`
 * policy — which is the policy both hosts have. An ordinary build with the
 * module as its input emits the worker and the WebAssembly as files beside it
 * and finds them relative to `import.meta.url`, so the folder can be served
 * from anywhere.
 *
 * The components' styles are injected rather than collected into a file,
 * because Svelte injects them into the root node of the element a component
 * is mounted in — the shadow root, here — and a separate file would have to be
 * found and adopted by hand.
 */
export default defineConfig({
  plugins: [svelte({ compilerOptions: { css: "injected" } })],
  base: "./",
  // The favicon and the web manifest are the standalone page's, not a module's.
  publicDir: false,
  clearScreen: false,
  envPrefix: ["VITE_", "TAURI_"],
  build: {
    outDir: "dist-embed",
    emptyOutDir: true,
    target: "es2022",
    sourcemap: false,
    rolldownOptions: {
      input: { "easy-usfm": "src/embed.ts" },
      preserveEntrySignatures: "strict",
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
      },
    },
  },
  worker: { format: "es" },
});
