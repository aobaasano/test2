import * as THREE from "three";
import { fbm, ridged, hash2, clamp, smoothstep, lerp } from "./noise.js";

function makeCanvas(size) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return c;
}

function toTexture(canvas, repeatX = 1, repeatY = 1, srgb = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function heightToNormal(height, size, strength = 2.4) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  const h = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      const i = (y * size + x) * 4;
      img.data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((nz / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function writeRGB(img, i, r, g, b) {
  img.data[i] = clamp(r, 0, 255);
  img.data[i + 1] = clamp(g, 0, 255);
  img.data[i + 2] = clamp(b, 0, 255);
  img.data[i + 3] = 255;
}

export function createAsphaltMaps(size = 1024) {
  const albedo = makeCanvas(size);
  const rough = makeCanvas(size);
  const wet = makeCanvas(size);
  const actx = albedo.getContext("2d");
  const rctx = rough.getContext("2d");
  const wctx = wet.getContext("2d");
  const aimg = actx.createImageData(size, size);
  const rimg = rctx.createImageData(size, size);
  const wimg = wctx.createImageData(size, size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 18, v * 18, 6);
      const grit = fbm(u * 90, v * 90, 3);
      const crackField = ridged(u * 7.5 + 2.2, v * 7.5, 5);
      const crack = smoothstep(0.72, 0.9, crackField) * smoothstep(0.35, 0.7, fbm(u * 3.1, v * 3.1, 3));
      const wear = fbm(u * 2.4, v * 2.4, 4);
      const patch = smoothstep(0.62, 0.78, fbm(u * 1.6 + 8, v * 1.6, 3));
      const puddle = smoothstep(0.58, 0.74, fbm(u * 2.8 + 4.5, v * 2.2, 4));
      const dryPatch = smoothstep(0.55, 0.72, fbm(u * 3.4 + 11, v * 3.1, 3));

      let r = 124 + n * 38 + grit * 28;
      let g = 122 + n * 36 + grit * 26;
      let b = 118 + n * 34 + grit * 24;
      r = lerp(r, 98, wear * 0.4);
      g = lerp(g, 96, wear * 0.4);
      b = lerp(b, 92, wear * 0.38);
      r = lerp(r, 78, patch * 0.5);
      g = lerp(g, 78, patch * 0.5);
      b = lerp(b, 80, patch * 0.5);
      r = lerp(r, 42, crack);
      g = lerp(g, 42, crack);
      b = lerp(b, 44, crack);

      const wetness = clamp(puddle * 0.95 + (1 - dryPatch) * 0.42, 0, 1);
      r *= 1 - wetness * 0.22;
      g *= 1 - wetness * 0.2;
      b *= 1 - wetness * 0.16;

      const i = (y * size + x) * 4;
      writeRGB(aimg, i, r, g, b);

      const roughness = clamp(0.82 - wetness * 0.74 + grit * 0.07 - crack * 0.04, 0.04, 0.94);
      const rv = roughness * 255;
      writeRGB(rimg, i, rv, rv, rv);

      const wv = wetness * 255;
      writeRGB(wimg, i, wv, wv, wv);

      height[y * size + x] = n * 0.55 + grit * 0.35 - crack * 0.7 + puddle * 0.04;
    }
  }

  actx.putImageData(aimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  wctx.putImageData(wimg, 0, 0);

  return {
    map: toTexture(albedo, 4, 22),
    roughnessMap: toTexture(rough, 4, 22, false),
    wetMap: toTexture(wet, 4, 22, false),
    normalMap: toTexture(heightToNormal(height, size, 3.4), 4, 22, false),
  };
}

export function createMortarMaps(size = 1024, tint = [186, 176, 162]) {
  const albedo = makeCanvas(size);
  const rough = makeCanvas(size);
  const actx = albedo.getContext("2d");
  const rctx = rough.getContext("2d");
  const aimg = actx.createImageData(size, size);
  const rimg = rctx.createImageData(size, size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 8, v * 8, 5);
      const plaster = fbm(u * 28, v * 28, 3);
      const streak = Math.pow(fbm(u * 3.2, v * 0.55, 4), 1.6);
      const rain = streak * smoothstep(0.05, 0.55, v) * (0.35 + 0.65 * fbm(u * 14, 0.2, 2));
      const dirt = smoothstep(0.72, 1.0, v) * (0.4 + 0.6 * fbm(u * 6, v * 4, 3));
      const crack = smoothstep(0.78, 0.93, ridged(u * 5.5, v * 9.0, 4));
      const moss = smoothstep(0.62, 0.82, fbm(u * 4.5 + 3, v * 3.2, 4)) * dirt;

      let r = tint[0] + n * 18 + plaster * 10;
      let g = tint[1] + n * 16 + plaster * 9;
      let b = tint[2] + n * 14 + plaster * 8;
      r = lerp(r, r * 0.62, rain * 0.7);
      g = lerp(g, g * 0.6, rain * 0.7);
      b = lerp(b, b * 0.58, rain * 0.7);
      r = lerp(r, 92, dirt * 0.55);
      g = lerp(g, 84, dirt * 0.55);
      b = lerp(b, 72, dirt * 0.55);
      r = lerp(r, 70, crack);
      g = lerp(g, 66, crack);
      b = lerp(b, 60, crack);
      r = lerp(r, 78, moss * 0.55);
      g = lerp(g, 92, moss * 0.55);
      b = lerp(b, 58, moss * 0.55);

      const i = (y * size + x) * 4;
      writeRGB(aimg, i, r, g, b);
      const rv = clamp(0.82 + plaster * 0.08 - rain * 0.12, 0.55, 0.95) * 255;
      writeRGB(rimg, i, rv, rv, rv);
      height[y * size + x] = n * 0.4 + plaster * 0.25 - crack * 0.6 - rain * 0.08;
    }
  }

  actx.putImageData(aimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  return {
    map: toTexture(albedo, 2, 2),
    roughnessMap: toTexture(rough, 2, 2, false),
    normalMap: toTexture(heightToNormal(height, size, 2.2), 2, 2, false),
  };
}

export function createWoodMaps(size = 1024, dark = true) {
  const albedo = makeCanvas(size);
  const rough = makeCanvas(size);
  const actx = albedo.getContext("2d");
  const rctx = rough.getContext("2d");
  const aimg = actx.createImageData(size, size);
  const rimg = rctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const boards = 9;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const board = Math.floor(u * boards);
      const bu = u * boards - board;
      const seam = smoothstep(0.0, 0.04, bu) * smoothstep(0.0, 0.04, 1 - bu);
      const grain = fbm(u * 3.5 + board * 2.1, v * 28, 5);
      const fine = fbm(u * 40, v * 8, 3);
      const weather = fbm(u * 2.2, v * 3.4, 4);
      const knot = smoothstep(0.78, 0.92, fbm(u * 9 + board, v * 7, 3));

      let r, g, b;
      if (dark) {
        r = 62 + grain * 28 + weather * 16;
        g = 42 + grain * 18 + weather * 10;
        b = 28 + grain * 12 + weather * 8;
      } else {
        r = 118 + grain * 30 + weather * 14;
        g = 86 + grain * 22 + weather * 10;
        b = 54 + grain * 14 + weather * 8;
      }
      r = lerp(r, r * 0.55, knot);
      g = lerp(g, g * 0.5, knot);
      b = lerp(b, b * 0.45, knot);
      r *= 0.55 + 0.45 * seam;
      g *= 0.55 + 0.45 * seam;
      b *= 0.55 + 0.45 * seam;
      r += fine * 8;
      g += fine * 6;
      b += fine * 4;

      const i = (y * size + x) * 4;
      writeRGB(aimg, i, r, g, b);
      const rv = clamp(0.7 + weather * 0.15 - grain * 0.08, 0.48, 0.92) * 255;
      writeRGB(rimg, i, rv, rv, rv);
      height[y * size + x] = grain * 0.35 + fine * 0.15 - (1 - seam) * 0.8;
    }
  }

  actx.putImageData(aimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  return {
    map: toTexture(albedo, 2, 2),
    roughnessMap: toTexture(rough, 2, 2, false),
    normalMap: toTexture(heightToNormal(height, size, 2.8), 2, 2, false),
  };
}

export function createKawaraMaps(size = 1024) {
  const albedo = makeCanvas(size);
  const rough = makeCanvas(size);
  const actx = albedo.getContext("2d");
  const rctx = rough.getContext("2d");
  const aimg = actx.createImageData(size, size);
  const rimg = rctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const cols = 10;
  const rows = 14;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const cx = u * cols;
      const cy = v * rows;
      const col = Math.floor(cx);
      const row = Math.floor(cy);
      const fx = cx - col;
      const fy = cy - row;
      const barrel = Math.sin(fx * Math.PI);
      const overlap = smoothstep(0.0, 0.18, fy);
      const lip = smoothstep(0.82, 1.0, fy);
      const tileVar = hash2(col, row);
      const glaze = fbm(u * 16, v * 16, 3);
      const moss = smoothstep(0.64, 0.84, fbm(u * 5 + 2, v * 5, 4)) * (1 - barrel * 0.4);
      const wet = 0.35 + 0.25 * fbm(u * 3, v * 3, 3);

      let r = 34 + tileVar * 14 + glaze * 8;
      let g = 38 + tileVar * 12 + glaze * 8;
      let b = 46 + tileVar * 14 + glaze * 10;
      r *= 0.72 + barrel * 0.38;
      g *= 0.72 + barrel * 0.38;
      b *= 0.74 + barrel * 0.4;
      r = lerp(r, 28, lip * 0.45);
      g = lerp(g, 29, lip * 0.45);
      b = lerp(b, 32, lip * 0.45);
      r = lerp(r, 58, moss * 0.5);
      g = lerp(g, 72, moss * 0.55);
      b = lerp(b, 42, moss * 0.4);
      r *= 1 - wet * 0.12;
      g *= 1 - wet * 0.1;
      b *= 1 - wet * 0.08;

      const i = (y * size + x) * 4;
      writeRGB(aimg, i, r, g, b);
      const rv = clamp(0.28 + (1 - barrel) * 0.22 + moss * 0.25 + glaze * 0.08, 0.18, 0.7) * 255;
      writeRGB(rimg, i, rv, rv, rv);
      height[y * size + x] = barrel * 0.85 * overlap + lip * 0.2 + glaze * 0.05;
    }
  }

  actx.putImageData(aimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  return {
    map: toTexture(albedo, 6, 8),
    roughnessMap: toTexture(rough, 6, 8, false),
    normalMap: toTexture(heightToNormal(height, size, 4.2), 6, 8, false),
  };
}

export function createConcreteMaps(size = 512) {
  const albedo = makeCanvas(size);
  const rough = makeCanvas(size);
  const actx = albedo.getContext("2d");
  const rctx = rough.getContext("2d");
  const aimg = actx.createImageData(size, size);
  const rimg = rctx.createImageData(size, size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 10, v * 10, 5);
      const pit = fbm(u * 40, v * 40, 3);
      const seam = Math.abs(((v * 8) % 1) - 0.5) < 0.03 ? 1 : 0;
      const stain = Math.pow(fbm(u * 2.4, v * 0.7, 4), 1.4);
      const rust = smoothstep(0.7, 0.88, fbm(u * 6 + 4, v * 3, 3)) * stain;

      let r = 148 + n * 18 + pit * 10;
      let g = 146 + n * 17 + pit * 9;
      let b = 140 + n * 16 + pit * 8;
      r = lerp(r, 110, stain * 0.45);
      g = lerp(g, 108, stain * 0.45);
      b = lerp(b, 102, stain * 0.45);
      r = lerp(r, 120, rust * 0.4);
      g = lerp(g, 78, rust * 0.4);
      b = lerp(b, 52, rust * 0.4);
      r *= 1 - seam * 0.12;
      g *= 1 - seam * 0.12;
      b *= 1 - seam * 0.12;

      const i = (y * size + x) * 4;
      writeRGB(aimg, i, r, g, b);
      const rv = clamp(0.78 + pit * 0.1, 0.6, 0.95) * 255;
      writeRGB(rimg, i, rv, rv, rv);
      height[y * size + x] = n * 0.35 + pit * 0.25 - seam * 0.4;
    }
  }

  actx.putImageData(aimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  return {
    map: toTexture(albedo, 1, 4),
    roughnessMap: toTexture(rough, 1, 4, false),
    normalMap: toTexture(heightToNormal(height, size, 2.0), 1, 4, false),
  };
}

export function createBlockMaps(size = 512) {
  const albedo = makeCanvas(size);
  const rough = makeCanvas(size);
  const actx = albedo.getContext("2d");
  const rctx = rough.getContext("2d");
  const aimg = actx.createImageData(size, size);
  const rimg = rctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const cols = 4;
  const rows = 8;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const cx = u * cols;
      const cy = v * rows + (Math.floor(u * cols) % 2) * 0.5;
      const fx = cx - Math.floor(cx);
      const fy = cy - Math.floor(cy);
      const mortar = fx < 0.06 || fx > 0.94 || fy < 0.08 || fy > 0.92 ? 1 : 0;
      const n = fbm(u * 12, v * 12, 4);
      const moss = smoothstep(0.58, 0.8, fbm(u * 4, v * 3.5, 4)) * smoothstep(0.35, 0.95, v);
      const dirt = smoothstep(0.7, 1, v);

      let r = 156 + n * 16;
      let g = 150 + n * 14;
      let b = 138 + n * 12;
      if (mortar) {
        r = 118 + n * 10;
        g = 114 + n * 10;
        b = 106 + n * 8;
      }
      r = lerp(r, 86, moss * 0.55);
      g = lerp(g, 102, moss * 0.55);
      b = lerp(b, 62, moss * 0.5);
      r = lerp(r, 96, dirt * 0.35);
      g = lerp(g, 90, dirt * 0.35);
      b = lerp(b, 80, dirt * 0.35);

      const i = (y * size + x) * 4;
      writeRGB(aimg, i, r, g, b);
      const rv = clamp(0.8 + mortar * 0.08, 0.62, 0.95) * 255;
      writeRGB(rimg, i, rv, rv, rv);
      height[y * size + x] = mortar ? 0.15 : 0.55 + n * 0.1;
    }
  }

  actx.putImageData(aimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  return {
    map: toTexture(albedo, 2, 2),
    roughnessMap: toTexture(rough, 2, 2, false),
    normalMap: toTexture(heightToNormal(height, size, 3.4), 2, 2, false),
  };
}

export function createFoliageMaps(size = 512, pine = false) {
  const albedo = makeCanvas(size);
  const ctx = albedo.getContext("2d");
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm(u * 10, v * 10, 5);
      const leaf = fbm(u * 28, v * 22, 3);
      let r, g, b;
      if (pine) {
        r = 22 + n * 14;
        g = 42 + n * 24 + leaf * 8;
        b = 20 + n * 10;
      } else {
        r = 38 + n * 24 + leaf * 10;
        g = 64 + n * 30 + leaf * 12;
        b = 24 + n * 12;
      }
      const i = (y * size + x) * 4;
      writeRGB(img, i, r, g, b);
    }
  }
  ctx.putImageData(img, 0, 0);
  return { map: toTexture(albedo, 2, 2) };
}

export function createMetalMaps(size = 256) {
  const albedo = makeCanvas(size);
  const ctx = albedo.getContext("2d");
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(x / size * 12, y / size * 12, 4);
      const v = 92 + n * 30;
      const i = (y * size + x) * 4;
      writeRGB(img, i, v, v + 2, v + 4);
    }
  }
  ctx.putImageData(img, 0, 0);
  return { map: toTexture(albedo, 1, 1) };
}

export function createAllTextures() {
  return {
    asphalt: createAsphaltMaps(1024),
    mortar: createMortarMaps(1024, [168, 158, 146]),
    mortarWarm: createMortarMaps(1024, [158, 140, 122]),
    wood: createWoodMaps(1024, true),
    woodLight: createWoodMaps(1024, false),
    kawara: createKawaraMaps(1024),
    concrete: createConcreteMaps(512),
    block: createBlockMaps(512),
    foliage: createFoliageMaps(512, false),
    pine: createFoliageMaps(512, true),
    metal: createMetalMaps(256),
  };
}
