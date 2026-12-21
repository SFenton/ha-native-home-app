---
name: tandem-delegate
description: Run an operator-requested multi-repo tandem pass for diagnosis, design, review, implementation, and validation. Top-level, operator-initiated sessions only; never invoke as a delegated child, inside a managed tandem worktree, or when the prompt begins with `TANDEM-ROLE:` or a delegated-child header.
---

# Skill: tandem delegation

> **What:** operator-invoked multi-model delivery with deterministic gates. **Read when:** a top-level operator explicitly asks for a tandem, cross-review, or independently validated pass.

## Guardrails and thin orchestration

- The orchestrator is thin: select roles, route work, sign and preserve the spec, record gates, and report; children implement or validate their assigned scope. Never let a child invoke this skill or start subagents.
- Call `orchestrator_capabilities` once per T3 thread before the first `delegate_task`. Use the returned provider IDs and model roster; never hardcode a provider or silently fall back. Choose from the advertised models for design, cross-review, implementation, and validation.
- Follow a running delegate's `next`; do not poll. Cancel or replace superseded work with `task_cancel`. Delegates never watch PRs; the parent owns Git operations and PR visibility.
- Preserve visibility: record the run, evidence, role boundaries, and decisions; keep handbacks and gates in the bundle. In autopilot, park safely at a genuine blocker or cap instead of silently abandoning work; surface the unresolved options and exact next action.
- Public repositories depend only on generic tandem protocols. Do not write private configuration, credentials, or personal paths into public repos. Studio owns generic configuration and extensibility; native owns generic rendering and platform plumbing.
- Use a T3 worktree with an `agent/*` branch, never `tandem/*` and never under `<parent>/.worktrees/`. Parent-created managed worktrees are read from their private Git marker; never mutate the root checkout.

## Phase 0: workspace and role guard

1. Run `node scripts/tandem-signoff.mjs role --json` (or `role --repo-dir <path> --shell` when a child must recover env exports).
2. `foreign-repo` means stop; `child` means follow only the briefed role, never invoke repository skills or start subagents. The orchestrator alone allocates worktrees and ports.
3. Establish run slug, manifest, evidence directory, and writable/read-only repo boundaries. Every child receives its own role, exact scope, and a stopping condition. The brief template starts with:

```text
TANDEM-ROLE: <role>
Run: <slug>; manifest: <path>; evidence: <path>
Writable: <repo paths>; read-only: <repo paths>
Goal/acceptance: <concrete result>
Constraints: no subagents; no commit/push/PR; do only this role.
Return: changed files, exact checks and counts, blockers, and terminal verdict if applicable.
```

## Phase 1: diagnosis and parallel design

1. Assign independent diagnosis/design roles when root cause is uncertain. Require concrete evidence, repository boundaries, and a terminal `ROOT-CAUSE: PROVEN`, `ROOT-CAUSE: REROUTE`, or `ROOT-CAUSE: UNPROVEN`. Gate with `node scripts/tandem-signoff.mjs check --kind diagnosis [--min 1] <file...> --json`.
2. A reroute changes the assigned repository or role; preserve the evidence and start a fresh delegate for the corrected scope.
3. Start parallel design roles with the same signed brief. Require file-by-file design, invariants, rejected unsafe options, and acceptance tests. Merge into one written Unified Spec; resolve disagreements explicitly, never average incompatible contracts.

## Phase 2: cross-review

1. Start fresh independent cross-reviewers against the merged spec, implementation boundaries, and prior findings. Each ends with `SIGN-OFF: APPROVED` or `SIGN-OFF: CHANGES_REQUESTED`.
2. Gate with `node scripts/tandem-signoff.mjs check --kind signoff --phase 2 --round N --max 3 <file...> --json`. Default minimum is two files; Lite mode may explicitly use `--min 1` and must record that choice in the ledger.
3. Apply valid findings and rerun fresh cross-review. The cap is three rounds; at the cap, park and escalate concrete fixed options and tradeoffs to the operator. `BLOCKER:` is actionable; `NIT:` and `OUT-OF-SCOPE:` are advisories.

## Phase 3: implementation

1. Start one fresh implementer from the signed spec, scoped to its writable repository. It starts no subagents, commits nothing, and leaves changes in its worktree. Separate repos use separate implementers.
2. The implementer reports changed files, exact checks and counts, and unresolved blockers. The parent owns all remaining Git operations and coordinates dependencies.

## Phase 4: validation

1. Start a fresh read-only validator. It checks the signed spec against the full worktree diff and relevant commands: `npm run scan:house`, `npm run typecheck`, `npm test`, `npm run build`, and focused Playwright or container checks when applicable.
2. Require `VALIDATION: PASS` or `VALIDATION: FAIL`; a failure must include at least one `BLOCKER:`. Record `TANDEM-SHA: <sha>` (or `TANDEM-SHA: studio=<sha>` / `TANDEM-SHAS: studio=<sha>`) and gate with `node scripts/tandem-signoff.mjs check --kind validation --phase 4 --round N --max 3 --check-sha <file...> --json`.
3. A failed validation returns to the smallest necessary implementation fix and a fresh Phase 4 validator; cap at three rounds. Only a pass advances to handoff.

## Phase 5: handoff

The orchestrator owns commits, PRs, CI, merge order, and final evidence. Follow [pr](../pr/SKILL.md) only from a top-level session; a child never watches or opens a PR. Include the exact checks and outcomes, remaining blockers, and evidence paths in the handoff.

Lite mode keeps the same phases and cap but may use one signoff file with explicit `--min 1`; never silently lower a gate.
