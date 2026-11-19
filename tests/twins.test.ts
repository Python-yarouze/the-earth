import { describe, expect, it } from "vitest";
import { makeCatalogBody } from "../src/game/catalog";
import {
  applyCircularOrbits,
  areBoundTwins,
  findTwinPartner,
  TWIN_ORBIT_R,
} from "../src/physics";
import { resetBodyIds } from "../src/physics/body";
import { dist, length, sub, vec3 } from "../src/physics/vec3";

describe("twins binary", () => {
  it("pairs nearest twins and assigns mutual + solar orbit", () => {
    resetBodyIds();
    const sun = makeCatalogBody("sun", vec3(0, 0, 0));
    const a = makeCatalogBody("twins", vec3(80, 0, TWIN_ORBIT_R * 0.5));
    const b = makeCatalogBody("twins", vec3(80, 0, -TWIN_ORBIT_R * 0.5));
    const earth = makeCatalogBody("earth", vec3(120, 0, 0));
    const bodies = [sun, earth, a, b];
    expect(findTwinPartner(a, bodies)?.id).toBe(b.id);
    expect(areBoundTwins(a, b, bodies)).toBe(true);

    applyCircularOrbits(bodies);
    expect(dist(a.pos, b.pos)).toBeGreaterThan(a.radius + b.radius);
    const com = vec3(
      (a.pos.x * a.mass + b.pos.x * b.mass) / (a.mass + b.mass),
      (a.pos.y * a.mass + b.pos.y * b.mass) / (a.mass + b.mass),
      (a.pos.z * a.mass + b.pos.z * b.mass) / (a.mass + b.mass),
    );
    expect(length(sub(com, sun.pos))).toBeGreaterThan(40);
    // Relative motion around the barycenter should be clearly spinning.
    const rel = length(sub(a.vel, b.vel));
    expect(rel).toBeGreaterThan(12);
    // Surfaces should not overlap at the assigned separation.
    expect(dist(a.pos, b.pos)).toBeGreaterThan(a.radius + b.radius + 2);
  });
});
