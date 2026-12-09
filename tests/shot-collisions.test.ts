import { expect, test } from "bun:test";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { screenshotSite } from "../src/shots.ts";
import type { Manifest } from "../src/types.ts";

test("screenshots keep distinct files when route names flatten to the same basename", async () => {
  const urls = ["/index/", "/a/b/", "/a-b-2/", "/a-b/", "/"];
  const manifest: Manifest = {
    schemaVersion: 2,
    routes: urls.map((url) => ({
      source: url === "/" ? "index.md" : url.slice(1, -1) + ".md",
      output: url === "/" ? "index.html" : url.slice(1) + "index.html",
      url,
      type: "page",
      schema: "page.v1",
    })),
    passthrough: [],
    generated: [],
  };
  const outDir = await mkdtemp(join(tmpdir(), "shot-collisions-"));
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      return new Response('<main style="font-size:80px">' + new URL(request.url).pathname + "</main>", {
        headers: { "Content-Type": "text/html" },
      });
    },
  });
  try {
    const results = await screenshotSite({
      baseUrl: "http://127.0.0.1:" + server.port,
      manifest,
      outDir,
      timeoutMs: 20000,
    });
    expect(Object.fromEntries(results.map(({ url, file }) => [url, file]))).toEqual({
      "/": join(outDir, "index.png"),
      "/index/": join(outDir, "index-2.png"),
      "/a-b/": join(outDir, "a-b.png"),
      "/a-b-2/": join(outDir, "a-b-2.png"),
      "/a/b/": join(outDir, "a-b-3.png"),
    });
    expect((await readdir(outDir)).length).toBe(urls.length);
    const images = await Promise.all(results.map(({ file }) => readFile(file)));
    expect(new Set(images.map((image) => Bun.hash(image))).size).toBe(urls.length);
  } finally {
    server.stop(true);
    await rm(outDir, { recursive: true, force: true });
  }
}, 60000);
