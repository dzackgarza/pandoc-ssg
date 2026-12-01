import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "../src/build.ts";
import { expectBuildError } from "./expect-build-error.ts";

const FIXTURES = join(import.meta.dir, "fixtures", "site");
const PANDOC_DIR = join(import.meta.dir, "..", "pandoc");
const COMPONENTS_CONTENT = join(FIXTURES, "components", "content");

function freshOutDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "ssg-out-"));
}

describe("component filter: feature-row expands from _data/items.yaml", () => {
  let html: string;
  let outDir: string;

  beforeAll(async () => {
    outDir = await freshOutDir();
    await build({ contentDir: COMPONENTS_CONTENT, pandocDir: PANDOC_DIR, outDir });
    html = await readFile(join(outDir, "index.html"), "utf8");
  });

  afterAll(async () => {
    await rm(outDir, { recursive: true, force: true });
  });

  test("emits a feature-row container, not an empty component div", () => {
    expect(html).toContain('class="feature-row"');
    expect(html).not.toContain('type="feature-row"');
  });

  test("renders one card per data entry with its title", () => {
    expect(html).toContain("Alpha Notes");
    expect(html).toContain("Beta Notes");
    expect(html).toContain('src="/img/a.png"');
    expect(html).toContain('alt="Alpha"');
  });

  test("card excerpt is rendered as markdown, not emitted verbatim", () => {
    expect(html).toContain("<em>Prof X, Fall 2020</em>");
    expect(html).toContain('href="https://example.com/a.pdf"');
    expect(html).not.toContain("*Prof X, Fall 2020*");
  });

  test("a card with empty url produces no broken empty-href link", () => {
    expect(html).not.toContain('href=""');
  });
});

describe("component filter: media-gallery renders a static media grid from _data/items.yaml", () => {
  let html: string;
  let outDir: string;

  beforeAll(async () => {
    outDir = await freshOutDir();
    await build({ contentDir: COMPONENTS_CONTENT, pandocDir: PANDOC_DIR, outDir });
    html = await readFile(join(outDir, "media-gallery", "index.html"), "utf8");
  });

  afterAll(async () => {
    await rm(outDir, { recursive: true, force: true });
  });

  test("emits a media-gallery container, not an empty component div", () => {
    expect(html).toContain('class="media-gallery"');
    expect(html).not.toContain('type="media-gallery"');
  });

  test("renders one figure per item in authored order", () => {
    const items = html.split('class="media-gallery__item"').length - 1;
    expect(items).toBe(3);
    expect(html.indexOf("/img/sphere.png")).toBeLessThan(html.indexOf("/img/klein.png"));
  });

  test("an image item renders an img with its src and alt", () => {
    expect(html).toContain('src="/img/sphere.png"');
    expect(html).toContain('alt="Sphere"');
  });

  test("an image with href links the image; an image without href has no empty link", () => {
    expect(html).toContain('href="/img/klein-large.png"');
    expect(html).not.toContain('href=""');
  });

  test("a video item embeds the provider iframe inside the gallery", () => {
    expect(html).toContain('src="https://www.youtube.com/embed/zRPa-VAvl6Q"');
    expect(html).toContain('class="responsive-embed"');
  });

  test("item tags are carried as a data attribute, not as an interactive filter", () => {
    expect(html).toContain('data-tags="hand-drawn topology"');
    expect(html).not.toContain("assets/islands");
  });

  test("a caption is rendered as inline markdown", () => {
    expect(html).toContain("<em>2-sphere</em>");
  });
});

describe("component filter: a media-gallery item with an unknown type fails the build", () => {
  test("rejects with BuildError kind=pandoc", async () => {
    const outDir = await freshOutDir();
    const badMedia = join(FIXTURES, "components", "bad-media");
    await expectBuildError(build({ contentDir: badMedia, pandocDir: PANDOC_DIR, outDir }), { kind: "pandoc" });
    await rm(outDir, { recursive: true, force: true });
  });
});

describe("component filter: link-group renders a curated external link list", () => {
  let html: string;
  let outDir: string;

  beforeAll(async () => {
    outDir = await freshOutDir();
    await build({ contentDir: COMPONENTS_CONTENT, pandocDir: PANDOC_DIR, outDir });
    html = await readFile(join(outDir, "link-group", "index.html"), "utf8");
  });

  afterAll(async () => {
    await rm(outDir, { recursive: true, force: true });
  });

  test("emits a link-group section, not an empty component div", () => {
    expect(html).toContain('class="link-group"');
    expect(html).not.toContain('type="link-group"');
  });

  test("renders the group title and its markdown description", () => {
    expect(html).toContain('class="link-group__title"');
    expect(html).toContain("Notes by Others");
    expect(html).toContain("<em>LaTeX</em>");
  });

  test("renders one link per entry, each an anchor to its href, in authored order", () => {
    const links = html.split('class="link-group__link"').length - 1;
    expect(links).toBe(2);
    expect(html).toContain('href="https://example.com/debray"');
    expect(html).toContain("Arun Debray");
    expect(html).toContain('href="https://example.com/castel"');
    expect(html.indexOf("Arun Debray")).toBeLessThan(html.indexOf("Gilles Castel"));
  });

  test("a link's note is rendered; a link without a note has no dangling separator", () => {
    expect(html).toContain("Lecture notes.");
    expect(html).not.toContain('href=""');
  });
});

describe("component filter: a link-group with an unknown items key fails the build", () => {
  test("rejects with BuildError kind=pandoc", async () => {
    const outDir = await freshOutDir();
    const badLinks = join(FIXTURES, "components", "bad-linkgroup");
    await expectBuildError(build({ contentDir: badLinks, pandocDir: PANDOC_DIR, outDir }), { kind: "pandoc" });
    await rm(outDir, { recursive: true, force: true });
  });
});

describe("component filter: a link-group link with no href fails the build", () => {
  test("rejects with BuildError kind=pandoc", async () => {
    const outDir = await freshOutDir();
    const badLinks = join(FIXTURES, "components", "bad-linkgroup-nohref");
    await expectBuildError(build({ contentDir: badLinks, pandocDir: PANDOC_DIR, outDir }), { kind: "pandoc" });
    await rm(outDir, { recursive: true, force: true });
  });
});

describe("component filter: timeline expands to a dated list from _data/items.yaml", () => {
  let html: string;
  let outDir: string;

  beforeAll(async () => {
    outDir = await freshOutDir();
    await build({ contentDir: COMPONENTS_CONTENT, pandocDir: PANDOC_DIR, outDir });
    html = await readFile(join(outDir, "timeline", "index.html"), "utf8");
  });

  afterAll(async () => {
    await rm(outDir, { recursive: true, force: true });
  });

  test("emits a timeline container, not an empty component div", () => {
    expect(html).toContain('class="timeline"');
    expect(html).not.toContain('type="timeline"');
  });

  test("renders one entry per data item in authored (not re-sorted) order", () => {
    const entries = html.split('class="timeline__entry"').length - 1;
    expect(entries).toBe(2);
    expect(html.indexOf("Fall 2024")).toBeLessThan(html.indexOf("Spring 2024"));
  });

  test("each entry carries its date text", () => {
    expect(html).toContain("Fall 2024");
    expect(html).toContain("Spring 2024");
  });

  test("entry title is rendered as inline markdown (emphasis/math capable)", () => {
    expect(html).toContain("<em>Abstract Algebra</em>");
    expect(html).not.toContain("*Abstract Algebra*");
  });

  test("entry detail is rendered as inline markdown, not emitted verbatim", () => {
    expect(html).toContain('href="https://example.com/syllabus.pdf"');
  });

  test("an entry without a detail still renders its title and no broken empty link", () => {
    expect(html).toContain("<em>Number Theory</em>");
    expect(html).not.toContain('href=""');
  });
});

describe("component filter: a timeline with an unknown items key fails the build", () => {
  test("rejects with BuildError kind=pandoc", async () => {
    const outDir = await freshOutDir();
    const badTimeline = join(FIXTURES, "components", "bad-timeline");
    await expectBuildError(build({ contentDir: badTimeline, pandocDir: PANDOC_DIR, outDir }), { kind: "pandoc" });
    await rm(outDir, { recursive: true, force: true });
  });
});

describe("component filter: a timeline entry with no date fails the build", () => {
  test("rejects with BuildError kind=pandoc", async () => {
    const outDir = await freshOutDir();
    const badTimeline = join(FIXTURES, "components", "bad-timeline-nodate");
    await expectBuildError(build({ contentDir: badTimeline, pandocDir: PANDOC_DIR, outDir }), { kind: "pandoc" });
    await rm(outDir, { recursive: true, force: true });
  });
});

describe("component filter: papers expands to a bibliographic list from _data/items.yaml", () => {
  let html: string;
  let outDir: string;

  beforeAll(async () => {
    outDir = await freshOutDir();
    await build({ contentDir: COMPONENTS_CONTENT, pandocDir: PANDOC_DIR, outDir });
    html = await readFile(join(outDir, "papers", "index.html"), "utf8");
  });

  afterAll(async () => {
    await rm(outDir, { recursive: true, force: true });
  });

  test("emits a papers list, not an empty component div", () => {
    expect(html).toContain('class="papers"');
    expect(html).not.toContain('type="papers"');
  });

  test("renders one entry per paper in authored order", () => {
    const entries = html.split('class="paper"').length - 1;
    expect(entries).toBe(2);
    expect(html.indexOf("Enriques")).toBeLessThan(html.indexOf("A preprint with no abstract"));
  });

  test("title is rendered as inline markdown (emphasis/math capable)", () => {
    expect(html).toContain("<em>Enriques</em>");
    expect(html).not.toContain("*Enriques*");
  });

  test("meta line joins present fields with a middot in authors·year·venue order", () => {
    expect(html).toContain("Alexeev, Engel, Garza, Schaffler · 2025 · Nagoya Math. J. 259");
    expect(html).not.toContain(" ·  · ");
  });

  test("a bare arxiv id becomes an abs link labeled arXiv:<id>", () => {
    expect(html).toContain('href="https://arxiv.org/abs/2312.03638"');
    expect(html).toContain("arXiv:2312.03638");
  });

  test("a full arxiv url is linked verbatim", () => {
    expect(html).toContain('href="https://arxiv.org/abs/2401.00000"');
  });

  test("an abstract is an expandable details with block-markdown body", () => {
    expect(html).toContain('class="abstract-toggle"');
    expect(html).toContain("<details");
    expect(html).toContain("<summary");
    expect(html).toContain("<em>stable pair</em>");
  });

  test("a paper with no abstract emits no details element", () => {
    const details = html.split("<details").length - 1;
    expect(details).toBe(1);
  });
});

describe("component filter: a papers list with an unknown items key fails the build", () => {
  test("rejects with BuildError kind=pandoc", async () => {
    const outDir = await freshOutDir();
    const badPapers = join(FIXTURES, "components", "bad-papers");
    await expectBuildError(build({ contentDir: badPapers, pandocDir: PANDOC_DIR, outDir }), { kind: "pandoc" });
    await rm(outDir, { recursive: true, force: true });
  });
});

describe("component filter: a paper entry with no title fails the build", () => {
  test("rejects with BuildError kind=pandoc", async () => {
    const outDir = await freshOutDir();
    const badPapers = join(FIXTURES, "components", "bad-papers-notitle");
    await expectBuildError(build({ contentDir: badPapers, pandocDir: PANDOC_DIR, outDir }), { kind: "pandoc" });
    await rm(outDir, { recursive: true, force: true });
  });
});

describe("component filter: video embeds a provider iframe", () => {
  let html: string;
  let outDir: string;

  beforeAll(async () => {
    outDir = await freshOutDir();
    await build({ contentDir: COMPONENTS_CONTENT, pandocDir: PANDOC_DIR, outDir });
    html = await readFile(join(outDir, "video", "index.html"), "utf8");
  });

  afterAll(async () => {
    await rm(outDir, { recursive: true, force: true });
  });

  test("expands to a youtube embed iframe carrying the video id", () => {
    expect(html).toContain('src="https://www.youtube.com/embed/zRPa-VAvl6Q"');
    expect(html).toContain("<iframe");
    expect(html).not.toContain('type="video"');
  });

  test("wraps the iframe in a responsive container", () => {
    expect(html).toContain('class="responsive-embed"');
  });
});

describe("component filter: an unknown video provider fails the build", () => {
  test("rejects with BuildError kind=pandoc", async () => {
    const outDir = await freshOutDir();
    const badVideo = join(FIXTURES, "components", "bad-video");
    await expectBuildError(build({ contentDir: badVideo, pandocDir: PANDOC_DIR, outDir }), { kind: "pandoc" });
    await rm(outDir, { recursive: true, force: true });
  });
});

describe("component filter: unknown component type fails the build", () => {
  test("an unregistered component type rejects with BuildError kind=pandoc", async () => {
    const outDir = await freshOutDir();
    const badContent = join(FIXTURES, "components", "bad-content");
    await expectBuildError(build({ contentDir: badContent, pandocDir: PANDOC_DIR, outDir }), { kind: "pandoc" });
    await rm(outDir, { recursive: true, force: true });
  });
});

describe("component registry: content-owned Lua handlers", () => {
  test("a registered custom static component renders without editing the built-in dispatcher", async () => {
    const outDir = await freshOutDir();
    await build({
      contentDir: join(FIXTURES, "registry-component", "content"),
      pandocDir: PANDOC_DIR,
      outDir,
    });
    const html = await readFile(join(outDir, "index.html"), "utf8");
    expect(html).toContain('class="callout"');
    expect(html).toContain('data-handler="callout"');
    expect(html).toContain("<strong>Registry Callout</strong>");
    expect(html).toContain("<span>From Items</span>");
    expect(html).not.toContain('type="callout"');
    await rm(outDir, { recursive: true, force: true });
  });

  test("a registered custom island component emits registry-declared data and bundle outputs", async () => {
    const outDir = await freshOutDir();
    const manifest = await build({
      contentDir: join(FIXTURES, "registry-custom-island", "content"),
      pandocDir: PANDOC_DIR,
      outDir,
    });
    const html = await readFile(join(outDir, "index.html"), "utf8");
    const data = JSON.parse(await readFile(join(outDir, "mini", "notes.json"), "utf8"));
    expect(html).toContain('data-ssg-island="mini-list"');
    expect(html).toContain('data-mini="/mini/notes.json"');
    expect(html).toContain('<script type="module" src="/assets/islands/mini-list.js">');
    expect(data.map((item: { title: string }) => item.title)).toEqual(["One", "Two"]);
    expect(manifest.generated).toContainEqual(expect.objectContaining({ output: "mini/notes.json", kind: "data" }));
    expect(manifest.generated).toContainEqual(
      expect.objectContaining({ output: "assets/islands/mini-list.js", kind: "island" }),
    );
    await rm(outDir, { recursive: true, force: true });
  });
  test("arbitrary split data namespaces preserve exact generated key provenance", async () => {
    const workspace = await freshOutDir();
    try {
      const contentDir = join(workspace, "content");
      const outDir = join(workspace, "out");
      await cp(join(FIXTURES, "registry-custom-island", "content"), contentDir, { recursive: true });
      const config = join(contentDir, "_site.toml");
      await writeFile(config, (await readFile(config, "utf8")).replace('dataSource = "items"', 'dataSource = "research"'));
      await rm(join(contentDir, "_data", "items.yaml"));
      await mkdir(join(contentDir, "_data", "research"));
      await writeFile(join(contentDir, "_data", "research.yaml"), "other: []\n");
      await writeFile(join(contentDir, "_data", "research", "notes.yaml"), "notes:\n  - title: One\n  - title: Two\n");
      const handlerPath = join(contentDir, "_components", "mini-list.lua");
      const originalHandler = await readFile(handlerPath, "utf8");
      const handler = originalHandler
        .replace("registry)", "registry, data_sources)")
        .replace('local key = attrs.items', 'local key = attrs.items\n    assert(data_sources.research.notes[1].title == "One")');
      await writeFile(handlerPath, handler);
      const manifest = await build({ contentDir, pandocDir: PANDOC_DIR, outDir });
      expect(JSON.parse(await readFile(join(outDir, "mini", "notes.json"), "utf8"))).toEqual([
        { title: "One" }, { title: "Two" },
      ]);
      const generated = manifest.generated.find((entry) => entry.output === "mini/notes.json");
      expect(generated?.dependencies?.filter((dep) => dep.kind === "content-data")).toEqual([
        { kind: "content-data", origin: "content", path: "_data/research/notes.yaml", key: "notes" },
      ]);
      expect(manifest.routes[0]?.dependencies).toContainEqual({
        kind: "content-data", origin: "content", path: "_data/research/notes.yaml", key: "notes",
      });
      const previousManifest = await readFile(join(outDir, "site-manifest.json"), "utf8");
      const pagePath = join(contentDir, "index.md");
      const originalPage = await readFile(pagePath, "utf8");
      await writeFile(pagePath, originalPage + '\n<div data-ssg-island="mini-list"></div>\n');
      const missingKey = build({ contentDir, pandocDir: PANDOC_DIR, outDir });
      await expectBuildError(missingKey, { kind: "config", files: ["registry.toml"] });
      await expect(missingKey).rejects.toThrow("needs a data key");
      expect(await readFile(join(outDir, "site-manifest.json"), "utf8")).toEqual(previousManifest);
      await writeFile(pagePath, originalPage);
      await writeFile(join(contentDir, "_data", "research.yaml"), "notes: []\n");
      await expectBuildError(build({ contentDir, pandocDir: PANDOC_DIR, outDir }), {
        kind: "config", files: ["_data/research.yaml", "_data/research/notes.yaml"],
      });
      expect(await readFile(join(outDir, "site-manifest.json"), "utf8")).toEqual(previousManifest);
      await rm(join(contentDir, "_data", "research.yaml"));
      await rm(join(contentDir, "_data", "research"), { recursive: true });
      await writeFile(handlerPath, originalHandler);
      const failure = build({ contentDir, pandocDir: PANDOC_DIR, outDir });
      await expectBuildError(failure, { kind: "config", files: ["_data"] });
      await expect(failure).rejects.toThrow("unknown data source 'research'");
      expect(await readFile(join(outDir, "site-manifest.json"), "utf8")).toEqual(previousManifest);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });

});
