# Architecture: Pandoc static site generator

Inspected repository: `dzackgarza/pandoc-ssg`. Source revision: [`c5469b504d3be02f9d143d59431d76559e394090`](https://github.com/dzackgarza/pandoc-ssg/tree/c5469b504d3be02f9d143d59431d76559e394090). Inspection date: 2026-12-11.

Builds a supplied content tree into a static website by validating registry and page metadata, rendering documents through Pandoc, bundling declared Svelte islands, and activating a staged output tree with a dependency manifest. The same CLI exposes structural checks, browser verification, screenshots, preview serving, scaffolding and rsync deployment.

Repository-owned generator and design layer. Pandoc, the user-configured pandoc-config checkout, Vite/Svelte, Playwright, lychee and rsync are external engines. The macro extractor is a bundled script described in its source as vendored; it reads the configured external macro manifest instead of carrying a macro corpus.

This is a source-derived account of the implemented system. The source links are immutable. The model describes code structure and configured behavior; no application build, external service, or workload was executed for this documentation change.

## Navigation

- [Canonical LikeC4 model](docs/architecture/model.c4)
- [Generated diagrams and model navigation](docs/architecture/README.md)
- [Native JSON model](docs/architecture/model.json)
- [Tracked source ownership census](docs/architecture/source-files.csv)

## Entrypoints and composition

`pandoc-ssg` is the Bun executable src/cli.ts. Command handlers implement build, check, verify, serve, shots, deploy, new, and pandoc-config print/bump. Build/check/verify/deploy share content, design-layer and output path options; application configuration supplies the external Pandoc home and macro manifest. [package.json](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/package.json); [src/cli.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/cli.ts); [src/config.ts:loadAppConfig](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/config.ts)

## Subsystems and responsibilities

| Model element | Responsibility and owned state | Implementation |
| --- | --- | --- |
| `project.cli` — Command dispatch and scaffolding | Parses CLI arguments, creates registry-defined new content, invokes build/check/live preflight/preview/screenshot/deployment handlers, and reports BuildError diagnostics. | [src/cli.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/cli.ts) |
| `project.config` — Registry and content contracts | Loads bundled registry.toml plus required content _site.toml; merges page types, schemas, filters, component handlers, islands and passthrough roots; validates referenced files and XDG application configuration. State: XDG pandoc-ssg/config.toml and content _site.toml are inputs; no application database. | [src/config.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/config.ts); [src/content/schemas.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/content/schemas.ts); [src/types.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/types.ts) |
| `project.build` — Build kernel | Coordinates scan/classification, page planning, navigation/data loading, macro extraction, document rendering, island discovery, generated artifacts, provenance observation and output activation. | [src/build.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/build.ts) |
| `project.build.orchestration` — Build orchestration | Owns build/buildWithPandocConfig entrypoints and sequences planning, data loading, rendering and artifact activation. | [src/build.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/build.ts) |
| `project.build.plan` — Content scan and route planning | Scans all content paths, classifies reserved/passthrough/opt-in page/asset inputs, validates frontmatter, resolves page types and URL overrides, computes output paths and rejects collisions. | [src/content/classify.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/content/classify.ts); [src/site/scan.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/site/scan.ts); [src/site/routes.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/site/routes.ts) |
| `project.build.data` — Navigation, data and dependency manifest | Loads sorted navigation and named YAML _data mappings, rejects duplicate keys, derives blog chronology/excerpts, and records source, registry, filter, template, macro and island dependencies in schema-version-2 site-manifest.json. | [src/build.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/build.ts); [src/site/nav.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/site/nav.ts) |
| `project.build.activation` — Staged artifact production and activation | Writes rendered pages, copies passthrough/theme files, emits island data/bundles and site-manifest.json into a staging tree. Renames the old output to backup, activates staging, restores backup on activation failure, and removes temporary trees. State: Persistent output website and dependency manifest; staging and backup directories have explicit lifecycle handling. | [src/build.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/build.ts) |
| `project.render` — Document rendering layer | Owns the Pandoc adapter, filters, document templates and math setup that turn source documents and structured metadata into HTML. | [src/pandoc.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/pandoc.ts); [pandoc/defaults/page.yaml](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/pandoc/defaults/page.yaml) |
| `project.render.adapter` — Pandoc process and metadata bridge | Resolves registry-owned defaults/templates/filters; writes temporary YAML metadata, JSON data and component registry; sets PANDOC_DIR; spawns Pandoc; checks process/figure errors; removes temporary files. | [src/pandoc.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/pandoc.ts) |
| `project.render.components` — Component expansion and island mount generation | Expands .component divs through registered built-in feature-row/timeline/papers/video/media-gallery/link-group/collection/blog-index handlers or a configured Lua module. Produces HTML and data-ssg-island mounts, using named content data. | [pandoc/filters/components.lua](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/pandoc/filters/components.lua) |
| `project.render.documents` — Transclusion, math and document templates | Expands include divs relative to source with normalized content-root containment; inserts theorem/proof labels; normalizes display math; supplies page/blog templates and theme styles. Defaults also select theorem and TikZ filters from external PANDOC_DIR. | [pandoc/filters/transclude.lua](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/pandoc/filters/transclude.lua); [pandoc/filters/amsthm_label.lua](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/pandoc/filters/amsthm_label.lua); [pandoc/defaults/page.yaml](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/pandoc/defaults/page.yaml) |
| `project.render.macros` — Macro-source extraction | Reads a line-based external macro-file manifest, parses supported TeX command/operator definitions, adds explicit shims, deduplicates first definitions, and emits a MathJax macro map validated by the build. Ownership: Bundled extractor identified as vendored in its source; macro definitions themselves are external configured inputs. | [pandoc/bin/extract_mathjax_macros.py](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/pandoc/bin/extract_mathjax_macros.py); [src/build.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/build.ts) |
| `project.islands` — Client island build and state | Bundles only islands discovered in rendered HTML with Vite/Svelte and emits stable registry-defined JavaScript paths. Browser islands fetch generated JSON and own reactive search/category/tag state; blog filters synchronize URL query parameters; collection updates ask the page MathJax instance to typeset newly rendered DOM. State: In-memory island data/filter state; blog filters are reflected in URL query parameters. | [src/islands.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/islands.ts); [islands/blog-index/BlogIndex.svelte](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/islands/blog-index/BlogIndex.svelte); [islands/collection/Collection.svelte](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/islands/collection/Collection.svelte) |
| `project.delivery` — Preview, verification and deployment | Owns local static serving, HTML/link checks, live browser verification, screenshots, dependency-version observations and deployment gates. | [src/serve.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/serve.ts); [src/verify.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/verify.ts); [src/deploy.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/deploy.ts) |
| `project.delivery.validation` — Static and served validation | Checks manifest pages for HTML landmarks and unexpanded markup, normalizes lychee offline/served link reports, opens every route in Chromium, and collects HTTP, console, page and math-rendering findings. Screenshots use route-derived names and a controlled browser lifecycle. | [src/site/validate.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/site/validate.ts); [src/site/links.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/site/links.ts); [src/verify.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/verify.ts) |
| `project.delivery.preview` — Static preview and mirror deployment | Creates an HTTP server backed by sirv for the built output; returns its selected port and stop method. Deployment creates the target directory and runs rsync -a --delete after CLI preflight. | [src/serve.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/serve.ts); [src/deploy.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/deploy.ts); [src/cli.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/cli.ts) |
| `project.delivery.provenance` — Pandoc configuration provenance | Reads Git version/dirty input fingerprints of the configured pandoc-config checkout, compares it with the content known-good marker, reports divergence and writes an updated marker only through the bump command. State: Known-good marker in the content tree; build observes external checkout state before and after rendering. | [src/pandoc-config.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/pandoc-config.ts) |
| `project.engineering` — Build, tests and authoring tooling | Declares Bun package/dependencies and TypeScript configuration; carries the shell/Bun integration suite, content/HTML/data fixtures and development configuration. The .envrc entry sources the user home environment file. | [package.json](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/package.json); [tsconfig.json](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/tsconfig.json); [tests/run.sh](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/tests/run.sh) |

## Concrete execution and data flows

### Build planning and publication

The kernel loads the bundled/content registries, scans every content file, classifies it, validates opt-in pages and rejects route collisions. It loads navigation and named YAML data, derives the macro map and renders each page through Pandoc. Only declared islands actually found in HTML receive bundles/data. HTML, passthrough files, theme assets, island artifacts and a dependency manifest are written into staging before the output tree is replaced. [src/build.ts:buildResult](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/build.ts); [src/content/classify.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/content/classify.ts); [src/site/routes.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/site/routes.ts); [src/build.ts:replaceOutputTree](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/build.ts)

### Pandoc extension and browser state

The adapter transports navigation, macros, content data and the component registry through temporary files. Lua filters expand includes and registered components, while defaults invoke local or external theorem/TikZ filters. Collection/blog island mounts then fetch build-emitted JSON. Their filtering is browser-local; blog filters update the URL, and collection rendering invokes the page MathJax instance after Svelte DOM updates. [src/pandoc.ts:renderPage](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/pandoc.ts); [pandoc/filters/components.lua](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/pandoc/filters/components.lua); [pandoc/defaults/page.yaml](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/pandoc/defaults/page.yaml); [islands/blog-index/BlogIndex.svelte](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/islands/blog-index/BlogIndex.svelte); [islands/collection/Collection.svelte](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/islands/collection/Collection.svelte)

### Checks, preview and deployment

The CLI can inspect output HTML and run offline lychee checks; live preflight serves the built tree, runs Chromium verification and served-link checking, and stops the server. Screenshots share the manifest/preview route contract. Deployment delegates the final mirror to rsync. The separate provenance command prints or advances the known-good Pandoc configuration marker. [src/cli.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/cli.ts); [src/site/validate.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/site/validate.ts); [src/site/links.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/site/links.ts); [src/verify.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/verify.ts); [src/shots.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/shots.ts); [src/deploy.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/deploy.ts); [src/pandoc-config.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/pandoc-config.ts)

## State, authorization, and process boundaries

The generator is a local tool, not an authenticated content-management service. It operates with caller filesystem/process authority. Configured Lua component modules run via dofile and selected filters run within Pandoc. Transclusion explicitly normalizes target paths and checks lexical containment in the content root; this is the implemented check, not an inferred OS sandbox. [src/cli.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/cli.ts); [pandoc/filters/components.lua:render_custom](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/pandoc/filters/components.lua); [pandoc/filters/transclude.lua:within_root](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/pandoc/filters/transclude.lua)

Persistent state is the external content/configuration, final output tree and known-good marker. Temporary renderer metadata is removed in finally; output staging and backup have explicit activation/restore paths. The static preview uses sirv and exposes a stop handle; Playwright browser/page lifetimes are closed by the verification and screenshot routines. [src/config.ts:loadAppConfig](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/config.ts); [src/pandoc.ts:renderPage](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/pandoc.ts); [src/build.ts:replaceOutputTree](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/build.ts); [src/serve.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/serve.ts); [src/verify.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/verify.ts); [src/shots.ts](https://github.com/dzackgarza/pandoc-ssg/blob/c5469b504d3be02f9d143d59431d76559e394090/src/shots.ts)

## External dependencies

| Boundary | Responsibility outside the repository | Interface |
| --- | --- | --- |
| Pandoc and configured design dependencies | Parses Markdown and executes the selected Lua filter/template chain, including configured external theorem/TikZ filters. | Child process; source files; HTML stdout |
| uv/Python macro execution | Runs the bundled extraction script against the configured macro manifest and TeX sources. | Bun.spawn; JSON stdout |
| Vite and Svelte compiler | Compiles registered browser island entrypoints into ES module bundles. | Programmatic Vite build API |
| Chromium and MathJax runtime | Playwright drives built pages; browser clients load scripts, JSON, images/media and the page MathJax runtime. | HTTP; DOM; browser events |
| Git, lychee and rsync | Provide configuration version inspection, link checking and deployment mirroring. | Argument-array subprocess calls |

## Source coverage and exclusions

The inspected Git tree contains **241 tracked paths**. The CSV assigns **235 implementation, configuration, build, or test paths** to one primary model element each. Cross-cutting calls and shared state appear as relationships in the model. A primary owner is an indexing decision; it is not a claim that the file has only one responsibility. The census is a coverage check, not a claim that every source line was semantically read.

| Classification | Tracked paths |
| --- | ---: |
| build-and-test | 182 |
| documentation | 2 |
| excluded | 4 |
| implementation | 53 |

### Explicit exclusions

| Tracked path or prefix group | Count | Reason |
| --- | ---: | --- |
| `.agents` | 1 | Tracked symlinks to external agent-memory metadata; not executable application source and target contents were not used. |
| `.hermes` | 1 | Tracked symlinks to external agent-memory metadata; not executable application source and target contents were not used. |
| `AESTHETIC-GUIDELINES.md` | 1 | Repository prose, authored content, translation catalog, or asset; not executable architecture source |
| `AGENTS.md` | 1 | Repository prose, authored content, translation catalog, or asset; not executable architecture source |
| `README.md` | 1 | Repository prose, authored content, translation catalog, or asset; not executable architecture source |
| `Static-Site-Generator-Design.md` | 1 | Repository prose, authored content, translation catalog, or asset; not executable architecture source |

All tracked paths were classified before exclusions were counted. Generated source used by the implementation remains in the CSV with a generated role; authored corpora and generated data records are represented by their producer/consumer subsystem rather than expanded into diagram nodes.

## Regenerating the views

The canonical artifact is `docs/architecture/model.c4`. LikeC4 1.61.1 creates the checked-in Markdown/Mermaid and JSON exports. Run from the repository root with Node.js 22.23.3 or newer:

```sh
npx --yes likec4@1.61.1 validate --max-warnings 0 docs/architecture
npx --yes likec4@1.61.1 export markdown docs/architecture
npx --yes likec4@1.61.1 export json --pretty --skip-layout -o docs/architecture/model.json docs/architecture
```

When implementation changes, update semantic responsibilities, source links and relationship evidence first; then regenerate both native exports and the source ownership census.
