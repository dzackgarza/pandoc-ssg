# Feature Specification: Academic site generator built on pandoc

**Feature Branch**: `001-academic-site-generator`

**Created**: 2026-12-12

**Status**: Baseline. Migrated from the repository wiki pages `User-Stories` (S1 to S9) and
`Proof-Burdens` (O1 to O29) at wiki commit `a888b8b`, checked against the code at `01804b7`.
Identifiers are preserved. Statements the code no longer matches were corrected; each correction
is listed under "Migration record" with its evidence.

**Input**: The author's design request at the top of `Static-Site-Generator-Design.md` (lines 1
to 57) and the roadmap ledger [#11](https://github.com/dzackgarza/pandoc-ssg/issues/11).

The user is a working mathematician maintaining a bespoke academic research website: pages, a
blog, expository notes, a publications list, teaching and activities, talks, and LaTeX math
including commutative diagrams. Content lives in a separate content repository; this repository
is the generator and a starter design layer. The target is to reproduce the site published from
`dzackgarza/dzackgarza.comv2018`, including standalone sub-sites served as-is.

## User Scenarios & Testing *(mandatory)*

Each story names the obligations (O-numbers under Requirements) that prove it. Every test in
`tests/` traces to an obligation or to the registry contract C1.

### User Story S1 - Author a page by writing markdown (Priority: P1)

The author adds a page by creating a markdown file under `content/` with minimal frontmatter.
The file opts in with `site.page: true`; a mapped directory infers its type, template and
schema; the route follows from the path. A forgotten required field or a mistyped schema fails
the build and names the file.

**Why this priority**: This is the core authoring loop the design request asks for ("simply
focus on writing the content in a standard markdown editor").

**Independent Test**: The kernel tests `classify`, `routes`, `schemas`, `build` and `manifest`
build fixture content with real pandoc and assert the classification, routes, schema failures
and rendered HTML of O1, O2, O3, O5 and O8.

**Acceptance Scenarios**:

1. **Given** `content/foo.md` with `site.page: true` and the required fields of its schema,
   **When** `ssg build` runs, **Then** `dist/foo/index.html` exists, rendered by pandoc with the
   page type's template.
2. **Given** a page in a directory mapped by `content/_site.toml`, **When** it declares only
   `site.page: true` and its schema's required fields, **Then** its type, template and schema
   are inferred; explicit frontmatter overrides the inference.
3. **Given** an opt-in page with an unknown schema, a missing required field or an unknown
   field, **When** `ssg build` runs, **Then** the build fails with `BuildError kind=schema`
   naming the file and writes no partial output.
4. **Given** two sources claiming one output path, **When** `ssg build` runs, **Then** the build
   fails with `BuildError kind=route-collision` naming both.

### User Story S2 - Drop in literal files and standalone sub-sites untouched (Priority: P1)

Non-page files (PDFs, datasets, markdown that does not opt in) and whole standalone apps appear
on the site exactly as authored.

**Why this priority**: The design request names this explicitly (the `syllabus.md` and
`syllabus.pdf` example; MakeMeAQual and persistent_homology served as-is).

**Independent Test**: The kernel tests `classify`, `scan` and `build` assert that non-opt-in
markdown and opaque passthrough subtrees appear byte-identical in `dist/` and are never compiled
(O1, O4).

**Acceptance Scenarios**:

1. **Given** `content/a/syllabus.md` without `site.page: true`, **When** the site builds,
   **Then** `dist/a/syllabus.md` is byte-identical to the source.
2. **Given** a subtree declared as passthrough in `content/_site.toml`, **When** the site
   builds, **Then** it is copied verbatim with its structure, even files that carry the page
   marker.
3. **Given** an underscore-prefixed reserved path, **When** the site builds, **Then** nothing
   from it appears in `dist/`.

### User Story S3 - Run a blog with an interactive index (Priority: P2)

`ssg new post "Title"` scaffolds a valid post; a blog index lets readers search and filter by
tag and category; each post has an in-page table of contents.

**Independent Test**: `cli` (scaffold builds without edits), `blog-island` (posts.json and the
bundled island) and `build` (post TOC) prove O9, O16 and O25.

**Acceptance Scenarios**:

1. **Given** a content directory, **When** `ssg new post "Title"` runs, **Then** a file
   `blog/<date>-<slug>.md` is created (from the registry scaffold for `blog-post`) that passes
   validation and builds without edits.
2. **Given** a page using `::: {.component type="blog-index"}`, **When** the site builds,
   **Then** `dist/blog/posts.json` and `dist/assets/islands/blog-index.js` exist and are
   recorded in `manifest.generated`.
3. **Given** a blog post with headings of levels 2 to 4, **When** it renders, **Then** its
   `nav.post-toc` lists levels up to 3 only; ordinary pages have no `post-toc`.

### User Story S4 - Compose pages from data-backed components (Priority: P2)

Publications, notes, the teaching timeline, the talks gallery, curated links and embedded
videos render from structured data through one fence, `:::{.component type="T" items="KEY"}`,
as restrained lists rather than cards.

**Independent Test**: `components` and `collection` prove O11, O17 and O20 to O24, including
build failure on an unknown type or missing key.

**Acceptance Scenarios**:

1. **Given** a component with a registered `type` and an `items` key present in the `items`
   namespace, **When** the page renders, **Then** the markup of that component's obligation is
   emitted, entries in authored order.
2. **Given** an unknown component type or a missing data key, **When** the page renders,
   **Then** the build fails (`BuildError kind=pandoc`, or `kind=config` for an island data key).

### User Story S5 - Write real LaTeX math and diagrams and have them render (Priority: P1)

`$…$`, `\(…\)`, display math, the author's full macro set and `tikzcd`/`tikzpicture` diagrams
render in page bodies and island data alike; transcluded sources splice in as parsed blocks.

**Why this priority**: The design request singles out MathJax integration and custom macros.

**Independent Test**: The kernel tests `build`, `transclude`, `pandoc-config` and
`tikz-failure` prove O5, O10, O26 and O28 with the author's configured macro manifest and
pandoc tree.

**Acceptance Scenarios**:

1. **Given** the configured `mathjax_macro_manifest`, **When** any page builds, **Then** the
   extracted macro map is injected into the page head once, and a failed extraction fails the
   build.
2. **Given** a `tikzcd` block, **When** the page renders, **Then** the page contains the
   compiled inline SVG; a failed `lualatex` or `pdf2svg` step fails the build naming the page.
3. **Given** `:::{.include path=...}` pointing outside `content/`, **When** the page renders,
   **Then** the build fails.

### User Story S6 - Control navigation from content, not code (Priority: P2)

The navbar comes from a data file the author owns and may point at routes, a CV PDF or off-site
URLs.

**Independent Test**: `nav` and `links` prove O7 and O12.

**Acceptance Scenarios**:

1. **Given** a well-formed `navigation.toml`, **When** pages render, **Then** they contain its
   links, each level ordered by weight.
2. **Given** a malformed `navigation.toml`, **When** the site builds, **Then** the build fails
   with `BuildError kind=nav`; nav targets themselves are checked only by `ssg check`.

### User Story S7 - Prove the site is correct before publishing (Priority: P2)

One gate catches broken internal links, structural HTML defects, runtime browser defects and
math that silently failed to render.

**Independent Test**: `links`, `validate`, `manifest` and `verify` prove O6, O12, O14, O15 and
O27.

**Acceptance Scenarios**:

1. **Given** a built site with a broken internal link or a structural defect, **When**
   `ssg check` runs, **Then** it reports each finding with its page and exits nonzero.
2. **Given** a page whose rendered math retains a literal control sequence, **When**
   `ssg verify` runs, **Then** it reports `undefined-macro` for that page.

### User Story S8 - Preview and deploy locally, safely (Priority: P2)

The author previews the built site over HTTP and deploys it as a directory mirror; deploy
refuses to publish a broken page.

**Independent Test**: `serve` and `deploy` prove O13 and O19; `verify` with the deploy gate
proves O27.

**Acceptance Scenarios**:

1. **Given** a built `dist/`, **When** `ssg serve` handles `/p/`, **Then** it returns
   `dist/p/index.html` as `text/html`; an unknown path returns 404.
2. **Given** any verification finding, **When** `ssg deploy DIR` runs, **Then** it exits 1 and
   `DIR` is unchanged; otherwise `DIR` mirrors `dist/` exactly (`rsync -a --delete`).

### User Story S9 - Keep visual identity out of the engine (Priority: P3)

The site's look lives in the content site's selected pandoc design layer, so changing the theme
never means editing the generator.

**Independent Test**: `theme` proves O18: the selected layer's `assets/**` is copied
byte-identical and recorded as `theme` entries.

**Acceptance Scenarios**:

1. **Given** `--pandoc DIR` naming a design layer, **When** the site builds, **Then** that
   layer's templates, defaults, filters and assets are used and the bundled `pandoc/` tree is
   not.

### Edge Cases

- Markdown carrying `site.page: true` inside an opaque passthrough subtree is copied, not
  compiled (O1).
- A page route override that collides with an asset path fails the build like a page/page
  collision (O2).
- A nav `href` to an off-site URL or a passthrough PDF is valid; only `ssg check` judges link
  integrity (O7, O12).
- Undefined MathJax macros do not produce `<mjx-merror>`; only the leftover-control-sequence
  scan of O27 finds them.
- Two screenshot routes that flatten to one filename get numbered suffixes (O29, README
  "Screenshot filenames").

## Requirements *(mandatory)*

### Functional Requirements

The obligations below are the functional requirements. Each is proved by real-pandoc,
real-fixture `bun test` suites that fail without the feature and pass with it; there are no
mocks or skips.

#### O1 — Classification totality and exclusivity

Every file under `content/` is classified into exactly one of: `reserved`
(underscore-prefixed control paths), `page` (markdown with `site.page: true` frontmatter),
`asset` (everything else, including non-opt-in markdown), `opaque` (files inside declared
passthrough subtrees). Non-opt-in markdown is never compiled. Files inside opaque subtrees
are never compiled even if they carry the page marker.

#### O2 — Deterministic, injective routing

- `content/index.md` → `dist/index.html`
- `content/foo.md` → `dist/foo/index.html`
- `content/a/b/index.md` → `dist/a/b/index.html`
- A page may override its route only via a validated `site.route` field.
- Two sources claiming one output path = build failure (page/page and page/asset collisions
  both detected), with both sources named.

#### O3 — Fail-fast schema validation

Opt-in pages declare `site.schema`. Unknown schema id, missing required fields, or unknown
fields → build fails naming the file and the violation. Non-opt-in markdown is never
validated. A failing page fails the whole build (no partial output).

#### O4 — Content-mirror fidelity

Every non-reserved asset file appears byte-identical in `dist/` at the same relative path.
Opaque subtrees are copied verbatim with structure preserved. No reserved file leaks into
`dist/`.

#### O5 — Rendering contract

Each page renders to standalone HTML through pandoc using its type's template: title present,
body markdown converted (headers, emphasis, links), TeX math wrapped for MathJax, the
site-wide math macro set extracted under O26 injected into the page head exactly once.
MathJax loads on every page (not gated on the page containing pandoc-level math, so
island-authored math still typesets), and its config recognizes **both** `$…$` and `\(…\)`
inline (and `$$…$$` / `\[…\]` display) delimiters — one math path for page content and island
data alike. The `normalize_math` filter (ported from `~/.pandoc`) normalizes displayed
equations into `align*` environments (`align` when a `\label` is present), not bare `\[ \]`;
inline math stays pandoc's `\( \)`.

#### O6 — Manifest as single contract

Build emits `site-manifest.json` enumerating every route (source, url, output, type, schema)
and every passthrough copy. Manifest ↔ `dist/` is a bijection: every emitted file is
accounted for, every manifest entry exists on disk.
The manifest carries `schemaVersion: 2`: routes, passthrough copies and generated entries
(kinds `data`, `island`, `theme`) record their dependencies (source page, registry file,
template, defaults, filter, data key, theme asset, macro manifest, island entry) with the
authored path and origin (`pandoc` or `content`), not the machine-specific resolved path.

#### O7 — Navigation is config-driven

Nav is pure config: `content/_data/navigation.toml` declares an ordered list of `[[main]]`
entries (`title`, `weight`, and `href` or a non-empty `children` list of entries of the same
shape). A missing file means an empty nav. The SSG's only job is to validate that config's
*shape* (malformed TOML, an unknown or missing field, or an entry with neither `href` nor
children → `BuildError kind=nav`, fail loud) and expose it as the pandoc `nav` template
variable, each level ordered by `weight`; the template's `$for(nav)$`
populates the navbar. The build does **not** gate nav *targets* — an `href` may point at an
on-site route, a passthrough asset (e.g. a CV PDF), or an off-site URL. Nav-link **integrity**
is covered by the general link checker (O12). Rendered pages contain the nav links.

#### O8 — Directory-inferred defaults

`content/_site.toml` maps directory globs to page types (template + schema). A page in a
mapped directory needs only `site.page: true` plus the schema's required fields;
type/template are inferred. Explicit frontmatter beats inference.

#### O9 — CLI scaffolding and build entry

`ssg build` runs the full pipeline. `ssg new post "Title"` (and analogous scaffolds) produce
files that pass validation and build without edits. Scaffolds and builds go through the same
compiler path.

#### O10 — Transclusion safety (stretch)

`:::{.include path=...}` splices pandoc-parsed blocks from the referenced file. Paths
escaping `content/` are a build failure.

#### O11 — Data-backed components

A `::: {.component type="T" ...}` fenced div is expanded by a pandoc Lua filter into HTML
built from the `items` data namespace: `content/_data/items.yaml` together with any
`content/_data/items/**/*.yaml`, merged, with a key defined in two files failing the build
(`BuildError kind=config`) naming both files. Every named namespace `_data/<name>.yaml` and
`_data/<name>/**/*.yaml` is passed to the filter as a JSON sidecar referenced by the
`data_path` metadata field, so embedded card markdown is not mangled by pandoc's metadata
parser. All data-backed components reference their collection via a uniform
`items="KEY"` attribute. `type="feature-row"` renders a `.feature-row` grid of
`.feature-card`s; each card's `excerpt` is rendered as markdown and `title` as inline markdown
(so card titles may carry math); a card with empty `url` emits no link. An unknown component
type or a missing data key aborts the build (`BuildError kind=pandoc`). Implemented in
`pandoc/filters/components.lua`; the `/writing/` (feature-row) migration is its stress test.
(Media grids are O23 `media-gallery`, which superseded the original `gallery`.)

#### O12 — Internal link integrity (manifest-consuming)

A link checker consumes the built `dist/` plus the manifest and reports every broken
site-internal link: any `href`/`src` beginning with `/` in rendered HTML that resolves to
neither a manifest route url, a passthrough output, nor an existing file under `dist/`.
External links (`http(s):`, `mailto:`, protocol-relative `//`), in-page fragments (`#…`), and
empty hrefs are out of scope. Reporting is non-fatal to `build`; `ssg check` exits nonzero
when any internal link is broken (CI gate). Each broken link is reported with its source page
and target.

#### O13 — Preview server

`ssg serve --out DIR [--port N]` serves a built `dist/` over HTTP: a request for `/p/` returns
the bytes of `dir/p/index.html` with a `text/html` content-type, `/` returns
`dir/index.html`, a real asset path returns its bytes with a sensible content-type, and an
unknown path returns 404. The server is a thin static file server over the already-built tree;
it neither compiles nor mutates `dist/`.

#### O14 — Structural site validation

A manifest-driven validator (`src/site/validate.ts`) checks every rendered route's output HTML for
issues a successful build does not catch: `missing-doctype`, `missing-main`, `empty-title`,
`leftover-liquid` (`{% … %}` survived migration), `leftover-kramdown` (`{: … }` survived).
`ssg check` runs this alongside the O12 link check and exits nonzero if either reports
anything, so a content repo's `just check` is a single strong gate before pushing/deploying.

#### O15 — Browser-level verification

`ssg verify` builds, starts the preview server, and drives a headless Chromium
(`src/verify.ts`, Playwright) over every manifest route, reporting runtime defects no static
check catches: `http-error`, `missing-main`, `missing-nav`, `unresolved-markup`
(Liquid/kramdown visible in the live DOM), `mathjax-error` (`<mjx-merror>` — e.g. an undefined
macro), `console-error` (genuine JS errors; failed-subresource noise filtered), `page-error`
(uncaught exceptions). Navigation uses `domcontentloaded` (real pages embed never-idle
iframes) with a bounded settle only when math is present. Playwright is a packaged
dependency; the Chromium browser it drives must be installed in the environment
(`bunx playwright install chromium`).

#### O16 — Interactive blog-index island (Svelte/Vite)

A `::: {.component type="blog-index"}` fenced div is the first **interactive island**: a
client-hydrated Svelte component, not static Lua-rendered HTML. When (and only when) a page
uses this component, the build:

- emits `dist/blog/posts.json` enumerating every `blog-post.v1` page's metadata (`title`,
  `date`, `url`, `tags`), ordered newest-`date`-first;
- bundles the SSG-owned island source (`islands/blog-index/`) via Vite + the Svelte plugin
  into a stable, self-contained ES module at `dist/assets/islands/blog-index.js` (no content
  hash — the Lua filter emits a fixed script src);
- the Lua filter expands the placeholder into a mount point
  `<div id="blog-index" data-posts="/blog/posts.json">` plus
  `<script type="module" src="/assets/islands/blog-index.js">`.

The island fetches its `data-posts` URL and renders a post list with **client-side search plus
tag and category filtering** (the replacement for the dropped tag/year/category archive
pages). `blog-post.v1` carries optional `tags` and `categories` (string[] each); both flow
into `posts.json` and become facets. Both generated files are recorded in a manifest
dimension `generated[]` so O6's bijection still holds
(`dist == manifest.json ∪ routes ∪ passthrough ∪ generated`); O12 resolves their internal
links as on-disk files. Vite, svelte and the Svelte Vite plugin are packaged
dependencies of `pandoc-ssg`. The island's entry, output, data output, data source and mount
id are declared in the registry (`[islands."blog-index"]` in `pandoc/registry.toml`).

#### O17 — Embed components (attribute-driven, no data sidecar)

Some components carry their content inline as fenced-div attributes rather than keys into
`_data/items.yaml`. `type="video"` with `provider` + `id` attributes expands (in
`components.lua`) to a responsive iframe embed: `provider="youtube"` →
`https://www.youtube.com/embed/<id>` inside a `.responsive-embed` wrapper. An unknown
`provider`, or a missing `id`, aborts the build (`BuildError kind=pandoc`). This is the
migration target for Jekyll's `{% include video id=… provider=… %}`.

#### O18 — Theme asset emission

The generator copies the selected Pandoc design layer's static theme tree
(`<pandocDir>/assets/**`) byte-identical into `dist/assets/**`, and records each emitted file
in `manifest.generated` (kind `theme`) so O6's bijection still holds. Every rendered page
links whatever stylesheet(s) its selected Pandoc template declares. Emission is unconditional
for selected theme assets, unlike the blog-index island (O16) which emits only when used.

Site visual identity does **not** belong to the generic `pandoc-ssg` kernel. It belongs to the
content site's selected Pandoc design layer or an explicit theme package passed through
`--pandoc`. The bundled `pandoc/` tree is a starter/default design layer, not the canonical
home for ongoing site-specific Tufte/Pico, typography, navbar, or page-chrome decisions. If a
future task concerns the current website's aesthetic, first verify whether the target is the
content repo's design layer rather than the packaged default theme.

#### O19 — Deploy (generate + mirror to a directory)

`ssg deploy DIR` runs the full build, then mirrors the built `dist/` into the target directory
`DIR` with `rsync -a --delete`: every built file appears in `DIR` byte-identical, and any file
in `DIR` that is not in the build is removed (no stale artifacts). The deploy surface is
exactly this — a local directory mirror; the tool does not configure web servers, remote
hosts, or DNS (the user owns those). rsync is a required external dependency; a missing rsync
or a nonzero rsync exit fails loudly (`BuildError kind=deploy`), never a partial or silent
copy.

#### O20 — Filterable collection island

`::: {.component type="collection" items="KEY"}` is an interactive island that renders the
`items.yaml` array under `KEY` as a **quiet filterable list** (the Notes index that folds
Writing+Talks): client-side search + category facet + tag facet, rendered as a restrained list
— each item is `{title, category, description, tags[], links[]{label,href}}`: the title is a
plain label and each link renders as its own labeled anchor (e.g. PDF · HTML), preserving
every artifact (format mirrors, multi-instructor note sets) — NOT cards/badges/tag-pills (per
the aesthetic doctrine). Item titles/descriptions may carry math; the island re-typesets its
rendered DOM with the page's MathJax (the one math path) on hydration and after each filter
change. The build emits `dist/_collections/KEY.json` for each referenced key (unknown key →
`BuildError kind=config`), bundles the shared `collection` Svelte island to
`assets/islands/collection.js` (the generalized `buildIsland`, packaged vite/svelte), and records both in `manifest.generated`. Shares island machinery with the blog-index
(O16).

#### O21 — Timeline component (restrained dated list)

`::: {.component type="timeline" items="KEY"}` is a static (Lua-rendered) data-backed
component for **teaching and activities**: it renders the `items.yaml` array under `KEY` as a
**clean dated list**, NOT an icon/card visual timeline. The placeholder expands to a
`<ul class="timeline">` of `<li class="timeline__entry">` items, one per data entry **in
authored order** (the author owns chronology; the filter does not re-sort). Each entry carries
a `<span class="timeline__date">` (escaped plain text — the defining field) and a
`<span class="timeline__title">` rendered as inline markdown; an optional `detail` renders as
inline markdown, emitted only when present. An entry with empty/missing `date`, or an unknown
items key, aborts the build (`BuildError kind=pandoc`). Shares the `_data/items.yaml`
JSON-sidecar machinery with feature-row/papers (O11).

#### O22 — Papers component (bibliographic list, expandable abstracts)

`::: {.component type="papers" items="KEY"}` is a static (Lua-rendered) data-backed component
for the publications page: a **restrained bibliographic list, NOT cover-image cards** (class
names `paper`/`paper-title`/`paper-meta`/`abstract-toggle`/`abstract`). The placeholder
expands to a `<ul class="papers">` of `<li class="paper">`, one per entry **in authored
order**:

- `<span class="paper-title">` — `title` as inline markdown (math/emphasis capable). Empty/
  missing `title` aborts the build.
- `<div class="paper-meta">` — present fields among `authors`, `year`, `venue`, and the arXiv
  link joined by `·` (no leading/trailing/doubled separators). `arxiv` may be a bare id
  (`2312.03638` → `https://arxiv.org/abs/2312.03638`, text `arXiv:2312.03638`) or a full URL.
- `<details class="paper-abstract">` with a `<summary class="abstract-toggle">` and the
  `abstract` rendered as block markdown — a native JS-free expandable abstract, emitted only
  when `abstract` is present.

An unknown items key aborts the build (O11). Shares the JSON-sidecar machinery with
feature-row/timeline.

#### O23 — Media-gallery component (static media grid; supersedes gallery)

`::: {.component type="media-gallery" items="KEY"}` is a static (Lua-rendered) data-backed
component that **replaces the original `gallery`** (O11). It renders the `items.yaml` array
under `KEY` as a restrained `<div class="media-gallery">` grid of
`<figure class="media-gallery__item">`, one per item **in authored order**. It is a **static
grid with no client-side filter** (filters are the wrong atmosphere for a math-research site);
each item's optional `tags` are emitted only as a `data-tags` attribute (space-joined). Each
item has a `type`:

- `type="image"` → `<img class="media-gallery__image" src=… alt=…>`; an optional `href` wraps
  the image in `<a class="media-gallery__link">`.
- `type="video"` → reuses the O17 YouTube embed inside the figure (one embedding path).

An optional `caption` renders as inline markdown in a `<figcaption>`. An unknown (or missing)
item `type`, or an unknown items key, aborts the build (`BuildError kind=pandoc`). `/talks/`
migrates from `gallery` to `media-gallery` at the content-wiring step.

#### O24 — Link-group component (curated external links)

`::: {.component type="link-group" items="KEY"}` is a static (Lua-rendered) data-backed
component for curated **external** link lists. Unlike array-shaped components, `items[KEY]` is
a **group object**: `{ title?, description?, links: [ { label, href, note? } ] }`. It renders a
restrained `<section class="link-group">`: an optional `<h2 class="link-group__title">`, an
optional `<p class="link-group__description">` (inline markdown), and a
`<ul class="link-group__links">` with one `<li>` per link **in authored order** — an
`<a href>` around the `label` (inline markdown) and, when present, a
`<span class="link-group__note">` after an em-dash. A link with empty/missing `href`, or an
unknown items key, aborts the build (`BuildError kind=pandoc`).

#### O25 — Blog-post table of contents

A blog post (`blog-post.v1`, rendered via `blog.html`) emits an in-page **table of contents**
built by pandoc's own `--toc` (`toc: true`, `toc-depth: 3` in `blog.yaml`), wrapped by the
template in a `<nav class="post-toc">`. The TOC lists body headings down to **level 3** with
links to their auto-generated anchors; a level-4+ heading still renders in the body (with its
id) but is **not** listed. Only blog posts get a TOC — ordinary pages (`page.html`) carry no
`post-toc`. This is pandoc templating, not SSG logic.

#### O26 — MathJax macros are extracted live, never vendored

The site-wide MathJax macro set is generated at every build from the author's canonical LaTeX
macro sources — never stored in the SSG or content. A declarative manifest, named by
`mathjax_macro_manifest` in `$XDG_CONFIG_HOME/pandoc-ssg/config.toml` (static configuration
with no runtime default and no CLI flag; for the author,
`~/.pandoc/styles/macros/mathjax-sources.txt`), declares *which* `.tex` files feed MathJax.
The selected pandoc directory ships the extraction *script* (`bin/extract_mathjax_macros.py`,
bundled as `pandoc/bin/extract_mathjax_macros.py`, PEP723/uv) that parses
`\newcommand`/`\def`/`\DeclareMathOperator` and emits the MathJax 3 `tex.macros` map.
`build.ts generateMathMacros` runs it each build with `uv run` and fails loudly
(`BuildError kind=config`) on any error (missing configuration, uv, script, manifest or listed
file, or malformed output) — no silent empty fallback. The
`~/.pandoc` recipe (`generate-mathjax-config.py`) reads the **same** manifest, so both
consumers stay in lock-step. **Why this exists:** the live derived-AG page rendered the
author's globals (`\GG`/`\et`/`\spec`/`\tensor`) as literal text because the build injected a
vendored 12-macro yaml; the live source has 1476. The vendored yaml is deleted from both
repos.

#### O27 — Rendered-math QC gate; deploy refuses broken pages

Undefined macros do NOT raise `<mjx-merror>` in MathJax v3 — they render as a literal
`\controlSequence` inside the container (61/154 on the live derived-AG page, all undetected by
the prior merror-only check). `verifySite` (O15) now scans every rendered
`mjx-container`/`span.math` for a leftover `\[a-zA-Z]+` and reports an `undefined-macro`
finding; correctly typeset math is glyph-only. `ssg deploy` browser-verifies the built tree
and **aborts (exit 1, nothing published)** on any verify finding — broken pages cannot reach
the live web root.

#### O28 — tikzcd/tikzpicture diagrams render to inline SVG

q.uiver/tikz diagrams are authored as `\begin{tikzcd}...\end{tikzcd}` (and
`\begin{tikzpicture}`) blocks. Pandoc parses them as raw-LaTeX RawBlocks that the HTML writer
silently drops, so the diagrams vanish. The build runs the author's canonical
`${PANDOC_DIR}/filters/tikzcd.lua` from the `pandoc_home` named in
`$XDG_CONFIG_HOME/pandoc-ssg/config.toml` (the bundled `pandoc/defaults/page.yaml` chain is
`transclude.lua`, `${PANDOC_DIR}/filters/convert_amsthm_envs.lua`, `amsthm_label.lua`,
`${PANDOC_DIR}/filters/tikzcd.lua`, `components.lua`, `normalize_math.lua`), which compiles
each block (lualatex → pdf2svg, hash-cached in `<pandoc_home>/figures/rendered/`) and inlines
the SVG. `pandoc.ts` sets `PANDOC_DIR=<pandoc_home>` in the pandoc subprocess so the filter
finds its standalone template + TikZ styles, and reports a failed compile
(`[tikzcd] lualatex failed` or `[tikzcd] pdf2svg failed`) as `BuildError kind=pandoc`. Build
dependency: `lualatex` + `pdf2svg`.

#### O29 — Full-page screenshot capture

`ssg shots [--out DIR] [--shots DIR]` builds, serves the tree, and drives headless Chromium
over every manifest route, writing one **full-page PNG per route** into the shots directory
(default `./shots`, kept out of `dist/` so the O6 manifest bijection is unaffected). Filenames
are deterministic from the route url (`/` → `index.png`, `/a/b/` → `a-b.png`). Coverage is
total — one valid PNG per route, no route skipped — and math settles before capture so rendered
equations appear in the image. Reuses the O13 preview server and the O15 browser machinery;
Playwright is the same packaged dependency as O15. The images are the artifact to
*inspect*; generating them is not by itself verification.

#### C1 — Registry foundation

Page types, schemas, directory-to-type rules, component handlers, islands and generated
artifacts are declared in the bundled `pandoc/registry.toml`, which a content site's
`content/_site.toml` extends. A component handler names a built-in `handler` id or a
content-owned Lua `module`; a module returns a function or `{ render = function(...) }` and
receives the component attributes, the `items` namespace (nil when absent), the content root,
the registry metadata and the map of all named data namespaces. Malformed registry entries,
unknown filter paths, handlers that reference an unknown island or a missing Lua module, page
schemas without a required `title`, and a missing bundled registry fail before any page
renders. Proved by `tests/registry.test.ts`.

#### C2 — Shared pandoc-config provenance

`pandoc_home` names the root of its own Git worktree. `ssg pandoc-config print` reports the
current shared pandoc-config version and the site's last verified version;
`ssg pandoc-config bump` updates the site's `pandoc-config.known-good` marker and refuses when
that checkout has staged, unstaged or untracked (non-ignored) changes, leaving the marker
unchanged. Ordinary builds use the live checkout. Proved by `tests/pandoc-config.test.ts`.

### Key Entities

- **Content directory**: the author's `content/`; classified into `reserved`, `page`, `asset`
  and `opaque` (O1).
- **Page**: an opt-in markdown file with a page type, schema, template and route (O2, O3, O8).
- **Design layer**: the pandoc directory selected with `--pandoc` (default: the bundled
  `pandoc/`), holding templates, defaults, filters, `assets/` and `registry.toml` (O18, C1).
- **Data namespace**: the merged YAML mappings under `_data/<name>.yaml` and
  `_data/<name>/**/*.yaml`; `items` backs components (O11).
- **Manifest**: `dist/site-manifest.json`, schema version 2 (O6).
- **Application configuration**: `$XDG_CONFIG_HOME/pandoc-ssg/config.toml` with `pandoc_home`
  and `mathjax_macro_manifest` (O26, O28, C2).

## Success Criteria *(mandatory)*

- **SC-001**: Every page of the target site builds from `content/` without editing generator
  code (design request; P10 of the constitution).
- **SC-002**: The manifest and `dist/` are a bijection on every build (O6).
- **SC-003**: `ssg deploy` never publishes a tree with a verification finding (O27).
- **SC-004**: Every test in `tests/` names the obligation it proves.

## Assumptions

- Pandoc 3.6 or later, uv, lualatex, pdf2svg, rsync and a Chromium for Playwright are installed
  where the corresponding commands run (README "Requirements").
- The author's canonical LaTeX macro sources and TikZ filter live in the `pandoc_home` checkout
  (`dzackgarza/pandoc-config`).

## Open decisions and tracked work

These issues own work that may change this specification. Until each is decided, the
obligations above describe the shipped behavior.

- [#29](https://github.com/dzackgarza/pandoc-ssg/issues/29): replace the custom engine with
  Eleventy's custom-language support while preserving the CLI, content contracts, templates,
  filters, macros and components. The obligations above are that contract.
- [#28](https://github.com/dzackgarza/pandoc-ssg/issues/28): delete the duplicate LaTeX macro
  parser in favor of the pandoc-config generator (affects O26).
- [#12](https://github.com/dzackgarza/pandoc-ssg/issues/12): versioned generator-to-content
  contract; [#13](https://github.com/dzackgarza/pandoc-ssg/issues/13): centralize pandoc-config
  provenance (C2); [#3](https://github.com/dzackgarza/pandoc-ssg/issues/3) and
  [#7](https://github.com/dzackgarza/pandoc-ssg/issues/7): blast radius and decoupling (S9).
- [#19](https://github.com/dzackgarza/pandoc-ssg/issues/19): orphan pages;
  [#21](https://github.com/dzackgarza/pandoc-ssg/issues/21): Quarto-book parity;
  [#22](https://github.com/dzackgarza/pandoc-ssg/issues/22): reproducibility;
  [#9](https://github.com/dzackgarza/pandoc-ssg/issues/9): markdown lint;
  [#10](https://github.com/dzackgarza/pandoc-ssg/issues/10): theme substrate research.

Non-goals from [#11](https://github.com/dzackgarza/pandoc-ssg/issues/11): no tag, year or
category archive pages; deploy is a local `rsync` mirror only; visual identity is not in the
kernel.

## Migration record

Wiki statements that the code at `01804b7` contradicts were corrected in the text above:

| Obligation | Wiki said | Code shows | Evidence |
| --- | --- | --- | --- |
| O5 | macros come from `content/_data/math-macros.yaml` | macros come only from the O26 extraction; no source reads `math-macros.yaml` | `src/build.ts` `generateMathMacros`; no match for `math-macros` under `src/` |
| O7 | `[[main]]` entries are flat `title`, `href`, `weight` | entries may nest `children`; an entry needs `href` or non-empty `children`; each level sorted by weight; missing file is an empty nav | `src/site/nav.ts` |
| O11 | sidecar named by `items_path`; data only from `_data/items.yaml` | sidecar named by `data_path`; namespaces merge `_data/<name>.yaml` and `_data/<name>/**/*.yaml`; duplicate keys fail with `kind=config` | `src/build.ts` `discoverDataSourceNames`, `mergeDataMapping`; `pandoc/filters/components.lua` |
| O14 | validator at `src/validate.ts` | `src/site/validate.ts` | source tree |
| O15, O29 | Playwright is an optional peer dependency loaded by dynamic import | Playwright is a dependency imported statically; only the browser binary must be installed | `src/verify.ts`, `src/shots.ts`, `package.json` |
| O16, O20 | vite and svelte are optional peer dependencies | packaged dependencies; islands declared in `registry.toml` | `src/islands.ts`, `package.json`, `pandoc/registry.toml` |
| O26 | manifest default via `--mathjax-macros` CLI flag | static `mathjax_macro_manifest` in `$XDG_CONFIG_HOME/pandoc-ssg/config.toml`, no default, no flag | `src/config.ts`, README "Configuration" |
| O28 | `~/.pandoc/filters/tikzcd.lua` via `${HOME}`; pdflatex; `PANDOC_DIR=~/.pandoc` | `${PANDOC_DIR}/filters/tikzcd.lua` with `PANDOC_DIR=<pandoc_home>`; lualatex; failures reported as `kind=pandoc` | `pandoc/defaults/page.yaml`; `src/pandoc.ts`; `filters/tikzcd.lua` in `dzackgarza/pandoc-config` |

Two statements on the wiki page `Design-Deviations` are also stale: blog posts do have their own
schema (`blog-post.v1` in `pandoc/registry.toml`), and MathJax configuration is not built from
`_data/math-macros.yaml`. In the same commit as this specification, README's requirement table
was corrected from pdflatex to lualatex and the `math-macros.yaml` line was removed from its
content layout.

O6 gained the description of manifest schema version 2, and C1 and C2 were added for the
registry and pandoc-config behaviors that the wiki did not cover and that `tests/registry.test.ts`
and `tests/pandoc-config.test.ts` already prove.
