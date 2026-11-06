import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  README_START, README_END, validateReleases, readReleases,
  renderChangelog, renderLatestRelease, updateReadme, syncReleases,
} from "./generate.mjs";

const sample = () => ({ schemaVersion: 1, releases: [
  { id: "sample-release", date: "2026-11-07", title: "기능 요약", summary: "공개할 설명", changes: [{ type: "added", text: "첫 기능 추가" }] },
] });
const markerReadme = (newline = "\n") => ["# Lab", "", "앞 문장", README_START, "예전 요약", README_END, "뒤 문장", ""].join(newline);

function fixture(t, { readme = markerReadme(), source = sample() } = {}) {
  const root = mkdtempSync(join(tmpdir(), "lab-changelog-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "web/content"), { recursive: true });
  writeFileSync(join(root, "web/content/releases.json"), JSON.stringify(source));
  writeFileSync(join(root, "README.md"), readme);
  return root;
}

test("reviewed JSON drives matching source summaries without a made-up version or deployment claim", () => {
  const value = sample();
  const changelog = renderChangelog(value);
  const readme = renderLatestRelease(value);
  for (const output of [changelog, readme]) {
    assert(output.includes(value.releases[0].title));
    assert(output.includes(value.releases[0].summary));
    assert(output.includes("실제 운영 배포"));
    assert(!output.includes("v0.1.1"));
  }
  assert(changelog.includes(value.releases[0].changes[0].text));
  assert(!changelog.includes("](/blog/"), "GitHub Markdown needs a real site origin, not a web-root link");
});

test("empty history is explicit; the generator never invents an entry", () => {
  const value = { schemaVersion: 1, releases: [] };
  assert(renderChangelog(value).includes("아직 등록한 공개 변경 기록이 없습니다."));
  assert(renderLatestRelease(value).includes("아직 등록한 공개 변경 기록이 없습니다."));
});

test("rejects added deployment/version/secret fields and unknown change categories", () => {
  for (const change of [
    (v) => { v.schemaVersion = 2; },
    (v) => { v.version = "0.1.1"; },
    (v) => { v.releases[0].deployment = "success"; },
    (v) => { v.releases[0].token = "placeholder"; },
    (v) => { v.releases[0].changes[0].type = "raw-log"; },
    (v) => { v.releases[0].changes[0].url = "https://example.com"; },
  ]) {
    const value = sample(); change(value);
    assert.throws(() => validateReleases(value));
  }
});

test("rejects malformed shape, controls, missing text and oversized input values", () => {
  const invalid = [null, [], {}, { schemaVersion: 1, releases: {} }];
  for (const value of invalid) assert.throws(() => validateReleases(value));
  for (const change of [
    (v) => { delete v.releases[0].summary; },
    (v) => { v.releases[0].title = " "; },
    (v) => { v.releases[0].summary = " trailing "; },
    (v) => { v.releases[0].summary = "한 줄\n두 줄"; },
    (v) => { v.releases[0].title = "title\u2028second"; },
    (v) => { v.releases[0].summary = "a".repeat(401); },
    (v) => { v.releases[0].title = "😀".repeat(51); },
    (v) => { v.releases[0].id = "../other"; },
    (v) => { v.releases[0].changes = []; },
    (v) => { v.releases[0].changes = Array.from({ length: 31 }, () => ({ type: "added", text: "a" })); },
  ]) {
    const value = sample(); change(value);
    assert.throws(() => validateReleases(value));
  }
});

test("validates the calendar and newest-first ordering; same-day records stay in author order", () => {
  for (const date of ["0000-01-01", "2026-02-29", "2026-11-31", "2026-13-01", "2026-1-01", "2026-11-07T00:00:00Z"]) {
    const value = sample(); value.releases[0].date = date;
    assert.throws(() => validateReleases(value));
  }
  const leap = sample(); leap.releases[0].date = "2024-02-29";
  assert.equal(validateReleases(leap), leap);
  const value = sample(); value.releases.push({ ...structuredClone(value.releases[0]), id: "second" });
  assert.equal(validateReleases(value).releases[1].id, "second");
  value.releases[1].date = "2026-11-08";
  assert.throws(() => validateReleases(value), /newest first/);
});

test("duplicate stable IDs are rejected even when the dates and summaries differ", () => {
  const value = sample(); value.releases.push({ ...structuredClone(value.releases[0]), date: "2026-11-06", summary: "다른 설명" });
  assert.throws(() => validateReleases(value), /Duplicate release ID/);
});

test("HTML, Markdown links, image syntax and code fences remain literal text", () => {
  const value = sample();
  value.releases[0].summary = '<img src=x onerror=alert(1)> & [text](javascript:alert(1)) ![pic](https://example.com/x) ```';
  for (const output of [renderChangelog(value), renderLatestRelease(value)]) {
    assert(!output.includes("<img"));
    assert(output.includes("&lt;img"));
    assert(output.includes("\\[text\\]\\(javascript:"));
    assert(output.includes("\\!\\[pic\\]"));
    assert(output.includes("\\`\\`\\`"));
  }
});

test("README refresh preserves every byte outside markers including CRLF and unrelated live cards", () => {
  for (const newline of ["\n", "\r\n"]) {
    const original = markerReadme(newline) + "![운영 카드](https://example.com/blog/lab-release-card)";
    const updated = updateReadme(original, sample());
    assert.equal(updated.slice(0, updated.indexOf(README_START)), original.slice(0, original.indexOf(README_START)));
    assert.equal(updated.slice(updated.indexOf(README_END)), original.slice(original.indexOf(README_END)));
    if (newline === "\r\n") assert(!/(?<!\r)\n/.test(updated));
    assert.equal(updateReadme(updated, sample()), updated);
  }
});

test("missing, duplicate, reversed or inline markers fail before output creation", (t) => {
  for (const readme of ["# Lab\n", `${README_START}\n`, `${README_END}\n${README_START}\n`, `${README_START}\n${README_START}\n${README_END}`, `prefix ${README_START}\n${README_END}`, `${README_START}\n${README_END}suffix`]) {
    const root = fixture(t, { readme });
    assert.throws(() => syncReleases({ root, write: true }), /marker/);
    assert.equal(readFileSync(join(root, "README.md"), "utf8"), readme);
    assert.throws(() => readFileSync(join(root, "CHANGELOG.md")), { code: "ENOENT" });
  }
});

test("check detects drift without writes; generation is deterministic and preserves the source", (t) => {
  const root = fixture(t);
  const sourcePath = join(root, "web/content/releases.json");
  const original = readFileSync(sourcePath, "utf8");
  const first = syncReleases({ root, write: true });
  assert.equal(first.changed, 2);
  assert.deepEqual(syncReleases({ root }), { releases: 1, changed: 0, readme: true });
  const changelogPath = join(root, "CHANGELOG.md");
  writeFileSync(changelogPath, "manual edit\n");
  assert.throws(() => syncReleases({ root }), /differ/);
  assert.equal(readFileSync(changelogPath, "utf8"), "manual edit\n");
  syncReleases({ root, write: true });
  assert.equal(syncReleases({ root, write: true }).changed, 0);
  assert.equal(readFileSync(sourcePath, "utf8"), original);
});

test("changelog-only bootstrap leaves another owner's README untouched; default check still requires it", (t) => {
  const root = fixture(t, { readme: "# Owned by another task\n" });
  assert.equal(syncReleases({ root, write: true, changelogOnly: true }).changed, 1);
  assert.equal(readFileSync(join(root, "README.md"), "utf8"), "# Owned by another task\n");
  assert.equal(syncReleases({ root, changelogOnly: true }).changed, 0);
  assert.throws(() => syncReleases({ root }), /marker/);
});

test("bad JSON or oversized source stops generation without replacing outputs", (t) => {
  const root = fixture(t);
  const path = join(root, "web/content/releases.json");
  writeFileSync(path, "{invalid");
  assert.throws(() => readReleases(path), /Invalid public releases JSON/);
  assert.throws(() => syncReleases({ root, write: true }));
  writeFileSync(path, " ".repeat(1024 * 1024 + 1));
  assert.throws(() => readReleases(path), /bounded regular/);
  assert.equal(readFileSync(join(root, "README.md"), "utf8"), markerReadme());
});

test("CLI rejects unknown/mutually exclusive arguments without touching repository outputs", () => {
  const script = fileURLToPath(new URL("./generate.mjs", import.meta.url));
  for (const args of [[], ["--publish"], ["--write", "--check"], ["--check", "--root=other"]]) {
    const child = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
    assert.equal(child.status, 1);
    assert.match(child.stderr, /Usage:/);
  }
});
