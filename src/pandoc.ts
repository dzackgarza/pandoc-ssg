import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import * as YAML from "yaml";
import { registryPath } from "./config.ts";
import { BuildError } from "./errors.ts";
import { resolveIslandEntry } from "./island-path.ts";
import type { ComponentHandler, IslandEntry, NavItem, PageType, RegistryFile } from "./types.ts";

export interface RenderInput {
  sourcePath: string;
  relPath: string;
  pandocDir: string;
  pageType: PageType;
  nav: NavItem[];
  mathMacros: Record<string, string | [string, number]>;
  dataSources: Record<string, Record<string, unknown>>;
  componentHandlers: Record<string, ComponentHandler>;
  islands: Record<string, IslandEntry>;
  contentRoot: string;
  pandocHome: string;
  siteFilters?: RegistryFile[];
  extraMeta?: Record<string, unknown>;
}

function mathjaxConfig(macros: Record<string, string | [string, number]>): string {
  let entries = Object.entries(macros).map(
    ([name, tex]) => `      ${JSON.stringify(name)}: ${JSON.stringify(tex)}`,
  );
  let macroLines =
    entries.length > 0 ? ["    macros: {", entries.join(",\n"), "    },"] : ["    macros: {},"];
  return [
    "<script>",
    "window.MathJax = {",
    "  tex: {",
    '    inlineMath: [["$", "$"], ["\\\\(", "\\\\)"]],',
    '    displayMath: [["$$", "$$"], ["\\\\[", "\\\\]"]],',
    "    processEscapes: true,",
    ...macroLines,
    "  }",
    "};",
    "</script>",
  ].join("\n");
}

function navToMeta(items: NavItem[]): Record<string, unknown>[] {
  return items.map((item) => {
    let m: Record<string, unknown> = { title: item.title };
    if (item.href) {
      m.href = item.href;
    }
    if (item.children) {
      m.children = navToMeta(item.children);
    }
    return m;
  });
}

export async function renderPage(input: RenderInput): Promise<string> {
  let defaultsPath = registryPath(
    { path: input.pageType.defaults, source: input.pageType.source },
    input.contentRoot,
    input.pandocDir,
  );
  let templatePath = registryPath(
    { path: input.pageType.template, source: input.pageType.source },
    input.contentRoot,
    input.pandocDir,
  );
  let filters = [
    ...(input.siteFilters === undefined ? [] : input.siteFilters),
    ...(input.pageType.filters === undefined ? [] : input.pageType.filters),
  ].flatMap((filter) => [
    "--lua-filter",
    registryPath(filter, input.contentRoot, input.pandocDir),
  ]);

  let metadata: Record<string, unknown> = {
    nav: navToMeta(input.nav),
    content_root: resolve(input.contentRoot),
  };
  if (input.extraMeta) {
    metadata = { ...metadata, ...input.extraMeta };
  }
  metadata.mathjax_config = mathjaxConfig(input.mathMacros);

  let metaDir = await mkdtemp(join(tmpdir(), "ssg-meta-"));
  let metaFile = join(metaDir, "meta.yaml");

  let dataFile = join(metaDir, "data.json");
  await writeFile(dataFile, JSON.stringify(input.dataSources), "utf8");
  metadata.data_path = dataFile;

  let componentsRegistryFile = join(metaDir, "components-registry.json");
  await writeFile(componentsRegistryFile, JSON.stringify(componentRegistry(input)), "utf8");
  metadata.components_registry_path = componentsRegistryFile;

  await writeFile(metaFile, YAML.stringify(metadata), "utf8");

  let rendered = "";
  try {
    let proc = Bun.spawn(
      [
        "pandoc",
        "--defaults",
        defaultsPath,
        "--template",
        templatePath,
        ...filters,
        "--metadata-file",
        metaFile,
        resolve(input.sourcePath),
      ],
      {
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
        env: { ...process.env, PANDOC_DIR: input.pandocHome },
      },
    );

    let [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);

    if (exitCode !== 0) {
      throw new BuildError(
        "pandoc",
        [input.relPath],
        `pandoc exited ${exitCode} on ${input.relPath}: ${stderr.trim()}`,
      );
    }
    if (/^\[tikzcd-latex-log-begin\]|^\[tikzcd\] (?:lualatex|pdf2svg) failed/m.test(stderr)) {
      throw new BuildError("pandoc", [input.relPath], `figure rendering failed on ${input.relPath}: ${stderr.trim()}`);
    }
    rendered = stdout;
  } finally {
    await rm(metaDir, { recursive: true, force: true });
  }
  return rendered;
}

function componentRegistry(input: RenderInput): Record<string, unknown> {
  return {
    contentRoot: resolve(input.contentRoot),
    handlers: Object.fromEntries(
      Object.entries(input.componentHandlers).map(([name, handler]) => [
        name,
        {
          handler: handler.handler,
          island: handler.island,
          module: handler.module
            ? registryPath(handler.module, input.contentRoot, input.pandocDir)
            : undefined,
        },
      ]),
    ),
    islands: Object.fromEntries(
      Object.entries(input.islands).map(([name, island]) => [
        name,
        {
          entry: resolveIslandEntry(island, { contentDir: input.contentRoot, pandocDir: input.pandocDir }),
          output: island.output,
          dataOutput: island.dataOutput,
          dataSource: island.dataSource,
          mount: island.mount,
        },
      ]),
    ),
  };
}
