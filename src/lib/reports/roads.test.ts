import test from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error TS5097: extension import is required at runtime by node --test
import { findCrossing, highwayFits, isHighwayOnly, km, routeNumber, streetKey } from "./roads.ts";

test("highway numbers and street names are read however they are written", () => {
  for (const s of ["US-101", "Hwy 101", "Highway 101 northbound"]) assert.equal(routeNumber(s), "101", s);
  assert.equal(routeNumber("2100 Almaden Rd"), null);
  assert.equal(streetKey("W. Trimble Rd."), streetKey("West Trimble Road"));
  assert.equal(streetKey("Broadway"), "broadway");
});

test("a closure lands on the crossing itself", () => {
  const at = findCrossing("SR-87 & US-101")!;
  assert.ok(km(at, [-121.927, 37.372]) < 1);
  assert.deepEqual(findCrossing("US-101 & CA-87"), at);
  assert.ok(km(findCrossing("US-101 & Alum Rock Ave")!, [-121.8615, 37.35]) < 1);
  assert.equal(findCrossing("Folsom St & 17th St"), null);
});

test("a place the highway never reaches is rejected", () => {
  assert.equal(highwayFits("CA-152 & Carlton Rd", [-122.71, 38.44]), false); // Santa Rosa
  assert.equal(highwayFits("CA-152 & Ferguson Rd", [-121.57, 37.0]), true); // Gilroy
  assert.equal(highwayFits("Folsom St & 17th St", [-122.41, 37.76]), true);
});

test("a highway with no crossing is not a spot", () => {
  for (const s of ["US-101", "I-280 NB", "Highway 101 northbound"]) assert.ok(isHighwayOnly(s), s);
  for (const s of ["US-101 & Trimble Rd", "SR-87 & US-101", "2100 Almaden Rd", "Highway 1 at Main St", "Folsom St"]) assert.ok(!isHighwayOnly(s), s);
});
