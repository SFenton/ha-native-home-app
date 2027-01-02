# Native Home Studio

## Delegated / Child-Mode Override

This block preempts workflow routers when the prompt begins with `TANDEM-ROLE:`,
uses a delegated-child header, or `<gitdir>/tandem-managed.json` is present.
Do only the briefed role: do not invoke repository skills, start subagents,
allocate worktrees or ports, commit, push, or open PRs. Write evidence only to
`$TANDEM_EVIDENCE_DIR` when it is supplied; otherwise return it to the parent.

This repository owns the Home Assistant App's configuration editor, preview,
document contract, persistence, and publishing API. It does **not** own the iOS
app or the Home Assistant Core integration. Do not edit or deploy those
projects as part of studio work.

## Architectural principles

- **Configuration and extensibility first (99% Studio rule):** Both Studio (`ha-native-home-app`) and the native app (`native-home`) must stay focused on generic **configuration and extensibility**, **not** hardcoded specific flows, devices, rooms, or house-specific paths. Makers must be able to compose and customize 99% of their experience in Studio from generic base primitives (tiles, controls, icons, text, generic swipe/slider tracks, state styles, visibility/action rules, reusable library templates, and generic HA data/service bindings) synced down as configuration. Broad domain/automation logic lives in Home Assistant; local UI/presentation logic lives in Studio.
- **No backwards compatibility — aggressive removal:** There is one consumer of the app and one updater of configuration; backwards compatibility is **not** a requirement. When generalizing or replacing a device-specific or legacy primitive, schema variant, compiler path, renderer, or capability shim, **delete** the superseded code aggressively rather than keeping legacy fallbacks or dual paths alive.

## Product constraints

- Configuration is data, never remotely executable JavaScript, Jinja, or Swift.
- The shared types, schema, semantic checks, renderer, and protocol docs must
  agree. Reject invalid documents rather than repairing them silently.
- Save and publish are different operations. Preserve local edits on conflict.
- Browser previews do not operate real devices. Test services through simulation.
- Real HA credentials stay on the server and never appear in documents, source
  control, browser responses, logs, or test evidence.
- Keep all app-owned URLs relative so the production bundle works under Ingress.
- Development must work over ordinary LAN HTTP, including component IDs; do not
  rely on secure-context-only browser APIs.
- All example content belongs in configuration. Settings, profile content,
  navigation, and support components must remain editable.
- Browser device geometry and Live Activities are previews, not native hardware,
  ActivityKit, or APNs validation. Claim native rendering only with corresponding device evidence.
- Prefer existing OSS primitives; retain licenses and document deviations.

## Verification

Use `npm test`, `npm run build`, and focused Playwright tests. Browser tests use
`STUDIO_E2E_PORT` (default 4815) and isolated `test-results/studio-data`; the interactive studio owns
port 4800 and `data/`. Never reset the user's development data to run tests.

Run `npm run scan:house -- --base origin/main` and `npm run ci:local` before
publishing. The always-on `house-scan` CI job enforces strict equality on the
`vocabulary` counts in `scripts/house-scan.json`: growth and unlowered slack
both fail. When occurrences fall, shrink the baseline with
`npm run scan:house -- --write-vocabulary-baseline --base origin/main`.
Only the six technical identifiers `com.sfenton.home`,
`group.com.sfenton.home`, `FentonHome`, `fentonhome://`, `fenton_home`, and
`S+H` are allowed; do not split strings to evade the guard.

`stories/` is the Storybook of the Studio's panels, flyouts, flows, controls and
templates. Add or update a story with any change to one of them, name what it
shows in `parameters.covers`, and run `npm run test:storybook` (port 4816). Look
at the story as well: a passing play proves its steps, not its picture.

Use `node scripts/smoke-container.mjs` after building the image to test production
authentication, persistence, and mounted-path browser routing. Stop temporary
servers and containers. Leave a development server running only when requested.

Do not claim installation on HA, physical-device behavior, or native delivery
without corresponding evidence. Existing source research is not runtime proof.

## Skills

Repository agent skills live in `.agents/skills/`:

- [tandem-delegate](.agents/skills/tandem-delegate/SKILL.md): operator-requested four-phase design, cross-review, implementation, and validation pass gated by `scripts/tandem-signoff.mjs`.
- [validate-and-fix](.agents/skills/validate-and-fix/SKILL.md): scoped issue validation and generic Studio-configurable fixes.
- [pr](.agents/skills/pr/SKILL.md): end-to-end pull request shepherding from setup and preflight through CI, review, conflict resolution, and complete merge to `main`, supported by `scripts/pr-shepherd.mjs`.
