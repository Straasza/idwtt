import { createGameContent } from "./content/index.ts";
import { GameEngine } from "./engine/engine.ts";
import { GameApp } from "./ui/app.ts";
import { mountDevBar } from "./ui/devBar.ts";

/**
 * Private/local development entrypoint (`deno task build:dev` / `deno task watch`).
 * Mounts the distinct DEV testing toolbar and exposes `window.__game` for DevTools.
 * Never used by production `deno task build` or public GitHub Pages deploys.
 */
function bootDev(): void {
  const content = createGameContent();
  const engine = new GameEngine(content);
  const app = new GameApp(engine, { mountDevBar });
  app.start();

  (globalThis as unknown as { __game?: GameEngine }).__game = engine;
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootDev);
} else {
  bootDev();
}
