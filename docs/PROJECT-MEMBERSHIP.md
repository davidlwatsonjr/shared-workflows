# Project membership automation

The reusable `.github/workflows/project-membership.yml` workflow adds missing open-issue memberships and seeds **only a blank Project Status** using the live issue's exact current status option. Existing nonblank discrepancies and unmatched options are reported, not overwritten. It never writes Priority, Rank, or any other field, removes items, or backfills closed issues. GitHub's native issue fields and status syncing remain authoritative. Native status sync does not initialize new items when the built-in Item added workflow is disabled; the initialization step reads the issue status immediately before writing and verifies the issue and item afterwards. A statusless issue stays statusless. The live pilot must verify this public-preview API before wider rollout. Audit-only is the reusable workflow's default. Because native sync is bidirectional and the API has no atomic compare-and-set, concurrent issue status edits could race initialization; run the first repair when no conflicting edits are in progress, check readback, and stop on any discrepancy. Neither the workflow nor rollback changes view configurations or deletes Project fields.

## Caller contract

Pin the reusable workflow to a reviewed commit SHA. Provide the account-owned aggregate Project number, optional dedicated Project number, and a repository secret `PROJECT_TOKEN` with access to the relevant personal Projects and repository issues. Use the minimum necessary access; for a classic PAT, GitHub documents the `project` scope and additionally `repo` for private repositories. Do not place a PAT in variables, source, or logs. A public caller must not expose private Project contents; the shared workflow logs only counts, not titles, IDs, API response bodies, or credentials.

Example (replace the Project numbers and SHA with the approved values):

```yaml
name: Project membership
on:
  issues:
    types: [opened, reopened]
  schedule:
    - cron: '17 8 * * *'
  workflow_dispatch:
    inputs:
      audit-only:
        description: Report missing memberships without adding them
        type: boolean
        default: true
permissions: {}
jobs:
  membership:
    uses: OWNER/shared-workflows/.github/workflows/project-membership.yml@REVIEWED_COMMIT_SHA
    with:
      aggregate-project-number: 1
      dedicated-project-number: 0 # 0 = aggregate only
      audit-only: ${{ github.event_name == 'workflow_dispatch' && inputs.audit-only }}
    secrets:
      PROJECT_TOKEN: ${{ secrets.PROJECT_TOKEN }}
```

## Rollout and verification

1. Configure the secret after review and pilot in one repository.
2. Run manual dispatch with audit-only enabled. Compare missing counts against GitHub's project views before repairing.
3. Dispatch with audit-only disabled; confirm open issues were added and their native Status and Priority match the issue. Priority must remain unchanged; only a blank Project Status can be initialized.
4. Repeat audit-only; both Projects should report zero missing, zero blank Status values for issues with an actual status, and zero discrepancies. Confirm an already-present issue is unchanged.
5. Add the pinned caller to other active repositories using their existing review gates. Include the caller when onboarding new repositories.
6. Keep scheduled reconciliation: simultaneous issue events may replace a pending concurrency job, and the schedule catches any missed membership. Missing credentials or API errors fail the workflow.

Disable callers to roll back automation. Removing existing Project items is not part of rollback.
