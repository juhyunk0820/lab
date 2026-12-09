import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { projectTile } from "./project-tile.ts";
import { projectPhotoUrl } from "./catalog-media.ts";

const photo = (width, height) => ({ id: "73ead47c-efb3-4fd5-b573-6ea1751d2343", alt: "대표 사진", width, height });

test("a project with a cover photo shows that photo in its home tile", () => {
  assert.deepEqual(projectTile("주식 자동매매 앱", photo(1800, 1125)),
    { kind: "photo", src: "/project-media/73ead47c-efb3-4fd5-b573-6ea1751d2343", wide: true });
});

test("the tile address matches the detail page's photo address", () => {
  assert.equal(projectTile("x", photo(10, 10)).src, projectPhotoUrl(photo(10, 10).id));
});

test("a square logo is drawn whole, not zoomed", () => {
  assert.equal(projectTile("AI 펫닥터", photo(230, 220)).wide, false);
});

test("without a cover the tile falls back to the title's first letter", () => {
  assert.deepEqual(projectTile(" 개인 홈랩"), { kind: "letter", letter: "개" });
});

test("photo tiles use the media route the public gateway already passes", async () => {
  const conf = await readFile(new URL("../../ops/public-preview.conf", import.meta.url), "utf8");
  const route = conf.match(/location ~ "(\^\/project-media\/[^"]+)"/);
  assert.ok(route, "public gateway has a project-media route");
  assert.match(projectTile("x", photo(1800, 1125)).src, new RegExp(route[1]));
});
