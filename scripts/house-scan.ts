/**
 * House-data scan: finds entity-shaped literals and host or token shapes in tracked files, so a real house id,
 * address or secret cannot reach this public repository. A port of the native app's `tools/house_scan.py`
 * rules that need no private list. It prints counts and `path:line rule` only, never the matched text.
 *
 *     npx tsx scripts/house-scan.ts        # exit 1 on any hit
 */
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { extname, resolve } from "node:path";

export type VocabularyBaseline = Record<string, Record<string, Record<string, number>>>;
export interface Vocabulary {
  version: 1;
  exclude: string[];
  allowedIdentifiers: string[];
  buckets: string[];
  classes: Record<string, { paths: string[]; terms: string[] }>;
  baseline: VocabularyBaseline;
}

/**
 * `scripts/house-scan.json`: what the scan tolerates. `addresses` are exact non-house addresses (the Home Assistant
 * supervisor's own); `hexPaths` are path prefixes whose 32- or 40-digit strings are public commit ids; `debt` maps a path
 * to the most hits it may carry: placeholder ids from before the `demo_` rule, each file a ceiling that can only fall.
 */
export interface Allowlist {
  addresses: string[];
  hexPaths: string[];
  debt: Record<string, number>;
  vocabulary?: Vocabulary;
}

/** One finding. The matched text is deliberately not kept. */
export interface Hit {
  path: string;
  line: number;
  rule: string;
}

/** Home Assistant entity domains: `domain.object_id` is an entity literal only for these. */
const DOMAINS = `alarm_control_panel automation binary_sensor button calendar camera climate conversation counter cover
device_tracker event fan group humidifier image input_boolean input_button input_datetime input_number input_select input_text
lawn_mower light lock media_player notify number person remote scene schedule script select sensor siren stt sun switch text
timer todo tts update vacuum valve water_heater weather zone`.split(/\s+/);

/** Object ids that are generic words or service names (`light.turn_on`), never house data. */
const GENERIC = new Set(["id", "name", "values", "keys", "items", "count", "first", "last", "value", "state", "title", "text",
  "strip", "com", "org", "io", "net", "png", "jpg", "pdf", "json", "plist", "md", "swift", "py", "sh", "yml", "yaml", "txt", "html",
  "ts", "tsx", "js", "css", "map", "length", "icon", "type", "domain", "style", "entity", "entities", "attributes",
  // SF Symbol names and prose members, not entity ids (`lock.fill`, `lock.open`, `button.action`):
  "fill", "open", "trianglebadge", "crop", "walk", "stop", "2", "max", "action", "children", "items", "label", "source", "error", "props", "click", "focus", "color",
  "group", "field", "summary", "assigned", "binding", "slice", "components", "document", "mode", "data", "tasks", "viewer"]);
const SERVICES = new Set(["turn_on", "turn_off", "toggle", "add_item", "remove_item", "update_item", "install", "reload",
  "volume_up", "volume_down", "volume_set", "send_command", "set_percentage", "mobile_app", "set_value", "open_cover", "close_cover", "lock", "unlock", "press", "select_option", "set_temperature", "set_hvac_mode"]);
/** Exact `domain.object` pairs that are not house ids: an SF Symbol name, named services, and the service a test asks for to prove the
 * error text. A pair, never a bare object id, so the same word under another domain (an NVIDIA Shield is a real media player) still fails. */
const ALLOWED_PAIRS = new Set(["lock.shield", "script.refresh", "conversation.process", "todo.nope", "cover.set_cover_position",
  "alarm_control_panel.alarm_arm_home", "alarm_control_panel.alarm_arm_away", "alarm_control_panel.alarm_arm_night"]);
const ALLOWED_WORDS = ["test", "example", "fixture", "sample", "placeholder", "demo"];

const ENTITY = new RegExp(
  `(?<![\\w.-])(${[...DOMAINS].sort((a, b) => b.length - a.length).join("|")})\\.([a-z0-9][a-z0-9_]*)\\b(?!\\.(?:md|json|swift|py|sh|yml|yaml|txt|png|html|ts|tsx|js|css)\\b)`, "g");
/** A CSS class prefix (`button.w2-card`): the selector names a class, never an entity. */
const CSS_CLASS_PREFIX = "w2";
const PRIVATE_IP = /(?<![\w.])(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3})(?![\w.]*\w)/g;
const IPV6_ULA = /(?<![\w:])f[cd][0-9a-f]{2}(?::[0-9a-f]{0,4}){2,}/gi;
const TAILNET = /(?<![\w.-])[\w-]+(?:\.[\w-]+)*\.ts\.net\b/gi;
const LOCAL_HOST = /(?<![\w.-])((?:[A-Za-z0-9][A-Za-z0-9-]*\.)*[A-Za-z0-9][A-Za-z0-9-]*)\.local(?![\w(\[-]|\.\w)/gi;
const VIN = /(?<![0-9A-Za-z])[A-HJ-NPR-Z0-9]{17}(?![0-9A-Za-z])/gi;
const HEX = /(?<![0-9A-Za-z@])(?:[0-9a-f]{40}|[0-9a-f]{32})(?![0-9A-Za-z])/gi;
const ESCAPES = /\\u\{([0-9a-fA-F]{1,8})\}|\\u([0-9a-fA-F]{4})|\\x([0-9a-fA-F]{2})|&#[xX]([0-9a-fA-F]{1,6});|&#(\d{1,7});/g;
const USER_PATH = /(?:\/Users\/|\/home\/)([A-Za-z0-9._-]+)\//g;
const GENERIC_USERS = new Set(["example", "user", "test", "demo", "placeholder", "runner", "ci", "builder", "developer", "root"]);

const SKIP_SUFFIXES = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".pdf", ".woff", ".woff2", ".ttf", ".otf", ".mp4", ".zip", ".svg"]);
const SKIP_FILES = new Set(["package-lock.json", "THIRD_PARTY_NOTICES.md"]);
const MAX_BYTES = 1_000_000;
const CONFIG_PATH = "scripts/house-scan.json";
const VOCABULARY_KEYS = ["version", "exclude", "allowedIdentifiers", "buckets", "classes", "baseline"];
const VOCABULARY_CLASSES = new Set(["vendor", "house", "domain"]);
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === "string");
const unique = (values: string[]): boolean => new Set(values).size === values.length;
const sorted = <T>(values: T[], key: (value: T) => string): T[] => [...values].sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
const keys = (value: Record<string, unknown>, expected: string[]): boolean => Object.keys(value).every(key => expected.includes(key));
const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function validateVocabulary(value: unknown): Vocabulary {
  if (!isRecord(value) || !keys(value, VOCABULARY_KEYS) || !VOCABULARY_KEYS.every(key => Object.hasOwn(value, key))
    || value.version !== 1 || !strings(value.exclude) || !strings(value.allowedIdentifiers)
    || !value.exclude.every(entry => entry.length > 0) || !unique(value.exclude)
    || !value.allowedIdentifiers.every(entry => entry.length > 0) || !unique(value.allowedIdentifiers)
    || !strings(value.buckets) || !value.buckets.includes("") || !unique(value.buckets)
    || !value.buckets.every(bucket => bucket === "" || bucket.endsWith("/"))
    || !isRecord(value.classes) || !isRecord(value.baseline)) throw new Error("invalid vocabulary schema");
  const terms = new Set<string>();
  const classes: Vocabulary["classes"] = {};
  const baseline: VocabularyBaseline = {};
  for (const [name, entry] of Object.entries(value.classes)) {
    if (!VOCABULARY_CLASSES.has(name) || !isRecord(entry) || !keys(entry, ["paths", "terms"])
      || !strings(entry.paths) || !entry.paths.length || !unique(entry.paths) || !strings(entry.terms) || !unique(entry.terms)) throw new Error("invalid vocabulary class");
    classes[name] = { paths: entry.paths, terms: entry.terms };
    for (const term of entry.terms) {
      if (!/^[a-z0-9]+( [a-z0-9]+)*$/.test(term) || terms.has(term)) throw new Error("invalid vocabulary term");
      terms.add(term);
    }
  }
  for (const [name, entries] of Object.entries(value.baseline)) {
    const entry = value.classes[name];
    if (!isRecord(entry) || !strings(entry.terms) || !isRecord(entries)) throw new Error("invalid vocabulary baseline class");
    baseline[name] = {};
    for (const [term, buckets] of Object.entries(entries)) {
      if (!entry.terms.includes(term) || !isRecord(buckets)) throw new Error("invalid vocabulary baseline term");
      baseline[name][term] = {};
      for (const [bucket, count] of Object.entries(buckets)) {
        if (!value.buckets.includes(bucket) || typeof count !== "number" || !Number.isInteger(count) || count < 1) throw new Error("invalid vocabulary baseline count");
        baseline[name][term][bucket] = count;
      }
    }
  }
  return { version: 1, exclude: value.exclude, allowedIdentifiers: value.allowedIdentifiers, buckets: value.buckets, classes, baseline };
}

function asciiLower(text: string): string { return text.replace(/[A-Z]/g, char => char.toLowerCase()); }
const upper = (char: string | undefined): boolean => char !== undefined && char >= "A" && char <= "Z";
const lower = (char: string | undefined): boolean => char !== undefined && char >= "a" && char <= "z";
const alpha = (char: string | undefined): boolean => upper(char) || lower(char);
const rule = (name: string, term: string): string => `vocab:${name}/${term.replaceAll(" ", "-")}`;

function termMatcher(term: string): { needle: string; pattern: RegExp; words: string[] } {
  const words = term.split(" ");
  const longest = words.reduce((best, word) => word.length > best.length ? word : best, "");
  const last = words[words.length - 1];
  const needle = longest === last && last.endsWith("y") ? longest.slice(0, -1) : longest;
  const stem = words.map((word, index) => index === words.length - 1 && word.endsWith("y") ? `${word.slice(0, -1)}(?:y|ies)` : word).join("[ _-]?");
  return { needle, pattern: new RegExp(stem, "g"), words };
}

const matcherCache = new WeakMap<Vocabulary, ReturnType<typeof buildVocabularyMatchers>>();
function buildVocabularyMatchers(vocabulary: Vocabulary) {
  const identifiers = sorted(vocabulary.allowedIdentifiers, value => value).sort((a, b) => b.length - a.length);
  const mask = identifiers.length ? new RegExp(identifiers.map(escapeRegex).join("|"), "gi") : undefined;
  return Object.entries(vocabulary.classes).flatMap(([name, entry]) => entry.terms.map(term => ({ name, term, paths: entry.paths, ...termMatcher(term), mask })));
}
function vocabularyMatchers(vocabulary: Vocabulary) {
  let matchers = matcherCache.get(vocabulary);
  if (!matchers) { matchers = buildVocabularyMatchers(vocabulary); matcherCache.set(vocabulary, matchers); }
  return matchers;
}

/** Matches a single term against one pass of pre-masked text. */
function prepareText(text: string, mask?: RegExp): { original: string; lowered: string } {
  const original = mask ? text.replace(mask, match => " ".repeat(match.length)) : text;
  return { original, lowered: asciiLower(original) };
}

function termHits({ original, lowered }: { original: string; lowered: string }, matcher: ReturnType<typeof termMatcher>): number {
  if (!lowered.includes(matcher.needle)) return 0;
  let hits = 0;
  const rightOk = (end: number): boolean => end === original.length || !alpha(original[end])
    || (upper(original[end]) && (lower(original[end - 1]) || (end + 1 < original.length && lower(original[end + 1]))));
  for (const match of lowered.matchAll(matcher.pattern)) {
    const a = match.index, b = a + match[0].length;
    const leftOk = a === 0 || !alpha(original[a - 1])
      || (upper(original[a]) && (lower(original[a - 1]) || (a + 1 < original.length && lower(original[a + 1]))))
      || (matcher.words.length >= 2 && matcher.words[0].length === 1 && upper(original[a]) && a + 1 < original.length
        && upper(original[a + 1]) && a + 2 < original.length && lower(original[a + 2]));
    if (!leftOk) continue;
    if (rightOk(b)) { hits++; continue; }
    const term = matcher.words[matcher.words.length - 1];
    if (term.endsWith("y") || term.endsWith("s") || (upper(original[b]) && lower(original[b - 1]))) continue;
    if ((lowered.slice(b, b + 2) === "es" && rightOk(b + 2)) || (lowered.slice(b, b + 1) === "s" && rightOk(b + 1))) hits++;
  }
  return hits;
}

function vocabularyExcluded(path: string, vocabulary: Vocabulary): boolean {
  return vocabulary.exclude.some(entry => entry.endsWith("/") ? path.startsWith(entry) : path === entry);
}

function vocabularyText(path: string, text: string, line: number, vocabulary: Vocabulary): Hit[] {
  if (vocabularyExcluded(path, vocabulary)) return [];
  const hits: Hit[] = [];
  const matchers = vocabularyMatchers(vocabulary);
  const mask = matchers[0]?.mask;
  const rawText = prepareText(text, mask);
  const decodedText = text.includes("\\") || text.includes("&#") ? prepareText(decodeEscapes(text), mask) : undefined;
  for (const matcher of matchers) {
    if (!matcher.paths.some(prefix => path.startsWith(prefix))) continue;
    const raw = termHits(rawText, matcher);
    const decoded = decodedText ? termHits(decodedText, matcher) : 0;
    for (let index = 0; index < Math.max(raw, decoded); index++) hits.push({ path, line, rule: rule(matcher.name, matcher.term) });
  }
  return hits;
}

/** Vocabulary matches on one line or path (line 0); the same matcher is used by the repository scan. */
export function scanVocabulary(path: string, text: string, vocabulary: Vocabulary, line = 1): Hit[] {
  return vocabularyText(path, text, line, vocabulary);
}

export function vocabularyHits(path: string, text: string, vocabulary: Vocabulary, line = 1): Hit[] {
  return scanVocabulary(path, text, vocabulary, line);
}

function vocabularyBucket(path: string, vocabulary: Vocabulary): string {
  return vocabulary.buckets.filter(bucket => path.startsWith(bucket)).sort((a, b) => b.length - a.length)[0] ?? "";
}

function vocabularyKey(hit: Hit): [string, string] | undefined {
  if (!hit.rule.startsWith("vocab:")) return undefined;
  const slash = hit.rule.indexOf("/");
  return [hit.rule.slice("vocab:".length, slash), hit.rule.slice(slash + 1).replaceAll("-", " ")];
}

/** Positive counts only; all object keys are sorted for stable baseline diffs. */
export function vocabularyCounts(hits: Hit[], vocabulary: Vocabulary): VocabularyBaseline {
  const counts: VocabularyBaseline = {};
  for (const hit of hits) {
    const key = vocabularyKey(hit);
    if (!key) continue;
    const [name, term] = key;
    const bucket = vocabularyBucket(hit.path, vocabulary);
    ((counts[name] ??= {})[term] ??= {})[bucket] = (counts[name][term][bucket] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([name, terms]) => [
    name, Object.fromEntries(Object.entries(terms).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([term, buckets]) => [
      term, Object.fromEntries(Object.entries(buckets).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)),
    ])),
  ]));
}

/** All baselined and actual coordinates, including missing zeros. */
function coordinates(actual: VocabularyBaseline, baseline: VocabularyBaseline): [string, string, string][] {
  const coordinates = new Set<string>();
  for (const [name, terms] of Object.entries({ ...actual, ...baseline })) {
    for (const term of new Set([...Object.keys(actual[name] ?? {}), ...Object.keys(baseline[name] ?? {})])) {
      for (const bucket of new Set([...Object.keys(actual[name]?.[term] ?? {}), ...Object.keys(baseline[name]?.[term] ?? {})])) {
        coordinates.add(JSON.stringify([name, term, bucket]));
      }
    }
  }
  return [...coordinates].sort().map(value => JSON.parse(value));
}

export function checkVocabulary(hits: Hit[], vocabulary: Vocabulary): string[] {
  const actual = vocabularyCounts(hits, vocabulary);
  return coordinates(actual, vocabulary.baseline).flatMap(([name, term, bucket]) => {
    const found = actual[name]?.[term]?.[bucket] ?? 0;
    const baseline = vocabulary.baseline[name]?.[term]?.[bucket] ?? 0;
    if (found === baseline) return [];
    return [`vocabulary ${name}/${term.replaceAll(" ", "-")} ${JSON.stringify(bucket)}: ${found > baseline ? "new occurrence" : "baseline is stale; run npm run scan:house -- --write-vocabulary-baseline"} (actual ${found}, baseline ${baseline})`];
  });
}

/** Is `domain.objectId` a demo, generic or test id? Allow words match whole `_` tokens, never substrings. */
export function entityIsAllowed(objectId: string, domain = ""): boolean {
  if (ALLOWED_PAIRS.has(`${domain}.${objectId}`)) return true;
  if (objectId.startsWith("demo_") || GENERIC.has(objectId) || SERVICES.has(objectId)) return true;
  const padded = `_${objectId}_`;
  return ALLOWED_WORDS.some((word) => padded.includes(`_${word}_`));
}

/** The text with numeric and `\u` escapes replaced by their characters, so an escaped dot cannot hide an id. */
export function decodeEscapes(line: string): string {
  return line.replace(ESCAPES, (whole, a, b, c, d, e) => {
    const digits = a ?? b ?? c ?? d ?? e;
    const code = parseInt(digits, e === undefined ? 16 : 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

const CODE_SUFFIXES = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs", ".py", ".sh"]);
const STRING = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`[^`\n]*`/g;
const INTERPOLATION = /\$?\{[^{}\n]*\}/g;

/** The parts of a line where an entity id counts. Prose and data files: the whole line. Code: string literals (interpolations
 * blanked, so a property access is not an id) and the line comment. Stylesheets hold class names, never ids. */
function entityZones(line: string, suffix: string): string[] {
  if (suffix === ".css") return [];
  if (!CODE_SUFFIXES.has(suffix)) return [line];
  const zones = [...line.matchAll(STRING)].map((m) => m[0].replace(INTERPOLATION, (x) => " ".repeat(x.length)));
  const mark = line.search(/(?<!:)\/\/|(?<![\w$])#/);
  if (mark >= 0) zones.push(line.slice(mark));
  return zones;
}

function lineRules(line: string, suffix: string, wholeLine: boolean, allow: Allowlist, path: string): string[] {
  const rules: string[] = [];
  for (const zone of wholeLine ? [line] : entityZones(line, suffix)) {
    for (const m of zone.matchAll(ENTITY)) {
      if (zone[(m.index ?? 0) + m[0].length] === "(") continue; // a method call such as `counter.values()`
      if (m[2] === CSS_CLASS_PREFIX && zone[(m.index ?? 0) + m[0].length] === "-") continue; // a selector such as `button.w2-card`
      if (!entityIsAllowed(m[2], m[1])) rules.push("entity");
    }
  }
  if (line.toLowerCase().includes(".local")) {
    for (const m of line.matchAll(LOCAL_HOST)) if (`${m[1]}.local`.toLowerCase() !== "example.local") rules.push("localhost");
  }
  for (const m of line.matchAll(PRIVATE_IP)) if (!allow.addresses.includes(m[0])) rules.push("ipv4");
  for (const _ of line.matchAll(IPV6_ULA)) rules.push("ipv6");
  const lowered = line.toLowerCase();
  if (lowered.includes(".ts.net")) for (const _ of line.matchAll(TAILNET)) rules.push("tailnet");
  for (const m of line.matchAll(VIN)) {
    const token = m[0];
    if (token !== token.toUpperCase() && token !== token.toLowerCase()) continue; // mixed case is base64 or a hash
    if ((token.match(/\d/g)?.length ?? 0) >= 3 && (token.match(/[a-z]/gi)?.length ?? 0) >= 3) rules.push("vin");
  }
  for (const m of line.matchAll(HEX)) {
    if (new Set(m[0].toLowerCase()).size > 4 && !allow.hexPaths.some((prefix) => path.startsWith(prefix))) rules.push("hex"); // forty of one digit is a placeholder
  }
  for (const m of line.matchAll(USER_PATH)) if (!GENERIC_USERS.has(m[1])) rules.push("userpath");
  return rules;
}

/** Every finding in one file's text. A line holding an escape is scanned as written and decoded; the larger count per rule wins. */
export function scanText(path: string, text: string, allow: Allowlist = { addresses: [], hexPaths: [], debt: {} }): Hit[] {
  return [...(allow.vocabulary ? vocabularyText(path, path, 0, allow.vocabulary) : []), ...scanTextContent(path, text, allow)];
}

function scanTextContent(path: string, text: string, allow: Allowlist): Hit[] {
  const hits: Hit[] = [];
  const suffix = extname(path).toLowerCase();
  text.split(/\r?\n/).forEach((line, index) => {
    if (allow.vocabulary) hits.push(...vocabularyText(path, line, index + 1, allow.vocabulary));
    if (SKIP_SUFFIXES.has(suffix) || SKIP_FILES.has(path.split("/").pop() ?? "")) return;
    const raw = lineRules(line, suffix, false, allow, path);
    const decoded = decodeEscapes(line);
    const rules = [...raw];
    if (decoded !== line) {
      const seen = new Map<string, number>();
      for (const rule of raw) seen.set(rule, (seen.get(rule) ?? 0) + 1);
      for (const rule of lineRules(decoded, suffix, true, allow, path)) {
        if ((seen.get(rule) ?? 0) > 0) seen.set(rule, seen.get(rule)! - 1);
        else rules.push(rule);
      }
    }
    for (const rule of rules) hits.push({ path, line: index + 1, rule });
  });
  return hits;
}

/** Tracked paths from `git ls-files`, the working tree, so uncommitted edits are scanned too. */
export function trackedFiles(root = process.cwd()): string[] {
  return execFileSync("git", ["-C", root, "ls-files", "-z"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\0").filter(Boolean);
}

/** Missing files allow nothing in synthetic repos; malformed or invalid config fails closed. */
export function loadAllowlist(file = resolve(dirname(fileURLToPath(import.meta.url)), "house-scan.json"), required = false): Allowlist {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if (!required && (error as NodeJS.ErrnoException).code === "ENOENT") return { addresses: [], hexPaths: [], debt: {} };
    throw error;
  }
  return parseAllowlist(text);
}

function parseAllowlist(text: string): Allowlist {
  const data: unknown = JSON.parse(text);
  if (!isRecord(data)) throw new Error("invalid house scan config");
  if (data.addresses !== undefined && !strings(data.addresses) || data.hexPaths !== undefined && !strings(data.hexPaths)
    || data.debt !== undefined && (!isRecord(data.debt) || Object.values(data.debt).some(value => typeof value !== "number" || !Number.isInteger(value) || value < 0))) throw new Error("invalid house scan config");
  return {
    addresses: (data.addresses ?? []) as string[], hexPaths: (data.hexPaths ?? []) as string[], debt: (data.debt ?? {}) as Record<string, number>,
    ...(Object.hasOwn(data, "vocabulary") ? { vocabulary: validateVocabulary(data.vocabulary) } : {}),
  };
}

/** Drop what the allowlist tolerates: allowed addresses and public-id paths are removed upstream; debt files may keep up to their ceiling. */
export function applyDebt(hits: Hit[], allow: Allowlist): { failures: Hit[]; tolerated: number } {
  const byPath = new Map<string, Hit[]>();
  for (const hit of hits) if (!vocabularyKey(hit)) byPath.set(hit.path, [...(byPath.get(hit.path) ?? []), hit]);
  const failures: Hit[] = [];
  let tolerated = 0;
  for (const [path, list] of byPath) {
    const ceiling = allow.debt[path] ?? 0;
    if (list.length <= ceiling) tolerated += list.length;
    else failures.push(...list);
  }
  return { failures, tolerated };
}

/** Debt entries whose actual structural count fell below their ceiling, including deleted files. */
export function staleDebt(hits: Hit[], allow: Allowlist): string[] {
  const counts = new Map<string, number>();
  for (const hit of hits) if (!vocabularyKey(hit)) counts.set(hit.path, (counts.get(hit.path) ?? 0) + 1);
  return Object.keys(allow.debt).filter(path => (counts.get(path) ?? 0) < allow.debt[path]).sort();
}

/** Scan every tracked text file. */
export function scanTree(allow: Allowlist = loadAllowlist(), root = process.cwd()): Hit[] {
  const hits: Hit[] = [];
  for (const path of trackedFiles(root)) {
    const stat = lstatSync(resolve(root, path), { throwIfNoEntry: false });
    if (!stat) continue; // git still lists deleted-but-unstaged paths until commit
    if (allow.vocabulary) hits.push(...vocabularyText(path, path, 0, allow.vocabulary));
    if (stat.isDirectory()) continue;
    if (SKIP_SUFFIXES.has(extname(path).toLowerCase()) && extname(path).toLowerCase() !== ".svg" || SKIP_FILES.has(path.split("/").pop() ?? "") && (!allow.vocabulary || vocabularyExcluded(path, allow.vocabulary))) continue;
    let buffer: Buffer;
    try {
      buffer = readFileSync(resolve(root, path));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      if ((error as NodeJS.ErrnoException).code === "EISDIR") continue;
      throw error;
    }
    if (buffer.length > MAX_BYTES || buffer.includes(0)) continue;
    hits.push(...scanTextContent(path, buffer.toString("utf8"), allow));
  }
  return hits;
}

function git(root: string, args: string[]): string {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

export function baseAllowlist(ref: string, root = process.cwd(), config = CONFIG_PATH): { allow: Allowlist; mergeBase: string } {
  const mergeBase = git(root, ["merge-base", ref, "HEAD"]);
  if (!mergeBase) throw new Error("git merge-base returned no commit");
  const text = execFileSync("git", ["-C", root, "show", `${mergeBase}:${config}`], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return { allow: parseAllowlist(text), mergeBase };
}

function covered(bucket: string, paths: string[]): boolean { return paths.some(prefix => bucket.startsWith(prefix)); }

/** Config changes may tighten an existing rule, never weaken it. */
export function monotonic(head: Allowlist, base: Allowlist): string[] {
  const failures: string[] = [];
  const headVocab = head.vocabulary, baseVocab = base.vocabulary;
  if (baseVocab && !headVocab) failures.push("vocabulary removed");
  if (headVocab && baseVocab) {
    if (headVocab.version !== baseVocab.version) failures.push("vocabulary version changed");
    if (JSON.stringify(headVocab.buckets) !== JSON.stringify(baseVocab.buckets)) failures.push("vocabulary buckets changed");
    for (const value of headVocab.exclude) if (!baseVocab.exclude.includes(value)) failures.push(`vocabulary exclude added: ${value}`);
    for (const value of headVocab.allowedIdentifiers) if (!baseVocab.allowedIdentifiers.includes(value)) failures.push(`vocabulary allowedIdentifiers added: ${value}`);
    for (const [name, entry] of Object.entries(baseVocab.classes)) {
      const next = headVocab.classes[name];
      if (!next) { failures.push(`vocabulary class removed: ${name}`); continue; }
      for (const term of entry.terms) if (!next.terms.includes(term)) failures.push(`vocabulary term removed: ${name}/${term}`);
      for (const prefix of entry.paths) if (!next.paths.some(value => prefix.startsWith(value))) failures.push(`vocabulary paths narrowed: ${name}/${prefix}`);
      for (const [term, buckets] of Object.entries(baseVocab.baseline[name] ?? {})) {
        if (!entry.terms.includes(term)) continue;
        for (const [bucket, count] of Object.entries(buckets)) if (covered(bucket, entry.paths)
          && (headVocab.baseline[name]?.[term]?.[bucket] ?? 0) > count) failures.push(`vocabulary baseline raised: ${name}/${term}/${bucket}`);
      }
    }
    for (const [name, terms] of Object.entries(headVocab.baseline)) for (const [term, buckets] of Object.entries(terms)) {
      const baseClass = baseVocab.classes[name];
      if (!baseClass || !baseClass.terms.includes(term)) continue;
      for (const bucket of Object.keys(buckets)) if (covered(bucket, baseClass.paths) && (baseVocab.baseline[name]?.[term]?.[bucket] ?? 0) === 0)
        failures.push(`vocabulary baseline raised: ${name}/${term}/${bucket}`);
    }
  }
  for (const [path, ceiling] of Object.entries(head.debt)) {
    if (!Object.hasOwn(base.debt, path)) failures.push(`debt path added: ${path}`);
    else if (ceiling > base.debt[path]) failures.push(`debt ceiling raised: ${path}`);
  }
  for (const address of head.addresses) if (!base.addresses.includes(address)) failures.push(`addresses entry added: ${address}`);
  for (const prefix of head.hexPaths) if (!base.hexPaths.includes(prefix)) failures.push(`hexPaths entry added: ${prefix}`);
  return failures;
}

function baselineFile(file: string, baseline: VocabularyBaseline): void {
  const text = readFileSync(file, "utf8");
  const marker = /"baseline"\s*:\s*/g.exec(text);
  if (!marker) throw new Error("vocabulary baseline key missing");
  const start = marker.index + marker[0].length;
  if (text[start] !== "{") throw new Error("invalid vocabulary baseline position");
  let end = start, depth = 0, quoted = false, escaped = false;
  for (; end < text.length; end++) {
    const char = text[end];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "{" || char === "[") depth++;
    else if (char === "}" || char === "]") { depth--; if (!depth) { end++; break; } }
  }
  const indent = /^([ \t]*)"baseline"/m.exec(text)?.[1] ?? "";
  const replacement = JSON.stringify(baseline, null, 2).replaceAll("\n", `\n${indent}`);
  writeFileSync(file, text.slice(0, start) + replacement + text.slice(end));
}

function changedFiles(root: string, mergeBase: string): Set<string> {
  return new Set(git(root, ["diff", "--name-only", mergeBase]).split(/\r?\n/).filter(Boolean));
}

function options(args: string[]): { base?: string; baseConfig?: string; write: boolean } {
  let base: string | undefined, baseConfig: string | undefined, write = false;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === "--write-vocabulary-baseline") write = true;
    else if (arg === "--base" || arg === "--base-config") {
      const value = args[++index];
      if (!value || value.startsWith("--")) throw new Error(`${arg} requires a value`);
      if (arg === "--base") base = value; else baseConfig = value;
    } else throw new Error(`unknown option: ${arg}`);
  }
  return { base, baseConfig, write };
}

export function runHouseScan(args: string[] = process.argv.slice(2), root = process.cwd(), config = CONFIG_PATH): number {
  try {
    const opts = options(args);
    const configFile = resolve(root, config);
    const allow = loadAllowlist(configFile);
    let base: Allowlist | undefined, mergeBase: string | undefined;
    if (opts.base) {
      if (opts.baseConfig) mergeBase = git(root, ["merge-base", opts.base, "HEAD"]);
      else ({ allow: base, mergeBase } = baseAllowlist(opts.base, root, config));
    }
    if (opts.baseConfig) base = loadAllowlist(resolve(root, opts.baseConfig), true);
    if (base && !base.vocabulary && allow.vocabulary) console.log("vocabulary introduced; equality only");
    const hits = scanTree(allow, root);
    const { failures, tolerated } = applyDebt(hits, allow);
    const stale = staleDebt(hits, allow);
    const vocabulary = allow.vocabulary ? checkVocabulary(hits, allow.vocabulary) : [];
    if (opts.write) {
      if (!allow.vocabulary) throw new Error("vocabulary is missing");
      if (base) {
        const next = { ...allow, vocabulary: { ...allow.vocabulary, baseline: vocabularyCounts(hits, allow.vocabulary) } };
        const monotonicFailures = monotonic(next, base);
        if (monotonicFailures.length) { for (const failure of monotonicFailures) console.log(failure); return 1; }
      }
      baselineFile(configFile, vocabularyCounts(hits, allow.vocabulary));
      return 0;
    }
    const configFailures = base ? monotonic(allow, base) : [];
    const changed = mergeBase ? changedFiles(root, mergeBase) : new Set<string>();
    const details = [...failures, ...(vocabulary.length ? hits.filter(hit => vocabularyKey(hit)) : [])].sort((a, b) => Number(changed.has(b.path)) - Number(changed.has(a.path)));
    for (const hit of details.slice(0, 50)) console.log(`${hit.path}:${hit.line} ${hit.rule}`);
    for (const failure of [...configFailures, ...vocabulary, ...stale.map(path => `debt baseline is stale: ${path} (actual ${hits.filter(hit => hit.path === path && !vocabularyKey(hit)).length}, ceiling ${allow.debt[path]})`)]) console.log(failure);
    const counts = new Map<string, number>();
    for (const hit of failures) counts.set(hit.rule, (counts.get(hit.rule) ?? 0) + 1);
    console.log(`house-scan: ${failures.length} hit(s), ${tolerated} tolerated as debt${[...counts].map(([rule, n]) => ` ${rule}=${n}`).join("")}`);
    return failures.length || stale.length || vocabulary.length || configFailures.length ? 1 : 0;
  } catch (error) {
    console.error(`house-scan: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runHouseScan();
}
