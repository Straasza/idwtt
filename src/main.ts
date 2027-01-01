import { createGameContent } from "./content/index.ts";
import { GameEngine } from "./engine/engine.ts";
import { GameApp } from "./ui/app.ts";

function boot(): void {
  const content = createGameContent();
  const engine = new GameEngine(content);
  const app = new GameApp(engine);
  app.start();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
