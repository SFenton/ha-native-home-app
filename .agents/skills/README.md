# Skills router

> **What:** repeatable step-by-step procedures stored as agent skills (`<name>/SKILL.md` with `name`/`description` frontmatter so Copilot CLI and T3 Code load them on demand from `.agents/skills`). **Read when:** running one of these workflows; follow the procedure rather than re-deriving it.

| Skill | Use for |
|---|---|
| [tandem-delegate](tandem-delegate/SKILL.md) | Operator-requested diagnosis, design, cross-review, implementation, and validation with deterministic gates |
| [validate-and-fix](validate-and-fix/SKILL.md) | Scoped generic UX/functional validation and Studio-driven fixes, with optional reference-app comparison |
| [pr](pr/SKILL.md) | End-to-end PR shepherding from branch preflight and PR creation through CI checks, review feedback, conflict resolution, and complete merge to `main` |
