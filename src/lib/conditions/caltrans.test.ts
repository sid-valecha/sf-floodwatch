import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchClosures, parseClosures, type RawClosure } from "./caltrans.ts";

const now = Date.parse("2026-12-31T03:00:00Z");
const epoch = (iso: string) => String(Date.parse(iso) / 1000);
const mk = (o: { dir?: string; work?: string; type?: string; open?: boolean; started?: boolean; end?: string; indefinite?: boolean } = {}): RawClosure => ({
  recordTimestamp: { recordEpoch: epoch("2026-12-31T02:48:00Z") },
  location: {
    travelFlowDirection: o.dir ?? "North",
    begin: { beginRoute: "US-101", beginLocationName: "Story Road Oc", beginCounty: "Santa Clara", beginLatitude: "37.335940", beginLongitude: "-121.848273" },
    end: { endLocationName: "Santa Clara/Alum Rock" },
  },
  closure: {
    closureID: "T101IA", logNumber: "8", typeOfClosure: o.type ?? "Full", typeOfWork: o.work ?? "Flooding", lanesClosed: "2, 3", totalExistingLanes: "4",
    closureTimestamp: { closureStartEpoch: epoch("2026-12-30T13:01:00Z"), closureEndEpoch: epoch(o.end ?? "2026-12-31T07:59:00Z"), isClosureEndIndefinite: String(!!o.indefinite) },
    code1097: { isCode1097: String(o.started ?? true) },
    code1098: { isCode1098: String(!!o.open) },
  },
});
const parse = (raw: RawClosure[]) => parseClosures(raw, now, () => "Alum Rock (San Jose)");

test("a flooded highway closed both ways is one entry", () => {
  const out = parse([mk(), mk({ dir: "South" })]);
  assert.equal(out.length, 1);
  assert.equal(out[0].location, "US-101 both directions, Story Road to Santa Clara/Alum Rock");
  assert.equal(out[0].type, "Road closed by flooding");
  assert.match(out[0].latestDetail!, /^All lanes closed due to flooding since Wed/);
  assert.equal(out[0].createdAt, "2026-12-31T02:48:00.000Z");
});

test("reopened, not started, expired and non-flood closures are left out", () => {
  assert.equal(parse([mk({ open: true }), mk({ started: false }), mk({ end: "2026-12-30T20:00:00Z" }), mk({ work: "Bridge Repair" })]).length, 0);
  assert.equal(parse([mk({ end: "2026-12-30T20:00:00Z", indefinite: true })]).length, 1);
});

test("partly closed roads say which lanes", () => {
  const [i] = parse([mk({ type: "Lane" })]);
  assert.equal(i.type, "Lanes closed by flooding");
  assert.match(i.latestDetail!, /^Lanes 2, 3 of 4 closed/);
  assert.match(i.location, /^US-101 northbound,/);
});

test("a broken reply is an error, never an empty list", async () => {
  await assert.rejects(fetchClosures(now, () => null, (async () => Response.json({})) as typeof fetch));
});
