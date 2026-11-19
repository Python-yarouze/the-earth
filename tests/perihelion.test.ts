import { describe, expect, it } from "vitest";
import { makeCatalogBody } from "../src/game/catalog";
import { applySolarHeat, isInSolarHeatShell, SUN_HEAT_FACTOR } from "../src/physics";
import { resetBodyIds } from "../src/physics/body";
import { vec3 } from "../src/physics/vec3";

describe("perihelion skim helpers", () => {
  it("detects bodies inside the solar heat shell", () => {
    resetBodyIds();
    const sun = makeCatalogBody("sun", vec3(0, 0, 0));
    const heatR = sun.radius * SUN_HEAT_FACTOR;
    const inside = makeCatalogBody("mars", vec3(heatR * 0.9, 0, 0));
    const outside = makeCatalogBody("mars", vec3(heatR * 1.2, 0, 0));
    expect(isInSolarHeatShell(inside, sun)).toBe(true);
    expect(isInSolarHeatShell(outside, sun)).toBe(false);
  });

  it("keeps a grazing body alive while ablating mass", () => {
    resetBodyIds();
    const sun = makeCatalogBody("sun", vec3(0, 0, 0));
    const heatR = sun.radius * SUN_HEAT_FACTOR;
    const grazer = makeCatalogBody("mars", vec3(heatR * 0.85, 0, 0));
    const before = grazer.mass;
    const event = applySolarHeat([sun, grazer], 1 / 60);
    expect(event).toBeNull();
    expect(grazer.alive).toBe(true);
    expect(grazer.mass).toBeLessThan(before);
  });
});
