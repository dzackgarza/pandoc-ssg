# Feature Specification: Feedback loop for work on pandoc-ssg

**Feature Branch**: `000-feedback-loop`

**Created**: 2026-12-12

**Status**: Baseline (describes the loop implemented at `01804b7` and the shared Bun profile of
`dzackgarza/ai-review-ci` at `19ecd59`)

**Input**: The global constitution default "Feedback-loop specification": one specification per
Spec Kit setup states what the focused loop runs, its process bound, how each run records its
timing, and the triage of a loop that gets slow. This is the only specification in this
repository that states timing.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Run one test file or one case (Priority: P1)

A contributor changes the generator, a bundled filter or the registry and runs only the test
file, or the single case, that proves the affected obligation.

**Why this priority**: Every change is checked this way before a commit. The full suite runs in
CI.

**Independent Test**: In a prepared checkout (`bun install` done, pandoc, uv and the
`~/.config/pandoc-ssg/config.toml` of the constitution present), `just test-file
tests/routes.test.ts` runs that file with `bun test` and exits with its status.

**Acceptance Scenarios**:

1. **Given** a prepared checkout, **When** the contributor runs `just test-file <file>`,
   **Then** `ai-test-focus --runner bun --file <file>` runs that one file with prepared
   dependencies, installs and builds nothing, and keeps Bun's native JUnit report.
2. **Given** an exact test name, **When** the contributor runs `just test-file <file> <case>`,
   **Then** only the test whose full name equals `<case>` runs; a selection that matches no test
   fails.
3. **Given** a directory or an invalid selector, **When** the contributor runs
   `just test-file`, **Then** the run fails without running tests.
4. **Given** a run that has not finished 60 seconds after it started, **When** the bound
   expires, **Then** its process group is killed and the recipe exits 124.
5. **Given** another focused run already holds the repository lock, **When** a second run
   starts, **Then** it fails at once instead of waiting.

### User Story 2 - Read the timing of earlier runs (Priority: P1)

A contributor who suspects that a test file got slower compares its recorded elapsed times.

**Why this priority**: A slow loop is found from the records, not from a hunch (global default
"Timing history").

**Independent Test**: After two focused runs of the same file, both logs under
`<git-common-dir>/ai-review-ci/test-focus/` show the exact command, working directory, budget,
exit status and elapsed time, and the retained JUnit reports give per-test durations.

**Acceptance Scenarios**:

1. **Given** any run through `just test-file`, **When** the run ends, **Then** its log and
   native JUnit report are retained under `<git-common-dir>/ai-review-ci/test-focus/`, outside
   the work tree and outside Git.
2. **Given** a run of the full suite (`bun run test`, which is `tests/run.sh`) or of the CI
   tiers, **When** it ends, **Then** no timing history is recorded: the shared Bun profile keeps
   pytest-style history only for the Python, bun-python and Sage profiles (ai-review-ci README,
   "Pytest timing history"). This gap is recorded in
   [dzackgarza/ai#84](https://github.com/dzackgarza/ai/issues/84).

### User Story 3 - Triage a slow loop (Priority: P2)

A contributor whose focused run approaches or hits the 60-second bound measures before changing
anything.

**Independent Test**: The triage table of FR-006 exists in the owning issue before any
optimization commit for a slow loop.

**Acceptance Scenarios**:

1. **Given** a focused run that was killed at the bound, **When** the contributor investigates,
   **Then** pandoc start-up, MathJax macro extraction (`uv run` of
   `pandoc/bin/extract_mathjax_macros.py`), TikZ compilation (`lualatex` and `pdf2svg`, cached
   by content hash under `pandoc_home/figures/rendered/`), Vite island bundling and Chromium
   start-up are measured separately from test bodies, and the triage table is filled before a
   remedy is chosen.
2. **Given** a test file that needs more than 60 seconds for a reason recorded in the owning
   issue, **When** it is run, **Then** it is run with `ai-test-focus --timeout <seconds>` and
   the reason is cited; the default bound is not raised for the repository.

### Edge Cases

- A test that renders TikZ for the first time on a machine pays the uncached `lualatex` cost;
  the same test is faster once the hash cache holds the SVG. Timings from a cold cache are not
  compared with timings from a warm one.
- The browser suites (`verify`, `shots`, `shot-collisions`) and the island suites
  (`blog-island`, `collection`) need Chromium or a Vite build; they run isolated, one file per
  `bun test` process, as `tests/run.sh` lists them.
- The kernel group in `tests/run.sh` runs with LCOV coverage written to the repository root;
  the isolated suites run without coverage.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The focused loop MUST be `just test-file <file> [<case>]`, delegating to
  `ai-test-focus --runner bun` as the `justfile` does.
- **FR-002**: A focused run MUST be bounded at 60 seconds of wall time unless the owning issue
  records a reason for a longer `--timeout`.
- **FR-003**: Each focused run MUST leave its log (command, working directory, budget, exit
  status, elapsed time) and native JUnit report under
  `<git-common-dir>/ai-review-ci/test-focus/`.
- **FR-004**: The full suite MUST be `bun run test` (`tests/run.sh`): the kernel group in one
  `bun test --timeout 30000` process with coverage, then each isolated suite in its own process.
  The per-test timeout of 30 seconds is a Bun test timeout, not the focused-loop bound.
- **FR-005**: `just test-commit` and `just test-push` MUST be the shared syntax checks of the Bun
  profile; they run no behavioral tests. Behavioral suites run in CI through `just test-ci`.
- **FR-006**: Triage of a slow loop MUST record, in the owning issue, a table with one row per
  measured phase (phase, command, elapsed time, cache state) before any optimization is
  committed.
- **FR-007**: Timing records MUST follow the central QC location, outside Git, until
  [dzackgarza/ai#84](https://github.com/dzackgarza/ai/issues/84) decides between the global
  default ("ship them with the repo") and the central README ("Keep timing history out of
  Git"), and decides how full Bun suites record timing.

## Success Criteria *(mandatory)*

- **SC-001**: A contributor can run any single test file listed in `tests/` through
  `just test-file` in a prepared checkout.
- **SC-002**: The elapsed time of every focused run can be read afterwards from its retained
  log without rerunning it.

## Assumptions

- The global `ai-test-focus` command is installed from the shared ai-review-ci checkout, as the
  ai-review-ci README describes.
- Pandoc 3.6 or later, uv, lualatex and pdf2svg are installed where tests that render TikZ run,
  and Chromium for Playwright where the browser suites run.
