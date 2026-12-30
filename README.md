# Shared workflows

Reusable GitHub Actions and workflow contracts for Node.js 24 projects. MIT licensed. Consumers must pin this repository and third-party actions to full commit SHAs; versioned releases are planned once the first migration is verified.

## Available actions

| Action | Purpose | Caller permissions |
|---|---|---|
| `actions/release-policy` | Run existing release contract and stamp tests; enforce append-only notes and version policy on pull requests. | `contents: read` |
| `actions/release-prepare` | Test release contract, check previous SHA when present, prepare frontend release plan (no publish). | `contents: read`, `issues: read`; caller supplies `GH_TOKEN` and `before-sha`. |

Example (replace the placeholder with a reviewed, tested commit SHA):

```yaml
name: Release policy
on:
  pull_request:
  workflow_dispatch:
permissions:
  contents: read
jobs:
  release-policy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: '24'
          package-manager-cache: false
      - uses: davidlwatsonjr/shared-workflows/actions/release-policy@<reviewed-commit-sha>
```

The action runs against the caller checkout; it requires the caller's existing release scripts and tests (including the stamp module). Existing workflow triggers, job names, and project-specific tests remain local. See [migration plan](docs/MIGRATION.md) and [security policy](SECURITY.md).

## Prepare release

Call in the existing build job after full-history checkout and Node setup. Preserve production-only event/ref guards on the caller step and its `id: release`:

```yaml
- name: Prepare production release
  id: release
  if: github.ref == 'refs/heads/main' && github.event_name != 'pull_request'
  uses: davidlwatsonjr/shared-workflows/actions/release-prepare@<reviewed-commit-sha>
  env:
    GH_TOKEN: ${{ github.token }}
  with:
    before-sha: ${{ github.event.before }}
```

The `plan` output and `.release-plan.json` stay compatible with existing build/deploy/publish steps. This action cannot publish a release. Keep live verification and publishing in caller jobs.

## Release batching pilot

`actions/release-batch-plan` is a read-only planner consuming caller-owned verified component baselines and push timestamps. It makes no deployment or publication changes. See [release batching contract and rollback](docs/RELEASE-BATCHING.md); rollout is tracked in #2.

## Missing issue priorities

`priority-exceptions.yml` reconciles the `needs-priority` label using the caller repository's `GITHUB_TOKEN` (issues: write). Open issues in the planned or started status categories require a native Priority of P0–P3; draft, backlog, status-less and closed issues do not. The guard does not set Priority, status, rank, or Project membership, and never edits unrelated labels. The reserved label is created only when needed. Use the issues activity types opened, reopened, closed, status_changed, field_added and field_removed plus a scheduled reconciliation; the latter catches missed events and removes stale labels from closed issues. Manual runs default to audit-only. Do not use the project-local legacy field or paid issue agent for this check. See the private Project Index for policy and tracking.
