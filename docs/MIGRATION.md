# Portfolio automation audit and migration plan (2026-12-28)

All four consumer repositories (Arcade, SpeakEasy, NextHarbor, Captain's Log) and this MIT-licensed repository are public. Public reusable code is necessary for direct consumption by public repositories. Consumer-specific settings, credentials and product behavior stay local.

## Inventory (default branch)

| Repository | Workflows | Special behavior to retain |
|---|---|---|
| Arcade | acceptance, deploy-api, deploy, production-smoke, release-policy | Accessibility baseline/delta, emulator and browser matrix, offline acceptance, API enable gate/manual override, read-only smoke and post-deploy identity |
| SpeakEasy | deploy-api, deploy, release-policy | npm install, API tests, a11y lint, visual evidence, API identity/CORS validation |
| NextHarbor | api, deploy, release-policy | npm ci, visual / PWA checks, staged Docker source, manual-only API deployment |
| Captain's Log | ci, deploy, release-policy | engine-strict install, Firebase rules emulator, isolated identities, Firestore rules deployment and API URL dependency before Pages |

14 workflows on main at audit time. Release-policy YAML and five release files (release.mjs, release-contract.node.mjs, release-stamp.mjs, release-stamp.node.mjs, release-stamp.d.mts) are byte-identical across all four. Visual-delta script is identical in SpeakEasy, NextHarbor and Captain's Log; Arcade has a different version. Baseline scripts differ. All four use Node 24 and the same checkout/setup-node releases. All four publish Pages artifacts, deploy Pages, verify production release, and publish a GitHub release only after deployment. Install/cache behavior differs.

Open issue-agent rollout PRs: Arcade #69, SpeakEasy #24, NextHarbor #16, Captain's Log #34. Each adds issue-agent.yml, issue-agent.mjs, and guard tests. At audit time workflow differences are caller repository allowlist and install commands; script differs only in repository constant; tests differ in example repository. Do not interrupt concurrent rollout.

## Phase sequence

1. **Release policy:** consolidate common checks via a composite to preserve the exact existing job/status name and existing caller checkout. Test here with the identical release contract as a fixture, then consumer PRs. Verify manual dispatch and PR base SHA handling. Do not remove caller scripts yet.
2. **Issue agent:** highest duplication/security maintenance benefit, but wait for existing rollout and owner live acceptance. Extract narrowly scoped gate, sandbox and isolated publisher; enforce explicit owner/repository allowlist, enrollment/enable gate, deduplication, protected paths, per-issue queue, separate secrets/tokens and no merge/deploy. Check out shared trusted tooling by immutable ref separately from caller code; never invoke PR-modified publisher. Preserve dependency setup differences, negative cases and cost controls. Pilot before other callers.
3. **Release lifecycle:** consolidate prepare, verify, publish and contract scripts without changing version/note behavior, SHA stamping, serialization, or production verification. Test mock release lifecycle; keep app's runtime stamp adapter bundled locally until a compatible versioned artifact strategy exists. Only publish after all app-specific smoke checks. Preserve permissions, check names, and Pages environments. Avoid secrets in reusable inputs.
4. **CI/visual utilities:** share only stable Node/cache setup and common visual artifact/delta code; retain test commands, install variants, baseline setup, reporting, offline/a11y, browsers and emulator coverage. Use explicit typed inputs rather than arbitrary shell commands. Use reusable workflows for complete independent jobs where check-name compatibility is verified.
5. **Deployment:** extract Pages deploy and narrowly scoped Cloud Run auth/setup only after successful sandbox tests. Preserve event filters, manual NextHarbor API gate, Arcade opt-in gate, project-specific WIF/service accounts, IAM, configuration, Firestore rules, concurrency and health/smoke checks. No shared cloud identities or secrets. Verify caller-derived OIDC claims before any real deployment.

## Rollout progress

Initial release-policy action passed seven local contract tests and shared GitHub CI; consumer PRs Arcade #70, SpeakEasy #25, NextHarbor #17, Captain's Log #35 all passed their release-policy and companion CI workflows at their original heads. Issue-agent rollout PRs merged independently; defer shared issue-agent extraction until owner live acceptance. The byte-identical frontend release preparation block is now a separate composite action; [shared CI](https://github.com/davidlwatsonjr/shared-workflows/actions/runs/52309667547) passed a mocked GitHub CLI invocation and exact plan output/file verification. Consumer PRs: Arcade #71, SpeakEasy #26, NextHarbor #18, Captain's Log #36. These remain unmerged, with CI passing on all release-policy PRs and on the SpeakEasy, NextHarbor and Captain's Log preparation PRs; Arcade preparation acceptance remains pending as of verification; the production-only step is deliberately skipped on PRs. The next authorized deployment must verify the real release. [Protect main](https://github.com/davidlwatsonjr/shared-workflows/rules/30708795) is active and verified: pull requests required, review threads resolved, strict up-to-date `contracts` check from GitHub Actions, no deletion or force push, no bypass actors, and zero required approving reviews for the single-maintainer repository. Read-only default token, disabled Actions PR creation/approval, full-SHA pin enforcement and external-fork approval are verified. No consumer main branch was changed by this migration.

## Rollout gate

One capability at a time; test the shared commit on trusted CI, pin full SHA in each consumer PR; retain old check names and tests; review exact-head CI and permissions. No automatic merges or production deploys. Revert consumer PR or restore previous pin to rollback. Deployment-affecting changes require authorized release and live verification.
