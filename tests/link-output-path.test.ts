import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkLinks } from "../src/site/links.ts";

test("broken link paths are site-relative when the output directory needs URL escaping", async () => {
  const dir = await mkdtemp(join(tmpdir(), "site build #1% é-"));
  try {
    await writeFile(join(dir, "index.html"), '<a href="/missing.html">missing</a>');
    expect(await checkLinks(dir)).toEqual([{ sourcePage: "index.html", target: "/missing.html" }]);
  } finally {
    await rm(dir, { force: true, recursive: true });
  }
});
