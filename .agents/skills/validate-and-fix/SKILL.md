---
name: validate-and-fix
description: Validate a scoped UX or functional issue, audit generic Studio-configurable primitives, and fix its root cause. Top-level, operator-initiated sessions only; never invoke as a delegated child, inside a managed tandem worktree, or when the prompt begins with `TANDEM-ROLE:` or a delegated-child header.
---

# Skill: validate and fix

> **What:** a generic delta overlay for scoped issue validation and fixes. **Read when:** a top-level operator reports an issue and asks to validate and fix it.

## Scope and boundaries

- Pin the issue to concrete behavior, repositories, surfaces, and acceptance criteria. Do not broaden into unrelated cleanup. A child follows only its brief; it never invokes this skill or starts subagents.
- Follow [tandem-delegate](../tandem-delegate/SKILL.md) for cross-repo coordination and gates when applicable. The orchestrator alone allocates worktrees and ports, signs specs, and owns commits/PRs.
- Apply the **99% Studio rule**: configuration and extensibility belong in Studio; native code renders generic reusable UX primitives. Domain/automation logic belongs in Home Assistant, while UI/presentation logic belongs in Studio configuration.
- Audit touched components for duplication and over-specificity. Prefer generic, Studio-configurable primitives and aggressively remove superseded device-specific code or shims rather than adding fallbacks.
- Compare local flows, UX, style, theory, and interaction to a reference app only when a generic reference checkout is available and the comparison is in scope. If a peer is unavailable, state `GAP: <what could not be compared and why>`; never imply parity was verified.

## Validation and implementation

1. Reproduce the reported issue against generic fixtures, DemoHouse, or synthetic state. Do not mutate live house entities during tests or capture; read-only navigation is the only acceptable live interaction.
2. Capture before evidence on each touched surface and record the exact commands and observed behavior. For UI changes, preserve Studio/Native visual and gesture parity; if a peer is unavailable, explicitly record `GAP:`.
3. Trace the root cause and propose the smallest generic fix. Reuse existing primitives and audit for duplication before adding another one; delete superseded paths when replacement is safe.
4. Implement only the pinned scope and add focused tests for changed behavior and edge cases. Use mock/fixture state for interactive mutations; synthetic media must use `demo_` identifiers, never personal data.
5. Re-run targeted tests and capture matched Studio/Native after evidence when available. Run `npm run scan:house` and relevant typecheck/build/Playwright checks without real service calls.

## Handoff

Report each repo's changes and rationale, exact verification commands and counts, before/after photos or videos (using DemoHouse or synthetic `demo_` media), and any explicit `GAP:`. Do not claim native/device behavior from Studio preview alone.
