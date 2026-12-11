# pandoc-ssg

[Architecture map](ARCHITECTURE.md) — implemented subsystems, source references, diagrams and machine-readable model.

A small pandoc-centered static site generator: a thin Bun/TypeScript kernel (scan → classify → validate → route → render → copy → manifest) around pandoc 3.6, which owns documents, metadata, templates, math, and AST transforms.

**This repository ships no content.** Like Jekyll, it is a dependency: your site lives in its own repository, which depends on this one and points the CLI at its `content/` directory.
See `Static-Site-Generator-Design.md` for the full design.

## Requirements

The build shells out to system tools and reads the author's canonical math and figure assets live (so they are never vendored and always current):

| Tool | Used for | Needed by |
| --- | --- | --- |
| **Bun** | runs the CLI (`bunx github:dzackgarza/pandoc-ssg`) | always |
| **pandoc 3.6+** | document rendering, templates, math, AST filters | always |
| **uv** | runs the bundled MathJax macro extractor (`pandoc/bin/extract_mathjax_macros.py`) | always (any page) |
| **pdflatex** + **pdf2svg** | compile `\begin{tikzcd}` / `\begin{tikzpicture}` blocks to inline SVG | pages with TikZ diagrams |
| **Chromium for Playwright** | `verify` / the `deploy` gate (browser checks) | `verify`, `deploy` |
| **vite** + **svelte** | bundle interactive islands (blog-index, collection) | packaged with `pandoc-ssg` |

The generator packages its browser/island build libraries.
Playwright still needs a browser install available to the environment (`bunx playwright install chromium`).

Screenshot filenames flatten route segments with hyphens (`/blog/first-post/` becomes
`blog-first-post.png`; the home page is `index.png`). If routes would share a filename,
the first URL in lexical order keeps it and the others take numbered suffixes that skip
filenames reserved by other routes. Capture still follows manifest order, one browser
page at a time, and returns results sorted by output file. The browser waits for the
document to load, not for ongoing external requests to go idle; math pages get a
short additional render wait.

### Configuration (`~/.config/pandoc-ssg/config.toml`)

The macro and diagram sources are **static config, not flags**. The build reads `$XDG_CONFIG_HOME/pandoc-ssg/config.toml` (default `~/.config/pandoc-ssg/config.toml`) and fails loudly if it is missing or incomplete — there is no runtime default:

```toml
pandoc_home = "/home/you/.pandoc"
mathjax_macro_manifest = "/home/you/.pandoc/styles/macros/mathjax-sources.txt"
```

### The `~/.pandoc` tree (live, not vendored)

Macros and diagrams are regenerated from the author's pandoc tree (`pandoc_home`) on every build — there is no stored copy.
That tree must provide:

- **MathJax macros** — the manifest at `mathjax_macro_manifest` (declares which `.tex` files feed MathJax) plus the `.tex` files it lists.
  The build extracts the macro set from these each run.
- **TikZ diagrams** — `filters/tikzcd.lua`, `templates/standalone-tikz.tex`, and the TikZ styles under `styles/`. The build sets `PANDOC_DIR=pandoc_home` so the filter resolves them; rendered SVGs are hash-cached in `figures/rendered/`.

## Using it from a content repo

A content repo is the editable surface — pages, `_data`, assets, standalone apps — plus a `justfile` of CMS-style recipes that invoke this tool:

```justfile
SSG := "bunx github:dzackgarza/pandoc-ssg"

build:   ; {{SSG}} build          # content/ -> dist/
serve:   ; {{SSG}} serve          # preview dist/ over HTTP
check:   ; {{SSG}} check          # build, then fail on broken internal links
new TITLE: ; {{SSG}} new post "{{TITLE}}"
```

## CLI

```
pandoc-ssg build  [--content DIR] [--pandoc DIR] [--out DIR]
pandoc-ssg check  [--content DIR] [--pandoc DIR] [--out DIR]
pandoc-ssg verify [--content DIR] [--pandoc DIR] [--out DIR]   # build, then browser-verify every page
pandoc-ssg serve  [--out DIR] [--port N]
pandoc-ssg deploy DIR [--content DIR] [--pandoc DIR] [--out DIR]  # build, then rsync -a --delete into DIR
pandoc-ssg new post "Title" [--content DIR]
pandoc-ssg pandoc-config [print|bump] [--content DIR]
```

Defaults: `--content ./content`, `--out ./dist`, and `--pandoc` resolves to the design layer bundled with this package.
A content repo may override `--pandoc` to supply its own templates/filters/defaults.
The MathJax macro manifest and the pandoc tree are read from the static config (see Requirements), not flags.
`deploy` browser-verifies the built tree and refuses to publish if any page has a rendering defect.

`pandoc-config print` reports the current shared pandoc-config version and the site's
last verified version. After verifying rendering against a committed pandoc-config
checkout, use `pandoc-config bump` to update the site's `pandoc-config.known-good`
marker. The bump refuses staged, unstaged, or untracked (non-ignored) changes in
that checkout, leaves the existing marker unchanged, and asks you to commit or
remove the changes first. Ordinary builds still use the live checkout.

Provenance requires `pandoc_home` to name the root of its own Git worktree. An ordinary directory inside another checkout does not inherit that checkout's version. The known-good marker requires a clean worktree; observing inputs during a build detects changes but does not lock them.

## Theme ownership

`pandoc-ssg` is the generic generator.
It may ship a starter `pandoc/` design layer so a new site can render immediately, but ongoing site aesthetics belong to the site: its Pandoc templates, CSS, filters, data, or an explicit theme package selected through `--pandoc`.

Do not treat the bundled starter theme as the canonical home for a content site's visual identity.
Changing the current site's Tufte/Pico choices, navbar styling, typography, or page chrome should happen in the content repo's design layer or a site-owned theme override unless the intended change is explicitly to the packaged default theme.

## Content layout

```
content/
  index.md                 # a page: needs `site.page: true` frontmatter
  writing.md               # site.route override, components, math
  _data/
    navigation.toml        # nav config; hrefs may be routes, passthrough assets, or off-site (link integrity via `check`)
    math-macros.yaml        # site-wide MathJax macros
    items.yaml             # data backing components (feature-row, media-gallery, timeline, papers, collection, link-group)
  _site.toml               # passthrough subtrees, directory→type inference
  some-app/                # opaque passthrough: copied verbatim
```

A Markdown file is compiled only if its frontmatter opts in with `site.page: true`; everything else is copied byte-for-byte.
The build writes `dist/site-manifest.json` as the single contract every downstream tool consumes.
Manifest schema v2 records deterministic dependency metadata on routes, passthrough copies, and generated artifacts so downstream tools can tell which source page, registry file, template/defaults/filter, data key, theme asset, macro manifest, or island entry produced each output.

Registry path resolution and manifest provenance serve different consumers.
Registry loading assigns the declaring source (bundled `pandoc` or site `content`) unless an entry explicitly overrides it. At runtime, `registryPath` in `src/config.ts` resolves page templates, defaults, filters and component modules against that source's root; a bundled bare HTML template name also receives the `templates/` prefix. Islands use `resolveIslandEntry` because non-content island paths are relative to the project root beside the Pandoc bundle.
By contrast, `registryDependency` in `src/build.ts` records the registry's authored path and source, not the resolved machine-specific path. For example, a bundled template `page.html` resolves to `<pandocDir>/templates/page.html` but is recorded as `{ kind: "template", path: "page.html", origin: "pandoc" }`. A site-owned template `_templates/essay.html` resolves under the content root and keeps that path with origin `content`. Reusing the runtime resolver for manifest paths would change the portable manifest contract.

## Components and transclusion

Fenced-div components expand from `_data/items.yaml`:

```markdown
::: {.component type="feature-row" items="my-cards"}
:::

::: {.component type="media-gallery" items="my-media"}
:::

::: {.include path="./_partials/abstract.md"}
:::
```

Component handlers are registry entries.
The bundled registry declares the built-ins; a content repo can add `[componentHandlers.<type>]` with either a built-in `handler` id or a content-owned Lua `module`. Custom Lua modules return a function or `{ render = function(...) }` and receive component attributes, `_data/items.yaml`, the content root, registry metadata, and a fifth argument containing all named data sources. The items argument is nil when no items namespace exists.

YAML mappings under `_data/<name>.yaml` and `_data/<name>/**/*.yaml` form a single namespace named `<name>`. Duplicate keys across files are errors naming both files. Lua filters can read the full namespace map through the JSON sidecar path in `data_path` metadata. Manifest dependencies use `content-data` with the originating path and, for a consumed entry, its exact key. The existing schema-version-2 `items-data` dependency for `_data/items.yaml` retains its original shape: whole-file provenance for routes and exact key provenance for generated data.

Interactive islands are also registry entries.
`[islands.<name>]` declares the entrypoint, output bundle path, optional data output path, data source, and mount name; component handlers emit `data-ssg-island="<name>"` to request the bundle and any declared generated data artifact. For a named YAML source, the mount supplies `data-ssg-data-key`; the registry selects the namespace and `dataOutput` substitutes `{key}`. Missing sources or keys fail the build. The reserved `blog-posts` source uses rendered post metadata.

## Development

```
bun install
bun run test      # complete suite, real Pandoc + Playwright; root lcov.info
bun run types     # tsc --noEmit
```

`tests/run.sh` discovers the top-level `tests/*.test.ts` files. Kernel tests run together with LCOV coverage at the repository root; the existing browser, CLI and screenshot suites run in separate Bun processes. New top-level tests join the coverage group automatically; only suites requiring process isolation need to be named in the runner. Any failed test invocation fails the command. For targeted development, `bun test tests/<suite>.test.ts` runs a single suite.

The test preload uses the committed macro manifest with the real `~/.pandoc` toolchain, under a temporary `XDG_CONFIG_HOME`. CLI tests explicitly pass the preloaded environment to subprocesses so they use that fixture even when Bun does not inherit variables assigned after startup.


### Link validation

Offline checks ask Lychee to resolve paths and directory indexes against the built
tree without accessing the network. Reports use site-relative paths for broken
local targets, even when the build directory itself needs URL escaping. The
served-site check runs online before deployment and checks external targets too;
HTTP 401, 403, and 429 are treated as access or rate limits, not missing links.
