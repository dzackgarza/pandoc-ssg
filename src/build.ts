import { copyFile, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import matter from "gray-matter";
import { parse as parseHtml } from "node-html-parser";
import type { Tags } from "yaml";
import * as YAML from "yaml";
import { z } from "zod";
import { loadAppConfig, loadSiteConfig } from "./config.ts";
import { classifyFiles } from "./content/classify.ts";
import { resolvePageType, validatePageMeta } from "./content/schemas.ts";
import { BuildError } from "./errors.ts";
import { buildIsland } from "./islands.ts";
import { pandocConfigInputState, pandocConfigStatus } from "./pandoc-config.ts";
import { renderPage } from "./pandoc.ts";
import { loadNavigation } from "./site/nav.ts";
import { assertNoCollisions, outputPathForRoute, routeForPage } from "./site/routes.ts";
import { scanFiles } from "./site/scan.ts";
import type {
  BuildOptions,
  ClassifiedFile,
  GeneratedEntry,
  IslandEntry,
  Manifest,
  ManifestDependency,
  PageMeta,
  PageType,
  PassthroughEntry,
  RegistryFile,
  RouteEntry,
  SiteConfig,
} from "./types.ts";

interface PostMeta {
  source: string;
  title: string;
  date: string;
  url: string;
  tags: string[];
  categories: string[];
  excerpt: string;
  dateLong: string;
}

type PublicPostMeta = Omit<PostMeta, "source">;

let dateFormatter = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});

function formatDate(iso: string): string {
  return dateFormatter.format(new Date(iso));
}

function optionalStringList(value: string[] | undefined): string[] {
  if (value === undefined) {
    return [];
  }
  return value;
}

function extractExcerpt(renderedHtml: string): string {
  let article = parseHtml(renderedHtml).querySelector("article");
  if (!article) {
    return "";
  }
  let header = article.querySelector("header");
  if (header) {
    header.remove();
  }
  article.querySelectorAll(".math").forEach((math) => {
    math.remove();
  });
  let p = article.querySelector("p");
  if (!p) {
    return "";
  }
  let words = p.text.replace(/\s+/g, " ").trim().split(" ");
  return words.length > 50 ? `${words.slice(0, 50).join(" ")}…` : words.join(" ");
}

let matterOptions = {
  engines: {
    yaml: (raw: string): object =>
      YAML.parse(raw, {
        schema: "core",
        customTags: (tags: Tags): Tags =>
          tags.filter(
            (t) =>
              t !== "timestamp" &&
              !(typeof t === "object" && t.tag === "tag:yaml.org,2002:timestamp"),
          ),
      }) as object,
  },
};

let macroMapShape = z.record(
  z.string(),
  z.union([z.string(), z.tuple([z.string(), z.number()])]),
);

type DataSourceMap = Record<string, Record<string, unknown>>;

interface LoadedDataSources {
  values: DataSourceMap;
  dependencies: Record<string, ManifestDependency[]>;
}

async function loadDataSources(
  contentDir: string,
  relPaths: string[],
): Promise<LoadedDataSources> {
  let sources = discoverDataSourceNames(relPaths);
  let loaded = await Promise.all([...sources].map(async ([name, paths]) => {
    let source = await loadDataSource(contentDir, paths);
    return { name, ...source };
  }));
  return {
    values: Object.fromEntries(loaded.map(({ name, value }) => [name, value])),
    dependencies: Object.fromEntries(loaded.map(({ name, dependencies }) => [name, dependencies])),
  };
}

function discoverDataSourceNames(relPaths: string[]): Map<string, string[]> {
  let sources = new Map<string, string[]>();
  for (const path of relPaths) {
    if (!path.startsWith("_data/") || !path.endsWith(".yaml")) {
      continue;
    }
    let relative = path.slice("_data/".length);
    let slash = relative.indexOf("/");
    let name = slash === -1 ? relative.slice(0, -".yaml".length) : relative.slice(0, slash);
    let paths = sources.get(name);
    if (paths === undefined) {
      sources.set(name, [path]);
    } else {
      paths.push(path);
    }
  }
  return sources;
}

async function loadDataSource(
  contentDir: string,
  paths: string[],
): Promise<{ value: Record<string, unknown>; dependencies: ManifestDependency[] }> {
  let value = new Map<string, unknown>();
  let dependencies: ManifestDependency[] = [];
  for (const path of [...paths].sort()) {
    mergeDataMapping(value, await readDataMapping(join(contentDir, path), [path]), dependencies, path);
  }
  return { value: Object.fromEntries(value), dependencies: sortedDependencies(dependencies) };
}

async function readDataMapping(path: string, rels: string[]): Promise<Record<string, unknown>> {
  let raw = await readFile(path, "utf8");
  let parsed = z.record(z.string(), z.unknown()).safeParse(YAML.parse(raw));
  if (!parsed.success) {
    throw new BuildError("config", rels, parsed.error.message);
  }
  return parsed.data;
}

function mergeDataMapping(
  target: Map<string, unknown>,
  source: Record<string, unknown>,
  dependencies: ManifestDependency[],
  path: string,
): void {
  let kind: ManifestDependency["kind"] = path === "_data/items.yaml" ? "items-data" : "content-data";
  if (Object.keys(source).length === 0) {
    dependencies.push(dependency(kind, path, "content"));
  }
  for (let [key, value] of Object.entries(source)) {
    if (target.has(key)) {
      let previous = dependencies.find((dep) => dep.key === key);
      if (previous === undefined) {
        throw new Error(`missing provenance for data key ${key}`);
      }
      throw new BuildError("config", [previous.path, path], `duplicate data key '${key}'`);
    }
    target.set(key, value);
    dependencies.push(dependency(kind, path, "content", key));
  }
}

async function generateMathMacros(
  manifestPath: string,
  pandocDir: string,
): Promise<Record<string, string | [string, number]>> {
  let script = join(pandocDir, "bin", "extract_mathjax_macros.py");
  let proc = Bun.spawn(["uv", "run", script, manifestPath], { stdout: "pipe", stderr: "pipe" });
  let [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (exitCode !== 0) {
    throw new BuildError("config", [manifestPath], `macro extraction failed: ${stderr.trim()}`);
  }
  let parsed = macroMapShape.safeParse(JSON.parse(stdout));
  if (!parsed.success) {
    throw new BuildError("config", [manifestPath], parsed.error.message);
  }
  return parsed.data;
}

interface PlannedPage {
  relPath: string;
  sourcePath: string;
  route: RouteEntry;
  pageType: PageType;
}

interface BuildPlan {
  pages: PlannedPage[];
  passthrough: PassthroughEntry[];
  blogPosts: Omit<PostMeta, "excerpt">[];
}

interface RenderInputs {
  pandocDir: string;
  nav: Awaited<ReturnType<typeof loadNavigation>>;
  mathMacros: Record<string, string | [string, number]>;
  dataSources: DataSourceMap;
  contentDir: string;
  pandocHome: string;
  postCtx: Map<string, Record<string, unknown>>;
  siteFilters: SiteConfig["filters"];
  componentHandlers: SiteConfig["componentHandlers"];
  islands: SiteConfig["islands"];
}

type IslandUsage = Map<string, Set<string>>;

interface ManifestDependencyContext {
  contentDir: string;
  pandocDir: string;
  siteConfigDependencies: ManifestDependency[];
  navDependency?: ManifestDependency;
  dataDependencies: Record<string, ManifestDependency[]>;
  macroManifestDependency: ManifestDependency;
  siteFilters: SiteConfig["filters"];
}

interface IslandArtifactInputs {
  blogPosts: Omit<PostMeta, "excerpt">[];
  rendered: Map<string, string>;
  dataSources: DataSourceMap;
  dependencies: ManifestDependencyContext;
}

type PreviousOutput =
  | { kind: "moved"; backup: string }
  | { kind: "absent" };

export async function build(opts: BuildOptions): Promise<Manifest> {
  return (await buildResult(opts, false)).manifest;
}

export async function buildWithPandocConfig(opts: BuildOptions) {
  const result = await buildResult(opts, true);
  if (result.status === null) {
    throw new Error("missing pandoc-config observation");
  }
  return { status: result.status, changed: result.changed };
}

async function buildResult(opts: BuildOptions, observePandocConfig: boolean) {
  let { contentDir, pandocDir, outDir } = opts;
  let config = await loadSiteConfig(contentDir, pandocDir);
  let relPaths = await scanFiles(contentDir);
  let classified = await classifyFiles(contentDir, relPaths, config);
  let plan = await planBuild(contentDir, classified, config);
  let nav = await loadNavigation(contentDir);
  let appConfig = await loadAppConfig();
  const status = observePandocConfig
    ? await pandocConfigStatus(appConfig.pandocHome, contentDir)
    : null;
  const before =
    status?.version != null ? await pandocConfigInputState(appConfig.pandocHome) : null;
  let dataSources = await loadDataSources(contentDir, relPaths);
  let dependencyContext = await manifestDependencyContext(contentDir, pandocDir, appConfig.mathjaxMacroManifest, config, dataSources);
  let routes = plan.pages.map((page) => routeWithDependencies(page, dependencyContext));
  let passthrough = plan.passthrough.map((entry) => passthroughWithDependencies(entry));
  let mathMacros = await generateMathMacros(appConfig.mathjaxMacroManifest, pandocDir);
  let postCtx = buildPostContext(plan.blogPosts);
  let rendered = await renderPlannedPages(plan.pages, {
    pandocDir,
    nav,
    mathMacros,
    dataSources: dataSources.values,
    contentDir,
    pandocHome: appConfig.pandocHome,
    postCtx,
    siteFilters: config.filters,
    componentHandlers: config.componentHandlers,
    islands: config.islands,
  });
  let islandUsage = discoverIslandUsage(rendered);

  let staging = `${outDir}.staging-${process.pid}-${Date.now()}`;
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true });
  try {
    await writeRenderedPages(staging, rendered);
    await copyPassthroughEntries(contentDir, staging, plan.passthrough);
    let themeGenerated = await emitThemeAssets(pandocDir, staging);
    let islandGenerated = await emitIslandArtifacts(staging, islandUsage, config.islands, { contentDir, pandocDir }, {
      blogPosts: plan.blogPosts,
      rendered,
      dataSources: dataSources.values,
      dependencies: dependencyContext,
    });
    let generated = [...themeGenerated, ...islandGenerated].sort((a, b) =>
      generatedEntryKey(a).localeCompare(generatedEntryKey(b))
    );
    let manifest: Manifest = {
      schemaVersion: 2,
      routes,
      passthrough,
      generated,
    };

    await writeFile(join(staging, "site-manifest.json"), JSON.stringify(manifest), "utf8");
    const after =
      status?.version != null ? await pandocConfigInputState(appConfig.pandocHome) : null;
    const changed =
      status?.version != null &&
      (before === null ||
        after === null ||
        before.version !== status.version ||
        before.version !== after.version ||
        before.fingerprint !== after.fingerprint);
    await replaceOutputTree(staging, outDir);
    return { manifest, status, changed };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

async function planBuild(
  contentDir: string,
  classified: ClassifiedFile[],
  config: SiteConfig,
): Promise<BuildPlan> {
  let pages: PlannedPage[] = [];
  let blogPosts: Omit<PostMeta, "excerpt">[] = [];
  for (let fileIndex = 0; fileIndex < classified.length; fileIndex += 1) {
    let file = requiredIndex(classified, fileIndex, "classified file");
    if (file.class === "page") {
      let planned = await planPage(contentDir, file, config);
      pages.push(planned.page);
      appendBlogPost(blogPosts, planned.meta, planned.page.route.url, file.relPath, planned.page.pageType);
    }
  }
  let passthrough = passthroughEntries(classified);
  let routes = pages.map((p) => p.route);
  assertNoCollisions(routes, passthrough);
  return { pages, passthrough, blogPosts };
}

async function planPage(contentDir: string, file: ClassifiedFile, config: SiteConfig) {
  let sourcePath = join(contentDir, file.relPath);
  let raw = await readFile(sourcePath, "utf8");
  let rawMeta = matter(raw, matterOptions).data;
  let pageType = resolvePageType(file.relPath, rawMeta, config);
  let explicit = explicitSchema(rawMeta);
  let schemaId = explicit ? explicit : pageType.schema;
  let meta = validatePageMeta(file.relPath, rawMeta, schemaId, config.schemas);
  let url = routeForPage(file.relPath, routeOverride(rawMeta));
  let route: RouteEntry = {
    source: file.relPath,
    url,
    output: outputPathForRoute(url),
    type: pageType.name,
    schema: schemaId,
  };
  return { page: { relPath: file.relPath, sourcePath, route, pageType }, meta };
}

async function manifestDependencyContext(
  contentDir: string,
  pandocDir: string,
  macroManifestPath: string,
  config: SiteConfig,
  dataSources: LoadedDataSources,
): Promise<ManifestDependencyContext> {
  let siteConfigDependencies = [
    dependency("site-config", "registry.toml", "pandoc"),
    ...((await Bun.file(join(contentDir, "_site.toml")).exists())
      ? [dependency("site-config", "_site.toml", "content")]
      : []),
  ];
  let navDependency = (await Bun.file(join(contentDir, "_data", "navigation.toml")).exists())
    ? dependency("navigation", "_data/navigation.toml", "content")
    : undefined;
  return {
    contentDir,
    pandocDir,
    siteConfigDependencies: sortedDependencies(siteConfigDependencies),
    navDependency,
    dataDependencies: dataSources.dependencies,
    macroManifestDependency: dependency("macro-manifest", macroManifestPath, "absolute"),
    siteFilters: config.filters,
  };
}

function routeWithDependencies(page: PlannedPage, context: ManifestDependencyContext): RouteEntry {
  return {
    ...page.route,
    dependencies: sortedDependencies([
      dependency("source-page", page.relPath, "content"),
      registryDependency("template", { path: page.pageType.template, source: page.pageType.source }),
      registryDependency("defaults", { path: page.pageType.defaults, source: page.pageType.source }),
      ...registryDependencies(
        "filter",
        context.siteFilters === undefined || context.siteFilters === null ? [] : context.siteFilters,
      ),
      ...registryDependencies(
        "filter",
        page.pageType.filters === undefined || page.pageType.filters === null ? [] : page.pageType.filters,
      ),
      ...context.siteConfigDependencies,
      ...(context.navDependency ? [context.navDependency] : []),
      ...Object.values(context.dataDependencies).flat().map((dep) =>
        dep.kind === "items-data" ? dependency(dep.kind, dep.path, dep.origin) : dep,
      ),
      context.macroManifestDependency,
    ]),
  };
}

function passthroughWithDependencies(entry: PassthroughEntry): PassthroughEntry {
  return {
    ...entry,
    dependencies: sortedDependencies([dependency("passthrough-source", entry.source, "content")]),
  };
}

function appendBlogPost(
  blogPosts: Omit<PostMeta, "excerpt">[],
  meta: PageMeta,
  url: string,
  relPath: string,
  pageType: PageType,
): void {
  if (pageType.feed !== "blog") {
    return;
  }
  if (!meta.date) {
    throw new BuildError("schema", [relPath], "blog-post page missing required date");
  }
  blogPosts.push({
    title: meta.title,
    source: relPath,
    date: meta.date,
    url,
    tags: optionalStringList(meta.tags),
    categories: optionalStringList(meta.categories),
    dateLong: formatDate(meta.date),
  });
}

function buildPostContext(blogPosts: Omit<PostMeta, "excerpt">[]): Map<string, Record<string, unknown>> {
  let byDate = [...blogPosts].sort((a, b) => b.date.localeCompare(a.date));
  let postCtx = new Map<string, Record<string, unknown>>();
  for (let i = 0; i < byDate.length; i += 1) {
    let post = requiredIndex(byDate, i, "blog post");
    let terms = postTerms(post);
    let ctx: Record<string, unknown> = { date_long: post.dateLong, post_terms: terms };
    let newer = byDate[i - 1];
    let older = byDate[i + 1];
    if (newer) {
      ctx.next = { url: newer.url, title: newer.title };
    }
    if (older) {
      ctx.prev = { url: older.url, title: older.title };
    }
    postCtx.set(post.url, ctx);
  }
  return postCtx;
}

function postTerms(post: Omit<PostMeta, "excerpt">): Record<string, string>[] {
  return [
    ...post.tags.map((name) => ({ name, kind: "tag", href: `/blog/?tag=${encodeURIComponent(name)}` })),
    ...post.categories.map((name) => ({
      name,
      kind: "category",
      href: `/blog/?category=${encodeURIComponent(name)}`,
    })),
  ];
}

async function renderPlannedPages(
  pages: PlannedPage[],
  inputs: RenderInputs,
): Promise<Map<string, string>> {
  let rendered = new Map<string, string>();
  for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
    let page = requiredIndex(pages, pageIndex, "planned page");
    let html = await renderPage({
      sourcePath: page.sourcePath,
      relPath: page.relPath,
      pandocDir: inputs.pandocDir,
      pageType: page.pageType,
      nav: inputs.nav,
      mathMacros: inputs.mathMacros,
      dataSources: inputs.dataSources,
      contentRoot: inputs.contentDir,
      pandocHome: inputs.pandocHome,
      siteFilters: inputs.siteFilters,
      componentHandlers: inputs.componentHandlers,
      islands: inputs.islands,
      extraMeta: inputs.postCtx.get(page.route.url),
    });
    rendered.set(page.route.output, html);
  }
  return rendered;
}

function discoverIslandUsage(rendered: Map<string, string>): IslandUsage {
  let usage: IslandUsage = new Map();
  for (const html of rendered.values()) {
    let root = parseHtml(html);
    for (const mount of root.querySelectorAll("[data-ssg-island]")) {
      let island = mount.getAttribute("data-ssg-island");
      if (island) {
        addIslandUsage(usage, island, mount.getAttribute("data-ssg-data-key") ?? "");
      }
    }
  }
  return usage;
}

function addIslandUsage(usage: IslandUsage, island: string, dataKey: string): void {
  let keys = usage.get(island);
  if (!keys) {
    keys = new Set<string>();
    usage.set(island, keys);
  }
  keys.add(dataKey);
}

async function writeRenderedPages(staging: string, rendered: Map<string, string>): Promise<void> {
  await Promise.all([...rendered.entries()].map(async ([output, html]) => {
    let dest = join(staging, output);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, html, "utf8");
  }));
}

async function copyPassthroughEntries(
  contentDir: string,
  staging: string,
  passthrough: PassthroughEntry[],
): Promise<void> {
  await Promise.all(passthrough.map(async (entry) => {
    let src = join(contentDir, entry.source);
    let dest = join(staging, entry.output);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(src, dest);
  }));
}

async function emitThemeAssets(
  pandocDir: string,
  staging: string,
): Promise<GeneratedEntry[]> {
  let themeAssetRels = await scanFiles(join(pandocDir, "assets"));
  return await Promise.all(themeAssetRels.map(async (rel): Promise<GeneratedEntry> => {
    let src = join(pandocDir, "assets", rel);
    let output = `assets/${rel}`;
    let dest = join(staging, output);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(src, dest);
    return {
      output,
      kind: "theme",
      dependencies: sortedDependencies([dependency("theme-asset", output, "pandoc")]),
    };
  }));
}

async function emitIslandArtifacts(
  staging: string,
  usage: IslandUsage,
  islands: Record<string, IslandEntry>,
  roots: { contentDir: string; pandocDir: string },
  data: IslandArtifactInputs,
): Promise<GeneratedEntry[]> {
  let generated: GeneratedEntry[] = [];
  for (const [name, dataKeys] of [...usage.entries()].sort(([left], [right]) => left.localeCompare(right))) {
    let island = islands[name];
    if (!island) {
      throw new BuildError("config", ["registry.toml"], `used island ${name} is not registered`);
    }
    generated.push(...await emitIslandData(staging, name, island, dataKeys, data));
    generated.push({
      output: await buildIsland(island, staging, roots),
      kind: "island",
      dependencies: sortedDependencies([
        ...data.dependencies.siteConfigDependencies,
        registryDependency("island-entry", { path: island.entry, source: island.source }),
      ]),
    });
  }
  return generated;
}

async function emitIslandData(
  staging: string,
  name: string,
  island: IslandEntry,
  dataKeys: Set<string>,
  data: IslandArtifactInputs,
): Promise<GeneratedEntry[]> {
  let dataOutput = island.dataOutput;
  if (dataOutput === undefined) {
    if (island.dataSource !== undefined) {
      throw new BuildError("config", ["registry.toml"], `island ${name} declares dataSource without dataOutput`);
    }
    return [];
  }
  if (island.dataSource === "blog-posts") {
    return [await writeGeneratedJson(
      staging,
      islandOutput(dataOutput, ""),
      renderedPostData(data.blogPosts, data.rendered),
      [
        ...data.dependencies.siteConfigDependencies,
        data.dependencies.macroManifestDependency,
        ...data.blogPosts.map((post) => dependency("source-page", post.source, "content")),
      ],
    )];
  }
  if (island.dataSource !== undefined) {
    let keys = [...dataKeys].sort();
    if (keys.length === 0 || dataKeys.has("")) {
      throw new BuildError("config", ["registry.toml"], `island ${name} needs a data key`);
    }
    let sourceData = data.dataSources[island.dataSource];
    let sourceDependencies = data.dependencies.dataDependencies[island.dataSource];
    if (!Object.hasOwn(data.dataSources, island.dataSource) || sourceData === undefined || sourceDependencies === undefined) {
      throw new BuildError("config", ["_data"], `${name}: unknown data source '${island.dataSource}'`);
    }
    return await Promise.all(keys.map(async (key) => {
      let itemData = sourceData[key];
      if (!Object.hasOwn(sourceData, key) || typeof itemData === "undefined") {
        throw new BuildError("config", ["_data"], `${name}: unknown ${island.dataSource} data key '${key}'`);
      }
      return await writeGeneratedJson(staging, islandOutput(dataOutput, key), itemData, [
        ...data.dependencies.siteConfigDependencies,
        ...sourceDependencies.filter((dep) => dep.key === key),
      ]);
    }));
  }
  throw new BuildError("config", ["registry.toml"], `island ${name} declares dataOutput without dataSource`);
}

function renderedPostData(
  blogPosts: Omit<PostMeta, "excerpt">[],
  rendered: Map<string, string>,
): PublicPostMeta[] {
  return [...blogPosts]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((post) => {
      let html = rendered.get(outputPathForRoute(post.url));
      if (!html) {
        throw new Error(`no rendered HTML for post ${post.url}`);
      }
      return {
        title: post.title,
        date: post.date,
        url: post.url,
        tags: post.tags,
        categories: post.categories,
        dateLong: post.dateLong,
        excerpt: extractExcerpt(html),
      };
    });
}

async function writeGeneratedJson(
  staging: string,
  output: string,
  data: unknown,
  dependencies: ManifestDependency[],
): Promise<GeneratedEntry> {
  let dest = join(staging, output);
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(dest, JSON.stringify(data), "utf8");
  return { output, kind: "data", dependencies: sortedDependencies(dependencies) };
}

async function replaceOutputTree(staging: string, outDir: string): Promise<void> {
  let previous = await movePreviousOutput(outDir, `${outDir}.backup-${process.pid}-${Date.now()}`);
  try {
    await rename(staging, outDir);
  } catch (activationError) {
    if (previous.kind === "moved") {
      await restorePreviousOutput(previous.backup, outDir, activationError);
    }
    throw activationError;
  }
  if (previous.kind === "moved") {
    await rm(previous.backup, { recursive: true, force: true });
  }
}

async function movePreviousOutput(outDir: string, backup: string): Promise<PreviousOutput> {
  try {
    await rename(outDir, backup);
    return { kind: "moved", backup };
  } catch (error) {
    if (isNoEntryError(error)) {
      return { kind: "absent" };
    }
    throw error;
  }
}

async function restorePreviousOutput(backup: string, outDir: string, activationError: unknown): Promise<void> {
  try {
    await rename(backup, outDir);
  } catch (restoreError) {
    throw new AggregateError(
      [activationError, restoreError],
      `failed to activate staged output at ${outDir}; previous output remains at ${backup}`,
    );
  }
}

function isNoEntryError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function islandOutput(template: string, key: string): string {
  return template.replaceAll("{key}", key);
}

function dependency(
  kind: ManifestDependency["kind"],
  path: string,
  origin: ManifestDependency["origin"],
  key?: string,
): ManifestDependency {
  let dep: ManifestDependency = { kind, path, origin };
  if (key !== undefined) {
    dep.key = key;
  }
  return dep;
}

function registryDependency(kind: ManifestDependency["kind"], file: RegistryFile): ManifestDependency {
  if (file.source === undefined) {
    throw new Error(`registry dependency missing source for ${kind}: ${file.path}`);
  }
  return dependency(kind, file.path, file.source);
}

function registryDependencies(
  kind: ManifestDependency["kind"],
  files: RegistryFile[],
): ManifestDependency[] {
  return files.map((file) => registryDependency(kind, file));
}

function sortedDependencies(dependencies: ManifestDependency[]): ManifestDependency[] {
  let byKey = new Map<string, ManifestDependency>();
  dependencies.forEach((dep) => {
    byKey.set(dependencyKey(dep), dep);
  });
  return [...byKey.values()].sort((a, b) => dependencyKey(a).localeCompare(dependencyKey(b)));
}

function dependencyKey(dep: ManifestDependency): string {
  return [dep.kind, dep.origin, dep.path, dep.key === undefined || dep.key === null ? "" : dep.key].join("\u0000");
}

function generatedEntryKey(entry: GeneratedEntry): string {
  return [entry.kind, entry.output].join("\u0000");
}

function requiredIndex<T>(items: T[], index: number, label: string): T {
  let item = items[index];
  if (!item) {
    throw new Error(`${label} missing at index ${index}`);
  }
  return item;
}

function isPassthroughClass(fileClass: ClassifiedFile["class"]): boolean {
  if (fileClass === "asset") {
    return true;
  }
  return fileClass === "opaque";
}

function passthroughEntries(classified: ClassifiedFile[]) {
  return classified
    .filter((f) => isPassthroughClass(f.class))
    .map((f) => ({ source: f.relPath, output: f.relPath }));
}

function explicitSchema(rawMeta: unknown): string | false {
  let schema = (rawMeta as { site?: { schema?: unknown } }).site?.schema;
  return typeof schema === "string" ? schema : false;
}

function routeOverride(rawMeta: unknown): string | false {
  let route = (rawMeta as { site?: { route?: unknown } }).site?.route;
  return typeof route === "string" ? route : false;
}
