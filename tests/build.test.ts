import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "../src/build.ts";
import { loadAppConfig, loadSiteConfig } from "../src/config.ts";
import { BuildError } from "../src/errors.ts";

const FIXTURES = join(import.meta.dir, "fixtures", "site");
const PANDOC_DIR = join(import.meta.dir, "..", "pandoc");

const DEMO_CONTENT = join(FIXTURES, "demo", "content");
const BAD_SCHEMA_CONTENT = join(FIXTURES, "bad-schema", "content");
const BLOG_TOC_CONTENT = join(FIXTURES, "blog-toc", "content");

function freshOutDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "ssg-out-"));
}

describe("O4 + O5: demo build content-mirror fidelity and rendering", () => {
  let outDir: string;

  beforeAll(async () => {
    outDir = await freshOutDir();
    await build({
      contentDir: DEMO_CONTENT,
      pandocDir: PANDOC_DIR,
      outDir,
    });
  }, 30000);

  afterAll(async () => {
    await rm(outDir, { recursive: true, force: true });
  });


  test("O4: syllabus.md/.pdf/.jpg are byte-identical to sources", async () => {
    const srcDir = join(DEMO_CONTENT, "2026", "spring", "math2250");
    const dstDir = join(outDir, "2026", "spring", "math2250");
    for (const name of ["syllabus.md", "syllabus.pdf", "mypic.jpg"]) {
      const src = await readFile(join(srcDir, name));
      const dst = await readFile(join(dstDir, name));
      expect(Buffer.compare(src, dst)).toBe(0);
    }
  });

  test("O4: copied syllabus.md is literal source markdown, not HTML", async () => {
    const dst = await readFile(join(outDir, "2026", "spring", "math2250", "syllabus.md"), "utf8");
    expect(dst.startsWith("# Syllabus (personal notes)")).toBe(true);
    expect(dst.includes("<html")).toBe(false);
    expect(dst.includes("<!DOCTYPE")).toBe(false);
  });

  test("O4: non-opt-in syllabus.md is NOT compiled to syllabus/index.html", async () => {
    const compiled = join(outDir, "2026", "spring", "math2250", "syllabus", "index.html");
    await expect(stat(compiled)).rejects.toMatchObject({ code: "ENOENT" });
  });

  test("O4: opaque standalone-app copied verbatim", async () => {
    const srcDir = join(DEMO_CONTENT, "standalone-app");
    const dstDir = join(outDir, "standalone-app");
    for (const name of ["index.html", "app.js"]) {
      const src = await readFile(join(srcDir, name));
      const dst = await readFile(join(dstDir, name));
      expect(Buffer.compare(src, dst)).toBe(0);
    }
  });

  test("O4: no reserved (underscore) path leaks into dist", async () => {
    await expect(stat(join(outDir, "_data"))).rejects.toMatchObject({ code: "ENOENT" });
    await expect(stat(join(outDir, "_site.toml"))).rejects.toMatchObject({ code: "ENOENT" });
  });


  test("O5: dist/about/index.html is standalone HTML with title and converted body", async () => {
    const html = await readFile(join(outDir, "about", "index.html"), "utf8");
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);

    const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
    expect(titleMatch).not.toBeNull();
    expect(titleMatch![1]).toContain("About");

    expect(html).toContain('<h2 id="section">Section</h2>');
    expect(html).toContain("<em>emphasis</em>");
  });

  test("O5: body headings shift down one level so the metadata title is the only h1", async () => {
    const html = await readFile(join(outDir, "about", "index.html"), "utf8");
    const h1Matches = html.match(/<h1[\s>]/g);
    expect(h1Matches === null ? 0 : h1Matches.length).toBe(1);
    expect(html).toContain(">About</h1>");
    expect(html).toContain('<h2 id="section">Section</h2>');
    expect(html).toContain('<h3 id="subsection">Subsection</h3>');
  });

  test("O5: inline math is wrapped for MathJax", async () => {
    const html = await readFile(join(outDir, "about", "index.html"), "utf8");
    expect(html).toContain('<span class="math inline">');
    expect(html).toContain("\\(E = mc^2\\)");
  });

  test("O5: MathJax config present exactly once and carries a macro value", async () => {
    const html = await readFile(join(outDir, "about", "index.html"), "utf8");
    const occurrences = html.split("window.MathJax").length - 1;
    expect(occurrences).toBe(1);
    expect(html).toContain("\\mathbb{A}");
  });

  test("O5: macros are extracted live from the manifest, not a vendored map", async () => {
    const html = await readFile(join(outDir, "about", "index.html"), "utf8");
    expect(html).toContain('"Ztest": "\\\\mathbb{Z}_{\\\\mathrm{test}}"');
    expect(html).toContain('"Spectest": "\\\\operatorname{Spec}"');
    expect(html).toContain('"pair": ["\\\\langle #1, #2 \\\\rangle",2]');
  });

  test("O5: display math is normalized to an align environment", async () => {
    const html = await readFile(join(outDir, "about", "index.html"), "utf8");
    expect(html).toContain('<span class="math display">');
    expect(html).toContain("\\begin{align*}");
    expect(html).toContain("x^2 + y^2 = z^2");
    expect(html).toContain("\\end{align*}");
  });

  test("O5: single-backslash \\(...\\) and \\[...\\] delimiters parse as math", async () => {
    const html = await readFile(join(outDir, "about", "index.html"), "utf8");
    expect(html).toContain('<span class="math inline">\\(\\zeta_{\\mathrm{sb}}\\)</span>');
    expect(html).toContain('<span class="math display">');
    expect(html).toContain("\\xi_{\\mathrm{sb}} = \\alpha");
    expect(html).not.toContain("[\n\\xi");
    expect(html).not.toContain("(\\zeta_{\\mathrm{sb}})");
  });

  test("O5: home route and blog route render with their titles", async () => {
    const homeHtml = await readFile(join(outDir, "index.html"), "utf8");
    expect(homeHtml).toContain("Welcome to the demo site.");

    const blogPath = join(outDir, "blog", "2026-06-12-hello", "index.html");
    const blogHtml = await readFile(blogPath, "utf8");
    expect(blogHtml).toContain("Hello World");
  });


  test("O7: rendered about page contains nav anchors with titles", async () => {
    const html = await readFile(join(outDir, "about", "index.html"), "utf8");
    expect(html).toContain('href="/"');
    expect(html).toContain('href="/about/"');
    expect(html).toContain('href="https://example.com/"');
    expect(html).toContain("Home");
    expect(html).toContain("About");
    expect(html).toContain("Example");
  });

  test("O7: a nav item with children renders a dropdown menu, not a flat link", async () => {
    const html = await readFile(join(outDir, "about", "index.html"), "utf8");
    expect(html).toContain('<details class="nav-dropdown">');
    expect(html).toContain("<summary>More</summary>");
    expect(html).toContain('href="https://example.org/wiki/"');
  });
});

describe("O25: blog posts render a depth-3 table of contents; ordinary pages do not", () => {
  let postHtml: string;
  let pageHtml: string;
  let outDir: string;

  beforeAll(async () => {
    outDir = await freshOutDir();
    await build({ contentDir: BLOG_TOC_CONTENT, pandocDir: PANDOC_DIR, outDir });
    postHtml = await readFile(join(outDir, "blog", "2026-06-14-toc-post", "index.html"), "utf8");
    pageHtml = await readFile(join(outDir, "regular", "index.html"), "utf8");
  });

  afterAll(async () => {
    await rm(outDir, { recursive: true, force: true });
  });

  test("the post emits a post-toc linking its headings to in-page anchors", () => {
    expect(postHtml).toContain('class="post-toc"');
    expect(postHtml).toContain('href="#first-section"');
    expect(postHtml).toContain('href="#subsection-a"');
    expect(postHtml).toContain('href="#second-section"');
  });

  test("the post-toc is a collapsible sidebar (details/summary + sidebar layout)", () => {
    expect(postHtml).toContain('class="post post--with-toc"');
    expect(postHtml).toContain("<details");
    expect(postHtml).toContain("<summary>Contents</summary>");
  });

  test("a level-4 heading renders in the body but is excluded from the depth-3 TOC", () => {
    expect(postHtml).toContain('id="too-deep"');
    expect(postHtml).not.toContain('href="#too-deep"');
  });

  test("an ordinary page carries no table of contents", () => {
    expect(pageHtml).not.toContain('class="post-toc"');
    expect(pageHtml).not.toContain('href="#a-heading-in-a-regular-page"');
  });
});

describe("O28: tikzcd blocks render to inline SVG (not dropped)", () => {
  let html: string;
  let outDir: string;

  beforeAll(async () => {
    outDir = await freshOutDir();
    await build({
      contentDir: join(FIXTURES, "tikzcd", "content"),
      pandocDir: PANDOC_DIR,
      outDir,
    });
    html = await readFile(join(outDir, "index.html"), "utf8");
  }, 30000);

  afterAll(async () => {
    await rm(outDir, { recursive: true, force: true });
  });

  test("the \\begin{tikzcd} block becomes an inlined <svg>, not dropped prose", () => {
    expect(html).toContain('class="tikzcd');
    expect(html).toContain("<svg");
    expect(html).not.toContain("begin{tikzcd}");
  });

  test("O29: amsthm fenced divs are tagged proofenv so the stylesheet can label them", () => {
    expect(html).toContain('class="definition proofenv"');
    expect(html).toContain('class="theorem proofenv"');
    expect(html).toContain('class="remark proofenv"');
  });

  test("O30: the env label is a real selectable element at the very start of the content", () => {
    expect(html).toContain('<span class="thmlabel">Definition 1.1.</span>');
    const labelAt = html.indexOf('class="thmlabel">Definition 1.1.');
    const bodyAt = html.indexOf("For an object");
    expect(labelAt).toBeGreaterThan(0);
    expect(labelAt).toBeLessThan(bodyAt);
  });

  test("O31: amsthm envs are numbered section.counter within the body section", () => {
    expect(html).toContain('<span class="thmlabel">Definition 1.1.</span>');
    expect(html).toContain('<span class="thmlabel">Theorem 1.2.</span>');
    expect(html).toContain('<span class="thmlabel">Remark 1.3.</span>');
  });
});

describe("generator config (XDG) is required, never defaulted", () => {
  test("a missing ~/.config/pandoc-ssg/config.toml fails loudly with kind=config", async () => {
    const saved = process.env.XDG_CONFIG_HOME;
    const empty = await mkdtemp(join(tmpdir(), "ssg-noconfig-"));
    try {
      process.env.XDG_CONFIG_HOME = empty;
      const rejection = loadAppConfig();
      await expect(rejection).rejects.toThrow(BuildError);
      await expect(rejection).rejects.toMatchObject({ name: "BuildError", kind: "config" });
    } finally {
      if (saved === undefined) {
        delete process.env.XDG_CONFIG_HOME;
      } else {
        process.env.XDG_CONFIG_HOME = saved;
      }
      await rm(empty, { recursive: true, force: true });
    }
  });
});

describe("content site config is required, never defaulted", () => {
  test("a missing content/_site.toml fails loudly with kind=config", async () => {
    const contentDir = await mkdtemp(join(tmpdir(), "ssg-missing-site-config-"));
    try {
      await expect(loadSiteConfig(contentDir, PANDOC_DIR)).rejects.toMatchObject({
        name: "BuildError",
        kind: "config",
        files: ["_site.toml"],
      });
    } finally {
      await rm(contentDir, { recursive: true, force: true });
    }
  });
});

describe("O3: fail-fast schema validation leaves no partial output", () => {
  test("broken page rejects with kind=schema naming the file, dist stays empty", async () => {
    const outDir = await freshOutDir();
    const rejection = build({ contentDir: BAD_SCHEMA_CONTENT, pandocDir: PANDOC_DIR, outDir });
    await expect(rejection).rejects.toThrow(BuildError);
    await expect(rejection).rejects.toMatchObject({
      name: "BuildError",
      kind: "schema",
      files: ["broken.md"],
    });

    const remaining = await readdir(outDir);
    expect(remaining).toEqual([]);
    await rm(outDir, { recursive: true, force: true });
  });
});
