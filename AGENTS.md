# Shared CI/CD contracts

- Use Node.js 24 and verify third-party action versions and runtime metadata; pin full commit SHAs.
- Keep compatibility with Arcade, SpeakEasy, NextHarbor and Captain's Log. Prefer small composite actions when preserving existing job names and step order; use reusable workflows for complete independent jobs.
- Never store consumer credentials, production identifiers/configuration, private evidence, or secret values here. Use explicit inputs and caller-owned secrets, environments and project-specific checks. No `secrets: inherit`.
- Keep least-privilege jobs, untrusted PRs read-only, credentials isolated from model/execution jobs, and publishing guarded. Never auto-merge or auto-deploy for issue agents.
- Test changes with realistic positive and negative fixtures; PR CI must pass before a consumer pins a SHA. Keep backward-compatible interfaces or document breaking changes; don't move published release tags.
- Consumer rollout requires separate PRs, exact-head CI, maintained check names, and rollback pins. Do not merge or deploy by implication.
