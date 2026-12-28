import { createGameContent } from "../src/content/index.ts";
import { verifyContentPack } from "../src/engine/verifier.ts";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

Deno.test("ContentPack passes static integrity verifier with zero errors", () => {
  const pack = createGameContent();
  const issues = verifyContentPack(pack);
  const errors = issues.filter((i) => i.severity === "error");
  assert(
    errors.length === 0,
    `ContentPack has verification errors:\n${errors.map((e) => `${e.path}: ${e.message}`).join("\n")}`,
  );
});
