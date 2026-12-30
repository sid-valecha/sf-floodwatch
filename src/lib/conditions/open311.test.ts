import assert from "node:assert/strict";
import { test } from "node:test";
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { blockOf, fetch311, parse311, type Raw311 } from "./open311.ts";
// @ts-expect-error TS5097
import { getServerCity } from "../cities/server.ts";

const cfg = getServerCity("sf").open311!;
const now = Date.parse("2026-12-30T23:30:00Z");
const flood = { "oform.puc_sewer.Nature_of_request": "Flooding", "oform.puc_sewer.Request_type": "On street" };
const call = (o: Partial<Raw311> & { description?: string }): Raw311 => ({ service_request_id: "1", status: "open", requested_datetime: "2026-12-30T23:12:39Z", address: "Intersection 5th Ave, Judah St", lat: 37.7622, long: -122.4628, details: flood, ...o });
const parse = (raw: Raw311[]) => parse311(raw, cfg, now, () => "Inner Sunset");

test("house numbers become blocks, corners stay corners", () => {
  assert.equal(blockOf("1880 Illinois St")?.label, "1800 block of Illinois St");
  assert.equal(blockOf("49 Alemany Blvd")?.label, "first block of Alemany Blvd");
  assert.equal(blockOf("701 FRANKLIN ST Apt 4, Virtual, SAN FRANCISCO, CA 94102, US")?.label, "700 block of FRANKLIN ST");
  assert.equal(blockOf("Intersection Rosie Lee Ln, Espanola St")?.label, "Rosie Lee Ln & Espanola St");
  assert.equal(blockOf(""), null);
});

test("only open, recent, on-street flooding is kept", () => {
  assert.equal(parse([call({})]).length, 1);
  for (const bad of [
    { status: "closed" },
    { details: { ...flood, "oform.puc_sewer.Request_type": "On property" } },
    { details: { ...flood, "oform.puc_sewer.Nature_of_request": "Catch basin" } },
    { details: null },
    { requested_datetime: "2026-12-30T08:00:00Z" },
    { lat: undefined },
    { service_request_id: "../x" },
  ])
    assert.equal(parse([call(bad)]).length, 0, JSON.stringify(bad));
  assert.equal(parse311([call({})], cfg, now, () => null).length, 0, "outside every neighborhood");
});

test("the caller's words, photo and house number never leave the server", () => {
  const [r] = parse([call({ address: "1880 Illinois St", lat: 37.75381, long: -122.38642, description: "call me at 555-0100" })]);
  assert.doesNotMatch(JSON.stringify(r), /1880|555|media|description/);
  assert.deepEqual([r.lat, r.lng, r.approximate], [37.754, -122.386, true]);
});

test("calls about one spot become one pin", () => {
  const out = parse([call({}), call({ service_request_id: "2", lat: 37.7623 }), call({ service_request_id: "3", lat: 37.79 })]);
  assert.deepEqual(out.map((r) => r.alsoReportedBy ?? 0), [1, 0]);
});

test("a failed page fails the whole read, so a partial list is never shown as complete", async () => {
  const page = Array.from({ length: 100 }, (_, i) => call({ service_request_id: String(i) }));
  const f = (async (u: string) => (/page=1$/.test(u) ? Response.json(page) : new Response("", { status: 503 }))) as unknown as typeof fetch;
  await assert.rejects(fetch311(cfg, now, () => "x", f), /311 503/);
});
