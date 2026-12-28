# Security policy

Report suspected vulnerabilities privately to the repository owner; do not publish credentials, exploit details, or production data in issues. Use GitHub's private vulnerability reporting if available.

The repository contains public automation code only. Consumer secrets and variables stay in each caller, with explicit propagation and minimum job permissions. The default token is read-only. All external fork workflows require approval and action references must be full commit SHAs. Never execute untrusted code with write credentials, use pull_request_target to run PR code, or interpolate untrusted values into shell source. Keep checkout credentials disabled when not required.

Only promote a reviewed and tested commit to a consumer. Verify supported action runtime, test rollback, and require PR review/CI for changes to shared code. Retain prior pins so callers can roll back independently.
