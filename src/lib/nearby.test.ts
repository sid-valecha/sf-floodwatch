import assert from "node:assert/strict";
import test from "node:test";
import { closestPlace, milesBetween, nearby, type LngLat } from "./nearby.ts";

const SF: LngLat = [-122.4194, 37.7749];
const OAKLAND: LngLat = [-122.2712, 37.8044];

test("distance between SF and Oakland is about 8 miles", () => {
  const d = milesBetween(SF, OAKLAND);
  assert.ok(d > 8 && d < 8.7, String(d));
});

test("nearby keeps items in the place or within the radius, in order", () => {
  const items = [
    { id: "far", lng: -121.9, lat: 37.3, neighborhood: "San Jose" },
    { id: "same place, far side", lng: -122.3, lat: 37.7, neighborhood: "Mission" },
    { id: "close, other place", lng: -122.42, lat: 37.78, neighborhood: null },
  ];
  assert.deepEqual(nearby(items, (x) => x, SF, "Mission", 3).map((x) => x.id), ["same place, far side", "close, other place"]);
});

test("closest place respects the limit", () => {
  const centers = { SF: { centroid: SF }, Oakland: { centroid: OAKLAND } };
  assert.equal(closestPlace([-122.28, 37.8], centers, 3), "Oakland");
  assert.equal(closestPlace([-119.8, 36.7], centers, 3), null); // Fresno
});
