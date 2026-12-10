import { expect, test } from "bun:test";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "../src/build.ts";

test("building a page rejects a diagram that LuaLaTeX cannot typeset", async () => {
  const root = await mkdtemp(join(tmpdir(), "ssg-broken-diagram-"));
  try {
    const contentDir = join(root, "content");
    await mkdir(contentDir);
    await copyFile(
      join(import.meta.dir, "fixtures/site/tikzcd/content/_site.toml"),
      join(contentDir, "_site.toml"),
    );
    await writeFile(
      join(contentDir, "index.md"),
      [
        "---",
        "title: Diagram",
        "site:",
        "  page: true",
        "  schema: page.v1",
        "---",
        "",
        "\\begin{tikzcd}",
        "A \\arrow[r] & \\undefinedDiagramLabel",
        "\\end{tikzcd}",
        "",
      ].join("\n"),
    );
    const outDir = join(root, "dist");
    const result = build({ contentDir, pandocDir: join(import.meta.dir, "../pandoc"), outDir });
    await expect(result).rejects.toThrow(/undefinedDiagramLabel/);
    expect(await Bun.file(join(outDir, "index.html")).exists()).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30000);
