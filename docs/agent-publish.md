# Agent publish path

An agent may apply a finished change to the owner's Studio draft and publish it, through one command: `scripts/studio-publish.ts`,
run only in the exact form below (there is no npm script). Publish ships the whole draft and reaches every signed-in phone at once, so the command works only
through this Studio's own API on loopback and keeps the rest of this page's rules.

## Invocation

```
<checkout>/node_modules/.bin/tsx <checkout>/scripts/studio-publish.ts <command> [CHANGE] [options]
```

| Command | What it does |
|---|---|
| `status [--json]` | Draft and live revisions, `draftIsLive`, the `open-check` action, history revisions, the last logged change, every record that is not final (`openChanges`) and every one marked for the owner (`ownerAction`). No document, token or house value. |
| `check CHANGE [--json]` | Read only. Checks the draft and the served capability manifest; JSON output includes that manifest. |
| `apply CHANGE --reason TEXT [--publish] [--rebase-identical]` | Records the prior draft, saves the candidate with `expectedRevision`, and checks that read-back still matches the acknowledged save. `--publish` goes on to `publish`. |
| `publish CHANGE --reason TEXT` | Re-reads, sends the expected draft revision and live revision/hash, and confirms the published revision, hash and `draftIsLive`. |
| `rollback CHANGE --reason TEXT [--live-only \| --draft-only]` | Puts the live publication and the draft back from the saved prior copy. |
| `resolve CHANGE --reason TEXT [--owner-action]` | Marks a stale record final once nothing of the change is left; `--owner-action` hands a stuck change to the owner. |

Exit codes: `0` done, `1` refused or failed (the output names the reason code), `3` stale base or owner edits (rebuild the change; never retry),
`2` bad arguments (an unknown command, a missing CHANGE or `--reason`). `--base URL` names another loopback Studio (default `http://127.0.0.1:4801`; ports 4800 and 4819 only when the bundle names
them), `--log PATH` the JSONL log (default `~/hass-agents/studio-publish.jsonl`).

## The change record

`CHANGE` is a directory under `STUDIO_PUBLISH_HOME` (default `~/hass-agents/studio-publish`), given as a path or a bare id. It lives outside
every repository because it holds the owner's draft; a `STUDIO_PUBLISH_HOME` inside a git repository is refused (`bad_root`). It contains `change.json` (`id`, `studio` {`base`, `publisherId`, `documentId`}, `base`
{`draftRevision`, `document`, `liveRevision`, `liveEnvelopeSha256`}, `document` (the full candidate), `scope`: JSON pointers the change may
differ in), `evidence.json` (`candidateSha256` = SHA-256 of the candidate's canonical text, `validation.result`, `screenshots.before` and
`.after` (paths; relative ones resolve against the directory), `checks`), and after `apply` `record.json` and `prior.json` (mode 600).

Mutating commands lock the resolved change directory, including across CLI processes. `change_busy` means another command holds
`command.lock`. After an interruption, only the owner should remove a leftover lock, after verifying that its recorded PID is no longer running.
Removing the lock does not clear an unconfirmed write in the record.

## What the command refuses

- **Owner's unpublished edits.** Publish ships the whole draft. `open-check` is read first, then `draftIsLive` must be `true`: the draft must equal what the app serves, else `owner_edits` (exit 3).
- **A stale base.** The draft must be at the revision and hold the document the change was built against, and the live revision must be the recorded one (`stale_base`, `ha_moved`). A 409 on the write or the publish stops the command; it is never retried.
- **More than declared.** The difference between `base.document` and `document` must lie inside `scope`; an empty scope or an empty path is refused.
- **Unproven candidates.** The Studio's own `compileCompositionDocument` and `POST /native/api/validate` must accept the candidate, and `evidence.json` must be bound to its hash, with before and after screenshots and every check passing.
- **Another Studio or a non-loopback base.** `publisherId` and the document id must match the bundle.

## Reader and publisher upgrades

Ship Native first. Before enabling a new Studio publisher or promoting capabilities, verify its shipped target against the installed reader, not the Native branch or the Studio compiler. Compare the entire manifest returned by `check --json` with that reader's supported IDs. Studio refuses publication if any served ID is outside its shipped target, even though its editor can compile pending IDs. After publishing, verify that the reader adopted the exact live revision and envelope hash; a working layout can be its last-good revision.

The shipped target now includes `sh.form-flow@1`, `sh.barcode-scanner@1`, and `sh.photo-capture@1`, so publication serves the flow directly and strips any Studio-only provider `fallback`. Studio's inspector still keeps a provider form available as fallback for explicit legacy-target tests; an unsupported target lowers to that fallback and refuses a flow without one, and the raw publication never contains `fallback`. The preview is not publication proof: its scanner and camera are simulated, mutating services are never sent to `/api/form-flow/sample`, and only Home Assistant services described as returning required response data can be sampled. The promotion changed only the capability lists and publication behavior—the draft itself stays unchanged.

Rehearse the saved prior draft with the candidate publisher before switching. A change to lowering (such as enabling `sh.sheet-levels@1`) can change the served document without a draft edit. If the prior draft no longer produces the live document **and** manifest, stop; do not bypass `draftIsLive` or republish the prior draft as an equivalent restore. Keep a single configured publisher during the transition: live preconditions are serialized by one Studio server, not across multiple writers.

## Rollback

The Studio keeps no draft history and `ha/rollback` leaves the draft alone, so the command saves the prior document itself. `rollback`:

1. restores the recorded history entry only while the current revision **and** envelope hash match this command's confirmed publish. An unconfirmed attempt blocks live rollback, retry and normal `resolve`, even if a read would still show the baseline: the write can land later. Only an explicit no-write response allows a new attempt or a rollback that skips the live side. Reconcile an unknown outcome with the owner;
2. on a confirmed missing history entry, republish is allowed only from the revision acknowledged by the restore PUT and only if the current publisher prepares it to the recorded live document and manifest digest. It verifies that digest again on read-back; the new envelope itself has a different hash;
3. restores the draft only while its revision **and** document hash match the original successful save response. A later read or an older record without that proof is not enough, even when it contains identical content. `resolve` also refuses while the acknowledged draft remains, even if it differs from the original candidate.

`--draft-only` can restore an acknowledged draft without closing an unconfirmed original publish. Each recovery write (live rollback, draft restore, or republish) is recorded before dispatch. If its result is unknown, the command refuses further automatic recovery or `resolve`; a generic failure is not proof that no write happened. A rollback that fails prints an `ALERT [rollback_failed]` line and logs it; `resolve --owner-action` marks a stuck change for the owner (alert, log, listed under `ownerAction` by `status`).

`rolling_back` stays open until both sides are handled. After an interruption or a one-sided rollback with confirmed writes, run `rollback` to finish the remaining side; `apply` and `publish` refuse while recovery is in progress.

## Auth and secrets

The Studio at 4801 runs local-only without a token: the command sends no credential. If the Studio answers 401 and `STUDIO_AUTH_TOKEN` is set in
the environment, the command sends it as a Bearer header. It reads no credential file, and prints and logs no token or document (output and log pass
through a scrubber). The Home Assistant credential stays in the Studio server. The command never opens the Studio's data directory.

## Tests

`tests/studio-publish.test.ts` runs the command in process against the real Studio server on a scratch data directory under `test-results/`
and an ephemeral loopback port; only Home Assistant is faked (`tests/fake-ha-publication.ts`), and faults (a lost reply, a failed write) are
injected by wrapping `fetch`.
