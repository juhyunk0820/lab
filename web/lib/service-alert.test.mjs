import assert from "node:assert/strict";
import test from "node:test";
import { alertText, parseWebhook, sendAlert, webhookName } from "./service-alert.ts";
import { answers, duration, serviceState } from "./service-status.ts";

const discord = "https://discord.com/api/webhooks/123/abc_DEF-1";

test("only known webhook addresses are accepted", () => {
  for (const url of [discord, "https://hooks.slack.com/services/T0/B0/xyz", "https://ntfy.sh/lab-alerts"]) assert.equal(parseWebhook(` ${url} `), url);
  for (const url of ["http://ntfy.sh/a", "https://ntfy.sh/a?x=1", "https://ntfy.sh/", "https://ntfy.sh/a/b", "https://user@ntfy.sh/a", "https://ntfy.sh:8443/a",
    "https://discord.com.example.test/api/webhooks/1/a", "https://discord.com/api/users", "https://127.0.0.1/api/webhooks/1/a", "constructor", ""]) assert.equal(parseWebhook(url), null, url);
  assert.equal(webhookName(discord), "Discord");
});

test("each service gets its own body, and a refused message is not repeated", async () => {
  const calls = [];
  const get = status => async (url, init) => { calls.push({ url, ...init }); return new Response(null, { status }); };
  assert.equal(await sendAlert(discord, "hi @everyone", get(204), 0), true);
  assert.deepEqual(JSON.parse(calls[0].body), { content: "hi @everyone", allowed_mentions: { parse: [] } });
  assert.equal(calls[0].redirect, "error");
  assert.equal(await sendAlert("https://ntfy.sh/lab", "글", get(200), 0), true);
  assert.equal(calls[1].body, "글");
  assert.equal(await sendAlert("https://hooks.slack.com/services/T/B/x", "글", get(404), 0), false);
  assert.equal(calls.length, 3);
  assert.equal(await sendAlert(discord, "글", get(500), 0), false);
  assert.equal(calls.length, 5, "a server error is tried once more");
  assert.equal(await sendAlert("https://example.test/x", "글", get(200), 0), false);
  assert.equal(calls.length, 5);
});

test("messages say when it stopped and how long it lasted", () => {
  const since = "2026-12-26T19:00:00Z";
  assert.match(alertText({ event: "down", name: "API", since, at: since }), /API: 응답이 없습니다\. 12월 27일 04:00부터/);
  assert.match(alertText({ event: "up", name: "API", since, at: "2026-12-26T20:05:00Z" }), /1시간 5분 동안/);
  assert.equal(alertText({}), null);
  assert.equal(duration(since, "2026-12-26T19:00:10Z"), "1분");
  assert.equal(duration(since, "2026-12-29T20:00:00Z"), "3일");
});

test("an old answer says nothing about now", () => {
  const now = Date.parse("2026-12-27T00:00:00Z");
  assert.equal(serviceState(true, new Date(now - 60_000), now), "healthy");
  assert.equal(serviceState(false, new Date(now - 60_000), now), "stopped");
  assert.equal(serviceState(true, new Date(now - 301_000), now), "unknown");
  assert.equal(serviceState(null, null, now), "unknown");
});

test("a check accepts 200 to 399 and never follows or throws", async () => {
  const get = status => async (_, init) => { assert.equal(init.redirect, "manual"); return new Response(null, { status }); };
  assert.equal(await answers("http://a.test", get(200)), true);
  assert.equal(await answers("http://a.test", get(302)), true);
  assert.equal(await answers("http://a.test", get(503)), false);
  assert.equal(await answers("http://a.test", async () => { throw new Error("down"); }), false);
});
