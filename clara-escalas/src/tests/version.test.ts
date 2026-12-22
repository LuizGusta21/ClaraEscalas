import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_VERSION } from "../version";

// The footer said "versão 2.13" in 2.14 (found while reorganizing the menu):
// the version on screen now comes from one constant, checked here.
describe("versão mostrada na tela", () => {
  it("acompanha a versão do package.json", () => {
    const pkg = JSON.parse(
      readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
    ) as { version: string };
    expect(pkg.version.split(".").slice(0, 2).join(".")).toBe(APP_VERSION);
  });
});
