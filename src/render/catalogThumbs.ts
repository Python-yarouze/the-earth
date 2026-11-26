import * as THREE from "three";
import { makeCatalogBody, UNLOCKABLE_IDS } from "../game/catalog";
import type { AppearanceId } from "../physics/body";
import { withFrozenBodyIds } from "../physics/body";
import { vec3 } from "../physics/vec3";
import { BASE_TONE_MAPPING_EXPOSURE } from "./camera";
import { BodyView, type BodyTextures } from "./bodies";

const SIZE = 192;
const cache = new Map<AppearanceId, string>();

let renderer: THREE.WebGLRenderer | null = null;
let warming: Promise<void> | null = null;

export function getCatalogThumb(id: AppearanceId): string | undefined {
  return cache.get(id);
}

export function catalogThumbsReady(): boolean {
  return UNLOCKABLE_IDS.every((id) => cache.has(id));
}

function sharedTextureSet(textures: BodyTextures): Set<THREE.Texture> {
  return new Set(
    Object.values(textures).filter((t): t is THREE.Texture => t instanceof THREE.Texture),
  );
}

function getThumbRenderer(): THREE.WebGLRenderer {
  if (renderer) {
    return renderer;
  }
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = BASE_TONE_MAPPING_EXPOSURE;
  return renderer;
}

function renderOne(id: AppearanceId, textures: BodyTextures, shared: ReadonlySet<THREE.Texture>): string {
  const gl = getThumbRenderer();
  const scene = new THREE.Scene();
  scene.background = null;

  const ambient = new THREE.AmbientLight(0xb8c4d8, 0.55);
  const hemi = new THREE.HemisphereLight(0x3a4860, 0x0c1018, 0.55);
  const key = new THREE.DirectionalLight(0xfff2dd, 1.35);
  key.position.set(48, 62, 40);
  const fill = new THREE.DirectionalLight(0x8aa4c8, 0.35);
  fill.position.set(-40, -10, -30);
  scene.add(ambient, hemi, key, fill);

  // Freeze nextId: never resetBodyIds() here — that reused 1..N and collided with live bodies,
  // so placed planets shared sun/earth ids and could not be moved.
  return withFrozenBodyIds(() => {
    const body = makeCatalogBody(id, vec3(0, 0, 0));
    const view = new BodyView(body, textures);
    view.sync(body, false);
    for (const child of [...view.group.children]) {
      if (child instanceof THREE.Sprite || child instanceof THREE.Line) {
        child.visible = false;
      }
    }
    view.group.rotation.x = 0.28;
    view.group.rotation.y = -0.55;
    scene.add(view.group);

    const box = new THREE.Box3().setFromObject(view.group);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z, 1) * 0.55;
    const camera = new THREE.PerspectiveCamera(35, 1, 0.2, 2000);
    const dist = Math.max(radius * 2.85, 8);
    camera.position.set(center.x + dist * 0.55, center.y + dist * 0.28, center.z + dist);
    camera.lookAt(center);
    camera.updateProjectionMatrix();

    gl.render(scene, camera);
    const url = gl.domElement.toDataURL("image/png");

    scene.remove(view.group);
    view.dispose(shared);
    return url;
  });
}

/** Build (or reuse) PNG data-URLs that match in-world BodyView materials. */
export function ensureCatalogThumbs(textures: BodyTextures): Promise<void> {
  if (catalogThumbsReady()) {
    return Promise.resolve();
  }
  if (warming) {
    return warming;
  }
  warming = new Promise((resolve) => {
    const shared = sharedTextureSet(textures);
    const pending = UNLOCKABLE_IDS.filter((id) => !cache.has(id));
    let i = 0;
    const step = () => {
      const slice = pending.slice(i, i + 3);
      for (const id of slice) {
        try {
          cache.set(id, renderOne(id, textures, shared));
        } catch {
          /* keep CSS swatch fallback for this id */
        }
      }
      i += slice.length;
      if (i >= pending.length) {
        warming = null;
        resolve();
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  return warming;
}
