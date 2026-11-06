import assert from "node:assert/strict";
import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const README_START = "<!-- lab:latest-release:start -->";
export const README_END = "<!-- lab:latest-release:end -->";
export const PUBLIC_RELEASE_PATH = "/blog/lab-updates";
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const schema = JSON.parse(readFileSync(new URL("./releases.schema.json", import.meta.url), "utf8"));
const labels = { added: "추가", changed: "개선", fixed: "수정", security: "보안" };
const maxFileBytes = 1024 * 1024;

// Only the schema keywords used in releases.schema.json are needed. Both the
// machine-readable contract and this validator read the same limits and enums.
function validateValue(value, rule, path) {
  if (rule.$ref) {
    assert(rule.$ref.startsWith("#/$defs/"), "Only local release schema references are supported.");
    return validateValue(value, schema.$defs[rule.$ref.slice(8)], path);
  }
  if (Object.hasOwn(rule, "const")) assert.equal(value, rule.const, `${path}: unsupported schema version`);
  if (rule.enum) assert(rule.enum.includes(value), `${path}: unknown value`);
  if (rule.type === "object") {
    assert(value !== null && typeof value === "object" && !Array.isArray(value), `${path}: expected object`);
    for (const key of rule.required ?? []) assert(Object.hasOwn(value, key), `${path}: missing ${key}`);
    for (const key of Object.keys(value)) {
      assert(Object.hasOwn(rule.properties, key), `${path}: unknown field ${key}`);
      validateValue(value[key], rule.properties[key], `${path}.${key}`);
    }
  } else if (rule.type === "array") {
    assert(Array.isArray(value), `${path}: expected array`);
    assert(value.length >= (rule.minItems ?? 0) && value.length <= rule.maxItems, `${path}: invalid item count`);
    value.forEach((item, index) => validateValue(item, rule.items, `${path}[${index}]`));
  } else if (rule.type === "string") {
    assert.equal(typeof value, "string", `${path}: expected string`);
    const length = [...value].length;
    assert(value.trim() === value && length >= (rule.minLength ?? 1) && length <= (rule.maxLength ?? 1000) && value.length <= (rule.maxLength ?? 1000), `${path}: invalid text length or whitespace`);
    if (rule.pattern) assert(new RegExp(rule.pattern, "u").test(value), `${path}: invalid text format`);
  } else {
    assert(rule.type === "integer" && Number.isInteger(value), `${path}: expected integer`);
  }
}

export function validateReleases(value) {
  validateValue(value, schema, "releases");
  const ids = new Set();
  let previousDate = "9999-12-31";
  for (const entry of value.releases) {
    assert(!ids.has(entry.id), `Duplicate release ID: ${entry.id}`);
    ids.add(entry.id);
    const date = new Date(`${entry.date}T00:00:00Z`);
    assert(!entry.date.startsWith("0000-") && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === entry.date, `Invalid release date: ${entry.id}`);
    assert(entry.date <= previousDate, "Releases must be ordered newest first.");
    previousDate = entry.date;
  }
  return value;
}

function readBoundedFile(path, { optional = false } = {}) {
  let info;
  try { info = lstatSync(path); } catch (error) {
    if (optional && error.code === "ENOENT") return null;
    throw error;
  }
  assert(info.isFile() && !info.isSymbolicLink() && info.size <= maxFileBytes, `Expected a bounded regular file: ${path}`);
  return readFileSync(path, "utf8");
}

export function readReleases(path) {
  const text = readBoundedFile(path);
  let value;
  try { value = JSON.parse(text); } catch { throw new Error("Invalid public releases JSON."); }
  return validateReleases(value);
}

export function escapeMarkdown(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replace(/[\\`*_{}\[\]()#+.!|~\-]/g, "\\$&");
}

export function renderChangelog(value) {
  validateReleases(value);
  const lines = [
    "# 변경 기록", "",
    "<!-- Generated from web/content/releases.json; edit that source, then run node ops/changelog/generate.mjs --write. -->", "",
    "검토한 공개 소스 변경 요약입니다. CI 통과와 실제 운영 배포 성공은 별도 상태입니다.", "",
    "[운영 기록 안내](README.md) · [원본](web/content/releases.json) · [작성·검증 안내](ops/changelog/README.md)", "",
  ];
  if (!value.releases.length) lines.push("아직 등록한 공개 변경 기록이 없습니다.", "");
  for (const entry of value.releases) {
    lines.push(`## ${entry.date} · ${escapeMarkdown(entry.title)}`, "", escapeMarkdown(entry.summary), "");
    for (const change of entry.changes) lines.push(`- **${labels[change.type]}**: ${escapeMarkdown(change.text)}`);
    lines.push("");
  }
  return lines.join("\n");
}

export function renderLatestRelease(value) {
  validateReleases(value);
  const latest = value.releases[0];
  const lines = ["## 최근 소스 변경", ""];
  if (latest) lines.push(`**${latest.date} · ${escapeMarkdown(latest.title)}**`, "", escapeMarkdown(latest.summary), "");
  else lines.push("아직 등록한 공개 변경 기록이 없습니다.", "");
  lines.push("검토한 소스 변경 요약이며 실제 운영 배포 상태와 구분합니다.", "",
    "[전체 변경 기록](CHANGELOG.md)");
  return lines.join("\n");
}

export function updateReadme(text, value) {
  const start = text.indexOf(README_START);
  const end = text.indexOf(README_END);
  assert(start >= 0 && end > start && text.indexOf(README_START, start + 1) < 0 && text.indexOf(README_END, end + 1) < 0,
    "README needs exactly one ordered lab:latest-release marker pair.");
  const lineBoundary = (index) => index === 0 || text[index - 1] === "\n";
  const lineEnd = (index) => index === text.length || text[index] === "\n" || text.slice(index, index + 2) === "\r\n";
  assert(lineBoundary(start) && lineBoundary(end) && lineEnd(start + README_START.length) && lineEnd(end + README_END.length),
    "README markers must occupy their own lines.");
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const body = renderLatestRelease(value).replaceAll("\n", newline);
  return text.slice(0, start + README_START.length) + newline + body + newline + text.slice(end);
}

// Validate every input and marker before either output is changed. This never
// creates markers, edits package versions, runs Git, or contacts a remote host.
export function syncReleases({ root = ROOT, write = false, changelogOnly = false } = {}) {
  const value = readReleases(resolve(root, "web/content/releases.json"));
  const changelogPath = resolve(root, "CHANGELOG.md");
  const existing = readBoundedFile(changelogPath, { optional: true });
  const expected = renderChangelog(value);
  const outputs = [{ path: changelogPath, existing, expected }];
  if (!changelogOnly) {
    const path = resolve(root, "README.md");
    const existing = readBoundedFile(path);
    outputs.push({ path, existing, expected: updateReadme(existing, value) });
  }
  const stale = outputs.filter((output) => output.existing !== output.expected);
  if (!write) assert(!stale.length, "Generated release notes differ; run node ops/changelog/generate.mjs --write and review the diff.");
  else for (const output of stale) writeFileSync(output.path, output.expected, "utf8");
  return { releases: value.releases.length, changed: stale.length, readme: !changelogOnly };
}

export function runCli(args) {
  assert(args.length >= 1 && args.length <= 2 && ["--write", "--check"].includes(args[0]) && (args.length === 1 || args[1] === "--changelog-only"),
    "Usage: node ops/changelog/generate.mjs (--check|--write) [--changelog-only]");
  return syncReleases({ write: args[0] === "--write", changelogOnly: args[1] === "--changelog-only" });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = runCli(process.argv.slice(2));
    console.log(`Public release notes OK: ${result.releases} entry(s); ${result.changed} output(s) changed; README ${result.readme ? "included" : "excluded"}.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
