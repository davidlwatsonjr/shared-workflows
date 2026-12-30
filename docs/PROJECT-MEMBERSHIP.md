# Project membership automation

The reusable `.github/workflows/project-membership.yml` workflow adds missing open-issue memberships without writing Status, Priority, Rank, or any other field. It never removes items or backfills closed issues; already-linked items are skipped. GitHub's native issue fields and status syncing remain authoritative.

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
3. Dispatch with audit-only disabled; confirm open issues were added and their native Status and Priority match the issue. Do not modify those fields in automation.
4. Repeat audit-only; both Projects should report zero missing. Confirm an already-present issue is unchanged.
5. Add the pinned caller to other active repositories using their existing review gates. Include the caller when onboarding new repositories.
6. Keep scheduled reconciliation: simultaneous issue events may replace a pending concurrency job, and the schedule catches any missed membership. Missing credentials or API errors fail the workflow.

Disable callers to roll back automation. Removing existing Project items is not part of rollback.
