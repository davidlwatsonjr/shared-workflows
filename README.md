# Shared workflows

Reusable GitHub Actions and workflow contracts for Node.js 24 projects. MIT licensed. Consumers must pin this repository and third-party actions to full commit SHAs; versioned releases are planned once the first migration is verified.

## Available actions

| Action | Purpose | Caller permissions |
|---|---|---|
| `actions/release-policy` | Run existing release contract and stamp tests; enforce append-only notes and version policy on pull requests. | `contents: read` |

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

The action runs against the caller checkout; it requires the caller's three existing release scripts (including the stamp module). Existing workflow triggers, job names, and project-specific tests remain local. See [migration plan](docs/MIGRATION.md) and [security policy](SECURITY.md).
