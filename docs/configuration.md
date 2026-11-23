# Configuration

The Studio authors one document: the strict composition contract described in
[native-composition.md](native-composition.md). Its validators live in
`src/shared/composition/`; call `/native/api/validate` rather than treating the
generated JSON Schema (`/native/api/schema`) as the complete validator.

## API

All paths are relative to the Studio origin or its Ingress prefix. Errors are
JSON with `error`; validation failures also include `errors: string[]`. Every
write uses JSON and must be same-origin when a browser sends origin or fetch
metadata. Non-browser callers use bearer authentication in production. Do not put
credentials in URLs or documents.

The composition draft, publication, assets and Home Assistant publishing are the
`/native/api/*` surface; its table is in
[native-composition.md](native-composition.md#authenticated-native-api).
Beside it:

| Method and path | Request | Response |
| --- | --- | --- |
| `POST api/auth` | `{token}` | `{authenticated:true}` and an eight-hour HttpOnly, SameSite=Strict session cookie |
| `GET api/health` | None | `{status,mode,haConnected,draftRevision}`; `draftRevision` is the composition draft's |
| `GET api/native-home` | Authenticated session, bearer or verified admin Ingress | `NativeSnapshot`: `{mode:'live',houseConfig:{schema:2,hash,config},states,currentUser?}`; the house configuration `fenton_home` serves plus the projected states it references. Read-only; feeds the preview |

## House layout import

`POST /native/api/import-house-config` merges the room and chores layout into an
existing composition draft without publishing it. It never replaces a room,
source or sheet the draft already authors. Every added room is compiled as one
transaction with its sources, generated sheets and card actions; a compiler
rejection leaves the room absent and appears in the dropped-field report.

The importer recognizes a room light sheet only where the native room dispatch
is exact and unambiguous: one `rooms.lightGroups` entry has the exact room title,
its group entity equals the light card's entity, the member list is complete,
and no configured bed, item-modal, personalized title or device-specific card dispatch takes
precedence. The generated sheet uses `home-light@1` and `light-group-tile`
controls, retaining configured member order. As in the compiled app, only a
group with multiple members and a `light` group entity gets a separate
whole-room control. The room card receives a `present` action to the sheet.

Unsupported, ambiguous or incomplete references remain explicit dropped fields.
They do not create a link to a guessed group, an invented entity or a partially
authored sheet. If the sheet id is already used by a page, sheet or sheet level,
or reserved as a configured room's `id`, `room-<id>` or `page-<id>`, the room
imports with an unlinked card. Existing surfaces stay untouched.

Visible room sections with the legacy `layout: { appLaunch: { remoteId } }`
shape are imported even though they carry no cards. The importer validates the
exact, uniquely named entry in `media.remotes`, its app-section metadata and its
app view with the canonical remote app schema and semantic checks, then authors
a plain section and a leading four-column tile grid. Unrelated devices, cards,
buttons and resolver configuration remain owned by the already installed legacy
provider and are not decoded as a newly authored Studio provider. Authored
`media-remote-config@1` publication still uses the complete strict provider
schema. Each representable app title binds to one reused `media-remote@1` source
as a `remote-control` app atom. The provider remains the authority for commands,
artwork and live state; the atoms carry only the exact provider key, provider
artwork mode and white-background flag. Titles that cannot be represented as
keys are individual dropped fields rather than renamed or copied as raw
services.

A missing, malformed or ambiguous provider keeps the section header and an
empty grid, with an explicit drop note; this matches the native no-remote
fallback. Only a newly imported room page whose visible app-launch section has
a valid provider receives the room scroll's 12pt (`m`) bottom inset. Existing
rooms and ordinary room layouts keep their authored padding, and hidden app
sections remain hidden.

Unknown `/api/*` and `/native/api/*` paths answer `404`. The schema-1 routes
(`api/draft`, `api/validate`, `api/export`, `api/schema`, `api/data/:id`,
`api/read-endpoints`, `api/actions/execute`, `api/feedback`, `api/cameras/*`,
`api/native-wallpaper`) were removed with the 1.0 workspace.

## Storage and recovery

`DATA_DIR` defaults to `./data` locally and `/data/studio` in the packaged app.
It contains `native-v2/` (the composition draft, its immutable published
revisions and stored images) and `.studio.lock`. Writes use same-directory
temporary files, file sync, atomic rename and directory sync; an exclusive
directory lock prevents conflicting writers, and revision conflicts never
silently overwrite.

Files an earlier Studio wrote at the top level (`draft.json`, `published.json`,
`revisions/`, `feedback/`) are not read, validated, migrated or removed; they may
be archived or deleted by hand. A new directory does not create them.

Back up the directory while the app is stopped. Invalid or inconsistent
composition state fails startup without replacing data. After an unclean kill,
inspect `.studio.lock` and confirm its recorded process is no longer running
before removing that one file and restarting. Never remove a lock while another
server is writing. Normal SIGTERM/SIGINT releases it.
