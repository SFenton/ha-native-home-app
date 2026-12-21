---
name: pr
description: Shepherd a Native Home Studio pull request end-to-end from setup, preflight, and PR creation through CI checks, review feedback, conflict resolution, and complete merge to main.
---

# Skill: pull request shepherd

> **What:** the repository-safe end-to-end PR workflow for `SFenton/ha-native-home-app`. **Read when:** preparing a branch for review, opening or updating a PR, monitoring CI and reviews, or shepherding a PR all the way through merge to `main`.

## Stage 1: setup and local preflight

1. Work on a dedicated feature branch—never commit directly on `main` or `stable`.
2. Put user-facing `Release-Note: <text>` trailers (or `feat:` / `BREAKING CHANGE:` conventional commit markers) in the commits before pushing. Every merge to `main` runs `.github/workflows/release.yml` and `scripts/next-version.ts`, which derives the version bump and `CHANGELOG.md` bullets from commits since the last `v*` tag. Do not hand-bump `config.yaml`, `package.json`, or `CHANGELOG.md` unless intentionally performing a manual version bump.
3. Run deterministic preflight without mutating remote refs:

```bash
node scripts/pr-shepherd.mjs preflight --json
```

4. Resolve any `refusals` (dirty tree, protected branch, non-GitHub remote, diverged remote branch, secrets, or `.local/`/`data/` files) and check `warnings` (`stale-local-base`, `branch-behind-base`, `release-notes-body-only`). Exit `7` means zero commits ahead of `main` (`no-changes`); stop cleanly.
5. Run `npm run scan:house` and the local checks indicated by `checkPlan` (computed from `scripts/pr-checks.mjs`); `npm run ci:local -- --list --json` previews the offline command map and `npm run ci:local` executes it:
   - `npm run check:release` when release metadata changed.
   - `npm test` (or `npx vitest related ... --run` for scoped unit checks).
   - `EDIT_BOUNDARY_GATES=1 npx vitest run tests/flows-canvas/integration/edit-boundary-cost.test.ts` when edit-boundary files changed.
   - `npm run build` (or `npm run typecheck`).
   - Changed Playwright specs via `npx playwright test <specs...>` (uses isolated `STUDIO_E2E_PORT` and `test-results/studio-data`; never touch port 4800 or `data/`).
   - `docker build --tag native-home-studio:check . && node scripts/smoke-container.mjs` when container or startup files changed.

## Stage 2: push and idempotent PR creation or update

1. Push the branch to the verified GitHub `origin` remote (`git push -u origin HEAD`). Never force-push or push to a local filesystem remote.
2. Check whether a PR already exists for this branch:

```bash
node scripts/pr-shepherd.mjs status --json
```

   - If `nextAction` is `already-merged`, stop cleanly and report the merged PR URL and merge commit SHA.
   - If `nextAction` is `no-pr`, create the PR targeting `main` with a clear title, summary, verification commands run, and any release-note context:
     - Prefer T3 `pull_request_create` when listed (it links automatically).
     - Otherwise run `gh pr create --repo SFenton/ha-native-home-app --base main --title "..." --body-file ...`, then immediately call `link_pull_request` with the full PR URL.
   - If an `OPEN` PR already exists, update its description with `pull_request_edit` (or `gh pr edit`) only when the summary changed, and ensure it is linked with `link_pull_request`.

## Stage 3: shepherd CI, conflicts, and reviews

Run `node scripts/pr-shepherd.mjs status --json` and act on `nextAction` until the PR is merge-ready:

| `nextAction` | Required action |
|---|---|
| `mark-ready` | Mark the draft PR ready for review (`gh pr ready <number>`) once local verification passes. |
| `fix-conflicts` / `update-branch` | Fetch `origin main`, merge `origin/main` into the branch (no force-push), resolve conflicts cleanly, re-run affected local checks, commit, and push. |
| `fix-checks` | Inspect failed logs via `ci_logs` (or `gh run view <id> --log-failed`). Fix real failures locally, re-verify, commit, and push. Use `ci_rerun` (or `gh run rerun <id> --failed`) only for genuine runner or network flakes. |
| `address-review` | Read every review and unresolved thread. Apply valid fixes in focused commits, reply clearly, resolve addressed threads, push, and re-check. |
| `wait-checks` / `wait-mergeability` | Call `watch_pull_request` and end your turn to wait for completion notifications. Never poll with `sleep`, loops, `gh pr checks --watch`, `Monitor`, or `ScheduleWakeup`. |

CI notes for this repository:
- `.github/workflows/ci.yml` requires the PR author to be `SFenton` (`author` job) and reports the single aggregate gate check named `studio`.
- Checks are scoped to changed files via `scripts/pr-checks.mjs` on PRs and run the full suite on `main` pushes via `release.yml`.

## Stage 4: complete merge and post-merge cleanup

1. Merge **only** when `node scripts/pr-shepherd.mjs status --json` reports `nextAction: "ready-to-merge"` (`canMerge: true`):
   - PR is `OPEN`, not draft, `MERGEABLE`, no unresolved blocking review threads or `CHANGES_REQUESTED`, all checks including `studio` passed on the current `headRefOid`, and both the acting GitHub user and PR author are `SFenton`.
2. Repository auto-merge (`allow_auto_merge`) is disabled on `SFenton/ha-native-home-app` and `delete_branch_on_merge` is disabled, so merge explicitly once green and delete the remote feature branch:

```bash
gh pr merge <number> --repo SFenton/ha-native-home-app --squash --delete-branch
```

   (Use `--merge --delete-branch` instead when preserving individual commits matters. Ensure any `Release-Note:` trailers remain in the merged commit message so `scripts/next-version.ts` records them in `CHANGELOG.md`.)
3. Confirm merge completion:

```bash
node scripts/pr-shepherd.mjs status --pr <number> --json
```

   Verify `nextAction` is `already-merged` and record the `mergeCommit` SHA and PR URL.
4. Call `unwatch_pull_request` before handback on any PR you watched.
5. Note in the handback that pushing to `main` automatically starts `.github/workflows/release.yml` (full `ci.yml` suite, automatic version bump/tag, multi-arch GHCR build/smoke, and `stable` publication).

## Hard refusals and subagent rules

- Never bypass dirty-worktree, diff-secret, `npm run scan:house`, local-remote, force-push, or diverged-remote refusals.
- Never merge or enable auto-merge for anyone other than `SFenton`; if `nextAction` is `manual-merge-required`, hand back without merging.
- Never edit or deploy the iOS app or Home Assistant Core integration from this workflow.
- A delegated child must refuse PR work; in managed worktrees preflight exits `5` without `--allow-managed`. Only an operator-authorized orchestrator may pass that flag. Do not invoke this skill from a child brief.
- Delegated child agents **never** call `watch_pull_request`, and their last line after PR work must be `PR <full URL>, head <SHA>, checks and reviews <state>`.
