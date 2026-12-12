# pandoc-ssg Constitution

Version 1.0.0. Ratified 2026-12-12. Last amended 2026-12-12.

This constitution governs `pandoc-ssg`, a static site generator built on pandoc for one
academic research site whose content lives in a separate content repository. The
requirements below come from the original design request at the top of
[Static-Site-Generator-Design.md](../../Static-Site-Generator-Design.md) (lines 1 to 57, the
author's own words), the roadmap ledger
[#11](https://github.com/dzackgarza/pandoc-ssg/issues/11), the open decision in
[#29](https://github.com/dzackgarza/pandoc-ssg/issues/29), and the obligations O1 to O29
that the repository wiki recorded and that
[specs/001-academic-site-generator](../../specs/001-academic-site-generator/spec.md) now
holds. The rest of `Static-Site-Generator-Design.md` is a chat model's design answer: it is
rationale, not a requirement.

Global defaults in the `dzackgarza/ai` constitution defaults (test tiers, test design,
contribution lessons, feedback loop, cadence, order of development, logging and timing
history) apply here and are not repeated. This document records only what is particular to
this repository.

## Principles

### P1. Pandoc owns rendering

Pages render through pandoc's own templates, variables, metadata and Lua filters. The
generator adds no template language of its own. A transformation that pandoc, a pandoc
filter or a template can express is done there, not in TypeScript.

Source: design request ("Instead of templating languages, you rely heavily on pandoc's
variables, metadata, and templating system, as well as a shipped set of custom filters").

### P2. The content directory is the site

`content/` is exactly what ends up on the site at the same relative paths. A file that is
not an opt-in page is copied byte-for-byte, including markdown that does not opt in.
Declared passthrough subtrees, such as standalone sub-sites, are copied verbatim and never
compiled. The author edits the site by pointing an editor at `content/`; no page needs
generator internals.

Source: design request ("the content directory is EXACTLY what is intended to end up on
the site", the `syllabus.md`/`syllabus.pdf` example, standalone sites served as-is).
Obligations: O1, O4.

### P3. Pages opt in, and opt-in pages fail fast

A markdown file becomes a page only through `site.page: true`. Every opt-in page is
validated against a strict, non-optional schema; an unknown schema, a missing required
field or an unknown field fails the whole build and names the file. Markdown that does not
opt in is never validated. No partial output is written on failure.

Source: design request ("markdown files need to 'opt in'", "fail fast, enforcing a strict,
non-optional schema"). Obligations: O1, O3.

### P4. Deterministic, injective routes

A page's route follows from its path (`content/foo.md` to `dist/foo/index.html`), may be
overridden only by a validated `site.route`, and two sources that claim one output path
fail the build naming both. The same content builds the same tree.

Source: design request ("converting e.g. content/about.md to mysite/about/index.html").
Obligation: O2.

### P5. Minimal page metadata through inference

Directory rules in `content/_site.toml` infer a page's type, template and schema, so a
page in a mapped directory needs only `site.page: true` and its schema's required fields.
Explicit frontmatter wins over inference.

Source: design request ("all files in content/blog -> blog type page"). Obligation: O8.

### P6. Navigation and site structure are content concerns

The navbar comes from `content/_data/navigation.toml`. The generator validates the file's
shape only; link targets are checked by the general link checker, not by a navigation
gate.

Source: design request ("change which pages appear on your main navigation as a content
concern"). Obligations: O7, O12.

### P7. Components are filters and data, not core code

A component is a fenced div expanded by a registered handler from data under
`content/_data/`. Adding a component means adding a filter, a registry entry, data and,
for an interactive island, its bundle; it does not change the build pipeline. An unknown
component type or a missing data key fails the build.

Source: design request ("New dynamic components ... should be doable mostly with filter and
template work, again not touching the core SSG code"). Obligations: O11, O16, O17, O20 to
O24.

### P8. Mathematics renders correctly from the author's canonical sources

MathJax loads on every page with one configuration for page content and island data. The
macro set is extracted at every build from the author's canonical LaTeX sources named in
static configuration; no macro set is stored in the generator or in content, and a failed
extraction fails the build. TikZ diagrams compile to inline SVG. Math that did not render
is a verification finding that blocks deploy.

Source: design request ("you must be very careful about how you integrate mathjax and
expose a config that can be easily updated to include custom macros"). Obligations: O5,
O26, O27, O28.

### P9. Visual identity belongs to the design layer

Site look (templates, CSS, typography, page chrome) lives in the selected pandoc design
layer, normally owned by the content site. The bundled `pandoc/` tree is a starter
default. The generator copies the selected layer's theme assets and does not decide the
site's appearance.

Source: design request ("Changing e.g. site layout ... can be handled narrowly by a
web-designer agent, meaning that this part of the app can own whatever visual/UI framework
is enforced"); ledger #11 non-goal ("visual identity not in the kernel"). Obligation: O18.

### P10. The core is locked; own as little surface as possible

Ongoing content work does not modify the pipeline. Where a larger tool, dependency or
framework owns a problem, the generator delegates to it and keeps only a thin adapter.
Reimplementing what a standard tool provides is a defect. Whether the custom engine is
replaced by Eleventy is an open decision recorded in
[#29](https://github.com/dzackgarza/pandoc-ssg/issues/29); the content contract in
specs/001 (CLI, opt-in pages, routes, schemas, passthrough, data, templates, filters,
macros, components, manifest) is what any replacement must preserve.

Source: design request ("the pipeline itself should be mostly locked in", "making this app
own as little surface as possible by delegating to larger dependencies, tools, and
frameworks"); #29.

### P11. Static output only

The build produces a directory that any web server can serve. Deploy is a local directory
mirror (`rsync -a --delete`) after browser verification. The generator does not configure
web servers, remote hosts or DNS, and does not generate archive pages (tag, year or
category indexes); the blog and collection islands replace them.

Source: design request ("It's a STATIC site generator"); ledger #11 non-goals. Obligations:
O16, O19.

### P12. The manifest is the single contract

Every build writes `dist/site-manifest.json`, and the manifest and `dist/` are a bijection:
every emitted file is accounted for and every entry exists. Checks, verification,
screenshots and deploy consume the manifest rather than re-deriving the site.

Obligations: O6, O12, O14, O15, O29.

## Engineering defaults particular to this repository

- **Real pandoc, real fixtures.** Tests run real pandoc over fixture content; each test
  names the obligation (O-number) or registry contract (C-number) it proves.
- **Tier 1** is the set of tests named in the Independent Test of each P1 story in
  specs/001. The kernel group in `tests/run.sh` contains them.
- **Isolated suites.** Suites that start servers, browsers or Vite builds run one file per
  process, as `tests/run.sh` lists them.
- **Errors are typed.** Build failures raise `BuildError` with a kind (`config`,
  `schema`, `route-collision`, `nav`, `pandoc`, `scaffold`, `verify`, `deploy`) and the
  offending paths; no silent fallback.
- **Configuration has no runtime default.** `pandoc_home` and `mathjax_macro_manifest`
  come from `$XDG_CONFIG_HOME/pandoc-ssg/config.toml`; a missing or incomplete file fails
  the build.
- **Feedback loop.** [specs/000-feedback-loop](../../specs/000-feedback-loop/spec.md)
  states the focused loop, its bound and how runs record timing.

## Roles

- **Author**: writes `content/`; never edits generator code for content work.
- **Design-layer maintainer**: changes templates, CSS and filters in the selected pandoc
  design layer.
- **Generator maintainer**: changes the pipeline only to satisfy an obligation in
  specs/001 or a decision on an issue.

## Work order

1. Find the owning issue (itree) and the obligation in specs/001 the work serves.
2. Write or update the failing test that proves the obligation.
3. Change the smallest layer that owns the behavior: content, design layer, filter or
   registry, then core.
4. Update specs/001, README and ARCHITECTURE when behavior or a contract changes.

## Governance

This constitution and specs/001 replace the wiki pages `User-Stories` and
`Proof-Burdens` as the authoritative statement of requirements; the wiki pages are
historical. Amendments change the version: major for removing or redefining a principle,
minor for adding one, patch for wording. Each amendment records its source.
