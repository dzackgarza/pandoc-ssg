ai_review_ci_schema_version := "1"
ai_review_ci_profile := "bun"
ai_review_ci_ref := "main"
ai_review_ci_release_channel := "main"
ai_review_ci_workflow_template_version := "1"
ai_review_ci_local_delegation := "global-justfile"
ai_review_ci_default_branch := "main"

[private]
test:
    @just -f ~/ai-review-ci/justfiles/bun.just -d . test

[doc("Run commit-tier Bun QC through the central implementation.")]
[private]
test-commit:
    @just -f ~/ai-review-ci/justfiles/bun.just -d . test-commit

[doc("Validate syntax of outgoing committed changes.")]
[private]
test-push:
    @just -f ~/ai-review-ci/justfiles/bun.just -d . test-push

[doc("Run CI acceptance QC through the central implementation.")]
[private]
test-ci:
    @just -f ~/ai-review-ci/justfiles/bun.just -d . test-ci

[doc("Run one test file or an exact case in that file.")]
test-file file case="":
    @ai-test-focus --runner bun --file {{quote(file)}} {{if case == "" { "" } else { "--case " + quote(case) }}}
