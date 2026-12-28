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

function writeRGB(img, i, r, g, b, a = 255) {
  img.data[i] = clamp(r, 0, 255);
  img.data[i + 1] = clamp(g, 0, 255);
  img.data[i + 2] = clamp(b, 0, 255);
  img.data[i + 3] = a;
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
      const warpU = u + (fbm(u * 1.3, v * 1.1, 3) - 0.5) * 0.18;
      const warpV = v + (fbm(u * 1.7 + 4, v * 1.4, 3) - 0.5) * 0.18;
      const n = fbm(warpU * 18, warpV * 18, 6);
      const grit = fbm(warpU * 96, warpV * 96, 3);
      const pebble = smoothstep(0.62, 0.86, fbm(warpU * 64 + 3, warpV * 64, 2));
      const crackA = smoothstep(0.8, 0.95, ridged(warpU * 3.1 + 1.7, warpV * 7.4, 5));
      const crackB = smoothstep(0.82, 0.96, ridged(warpU * 8.4, warpV * 2.6 + 4.0, 4));
      const crackC = smoothstep(0.86, 0.97, ridged(warpU * 5.2 + 9, warpV * 5.8, 3));
      const crack = Math.max(crackA, crackB * 0.8, crackC * 0.7) * smoothstep(0.22, 0.58, fbm(warpU * 1.6, warpV * 1.9, 3));
      const wear = fbm(warpU * 1.15, warpV * 1.45, 4);
      const patch = smoothstep(0.64, 0.82, fbm(warpU * 0.85 + 8, warpV * 1.05, 3));
      const oil = smoothstep(0.72, 0.9, fbm(warpU * 2.6 + 2, warpV * 2.1, 3));
      const puddle = smoothstep(0.58, 0.8, fbm(warpU * 1.55 + 4.5, warpV * 1.25, 5));
      const dryPatch = smoothstep(0.48, 0.72, fbm(warpU * 1.9 + 11, warpV * 1.7, 3));

      let r = 118 + n * 22 + grit * 16 + pebble * 12;
      let g = 116 + n * 20 + grit * 14 + pebble * 10;
      let b = 112 + n * 18 + grit * 12 + pebble * 8;
      r = lerp(r, 118, wear * 0.28);
      g = lerp(g, 116, wear * 0.28);
      b = lerp(b, 110, wear * 0.26);
      r = lerp(r, 108, patch * 0.55);
      g = lerp(g, 104, patch * 0.55);
      b = lerp(b, 98, patch * 0.52);
      r = lerp(r, 78, oil * 0.32);
      g = lerp(g, 76, oil * 0.32);
      b = lerp(b, 70, oil * 0.3);
      r = lerp(r, 52, crack);
      g = lerp(g, 50, crack);
      b = lerp(b, 46, crack);

      const wetness = clamp(puddle * 0.92 + (1 - dryPatch) * 0.38 + oil * 0.1, 0, 1);
      r *= 1 - wetness * 0.18;
      g *= 1 - wetness * 0.16;
      b *= 1 - wetness * 0.12;

      const i = (y * size + x) * 4;
      writeRGB(aimg, i, r, g, b);

      const roughness = clamp(0.9 - wetness * 0.82 + grit * 0.05 - crack * 0.04 - pebble * 0.03, 0.04, 0.97);
      const rv = roughness * 255;
      writeRGB(rimg, i, rv, rv, rv);

      const wv = wetness * 255;
      writeRGB(wimg, i, wv, wv, wv);

      height[y * size + x] = n * 0.4 + grit * 0.28 + pebble * 0.22 - crack * 0.85 + patch * 0.08;
    }
  }

  actx.putImageData(aimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  wctx.putImageData(wimg, 0, 0);

  return {
    map: toTexture(albedo, 1, 1),
    roughnessMap: toTexture(rough, 1, 1, false),
    wetMap: toTexture(wet, 1, 1, false),
    normalMap: toTexture(heightToNormal(height, size, 4.2), 1, 1, false),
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
      const streak = Math.pow(fbm(u * 4.4, v * 0.35, 4), 1.35);
      const rain = streak * smoothstep(0.0, 0.92, 1 - v) * (1.05 + 0.35 * fbm(u * 22, 0.2, 2));
      const dirt = smoothstep(0.55, 1.0, v) * (0.5 + 0.5 * fbm(u * 6, v * 4, 3));
      const crack = smoothstep(0.76, 0.92, ridged(u * 5.5, v * 9.0, 4));
      const moss = smoothstep(0.58, 0.8, fbm(u * 4.5 + 3, v * 3.2, 4)) * dirt;
      const splash = smoothstep(0.78, 1.0, v) * fbm(u * 18, v * 10, 3);

      let r = tint[0] + n * 22 + plaster * 18;
      let g = tint[1] + n * 20 + plaster * 16;
      let b = tint[2] + n * 16 + plaster * 12;
      r = lerp(r, r * 0.28, rain);
      g = lerp(g, g * 0.24, rain);
      b = lerp(b, b * 0.22, rain);
      r = lerp(r, 48, dirt * 0.86);
      g = lerp(g, 42, dirt * 0.86);
      b = lerp(b, 34, dirt * 0.86);
      r = lerp(r, 64, crack);
      g = lerp(g, 60, crack);
      b = lerp(b, 54, crack);
      r = lerp(r, 70, moss * 0.6);
      g = lerp(g, 88, moss * 0.6);
      b = lerp(b, 52, moss * 0.5);
      r = lerp(r, 90, splash * 0.35);
      g = lerp(g, 82, splash * 0.35);
      b = lerp(b, 70, splash * 0.35);

      const i = (y * size + x) * 4;
      writeRGB(aimg, i, r, g, b);
      const rv = clamp(0.86 + plaster * 0.06 - rain * 0.18 - dirt * 0.04, 0.5, 0.96) * 255;
      writeRGB(rimg, i, rv, rv, rv);
      height[y * size + x] = n * 0.35 + plaster * 0.28 - crack * 0.7 - rain * 0.06;
    }
  }

  actx.putImageData(aimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  return {
    map: toTexture(albedo, 1, 1),
    roughnessMap: toTexture(rough, 1, 1, false),
    normalMap: toTexture(heightToNormal(height, size, 2.6), 1, 1, false),
  };
}

export function createWoodMaps(size = 1024, dark = true, horizontal = false) {
  const albedo = makeCanvas(size);
  const rough = makeCanvas(size);
  const actx = albedo.getContext("2d");
  const rctx = rough.getContext("2d");
  const aimg = actx.createImageData(size, size);
  const rimg = rctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const boards = horizontal ? 11 : 9;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const along = horizontal ? v : u;
      const across = horizontal ? u : v;
      const board = Math.floor(along * boards);
      const bu = along * boards - board;
      const seam = smoothstep(0.0, 0.028, bu) * smoothstep(0.0, 0.028, 1 - bu);
      const grain = fbm((horizontal ? across : along) * 3.2 + board * 2.1, (horizontal ? along : across) * 26, 5);
      const fine = fbm(u * 40, v * 8, 3);
      const weather = fbm(u * 2.2, v * 3.4, 4);
      const knot = smoothstep(0.8, 0.93, fbm(u * 9 + board, v * 7, 3));
      const rain = Math.pow(fbm(u * 5.5, v * 0.4, 3), 1.5) * (horizontal ? 0.55 : 0.25);

      let r, g, b;
      if (dark) {
        r = 72 + grain * 28 + weather * 14;
        g = 58 + grain * 20 + weather * 10;
        b = 44 + grain * 14 + weather * 8;
      } else {
        r = 132 + grain * 24 + weather * 12;
        g = 112 + grain * 18 + weather * 9;
        b = 86 + grain * 12 + weather * 7;
      }
      r = lerp(r, r * 0.5, knot);
      g = lerp(g, g * 0.46, knot);
      b = lerp(b, b * 0.42, knot);
      r *= 0.74 + 0.26 * seam;
      g *= 0.74 + 0.26 * seam;
      b *= 0.74 + 0.26 * seam;
      const boardTint = hash2(board, 4.2);
      r *= 0.86 + boardTint * 0.22;
      g *= 0.88 + boardTint * 0.18;
      b *= 0.9 + boardTint * 0.14;
      r = lerp(r, r * 0.62, rain * 0.7);
      g = lerp(g, g * 0.6, rain * 0.7);
      b = lerp(b, b * 0.58, rain * 0.7);
      r += fine * 7;
      g += fine * 5;
      b += fine * 3;

      const i = (y * size + x) * 4;
      writeRGB(aimg, i, r, g, b);
      const rv = clamp(0.68 + weather * 0.16 - grain * 0.08 + rain * 0.04, 0.42, 0.92) * 255;
      writeRGB(rimg, i, rv, rv, rv);
      height[y * size + x] = grain * 0.32 + fine * 0.12 - (1 - seam) * 0.9;
    }
  }

  actx.putImageData(aimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  return {
    map: toTexture(albedo, 1, 1),
    roughnessMap: toTexture(rough, 1, 1, false),
    normalMap: toTexture(heightToNormal(height, size, 3.2), 1, 1, false),
  };
}

export function createKawaraMaps(size = 512) {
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
      const glaze = fbm(u * 14, v * 14, 4);
      const pit = fbm(u * 40, v * 40, 2);
      const moss = smoothstep(0.66, 0.86, fbm(u * 5 + 2, v * 5, 4));
      const wet = 0.4 + 0.3 * fbm(u * 3, v * 3, 3);

      let r = 78 + glaze * 16 + pit * 8;
      let g = 82 + glaze * 16 + pit * 8;
      let b = 90 + glaze * 18 + pit * 8;
      r = lerp(r, 52, moss * 0.45);
      g = lerp(g, 68, moss * 0.5);
      b = lerp(b, 40, moss * 0.35);
      r *= 1 - wet * 0.16;
      g *= 1 - wet * 0.14;
      b *= 1 - wet * 0.1;

      const i = (y * size + x) * 4;
      writeRGB(aimg, i, r, g, b);
      const rv = clamp(0.26 + moss * 0.28 + glaze * 0.08 - wet * 0.08, 0.14, 0.62) * 255;
      writeRGB(rimg, i, rv, rv, rv);
      height[y * size + x] = glaze * 0.2 + pit * 0.15;
    }
  }

  actx.putImageData(aimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  return {
    map: toTexture(albedo, 1, 1),
    roughnessMap: toTexture(rough, 1, 1, false),
    normalMap: toTexture(heightToNormal(height, size, 2.4), 1, 1, false),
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
      const seam = Math.abs(((v * 10) % 1) - 0.5) < 0.025 ? 1 : 0;
      const stain = Math.pow(fbm(u * 2.4, v * 0.55, 4), 1.35);
      const rust = smoothstep(0.7, 0.88, fbm(u * 6 + 4, v * 3, 3)) * stain;
      const moss = smoothstep(0.7, 0.9, fbm(u * 5, v * 4, 3)) * smoothstep(0.55, 1, v);

      let r = 142 + n * 16 + pit * 10;
      let g = 140 + n * 15 + pit * 9;
      let b = 134 + n * 14 + pit * 8;
      r = lerp(r, 104, stain * 0.5);
      g = lerp(g, 102, stain * 0.5);
      b = lerp(b, 96, stain * 0.5);
      r = lerp(r, 118, rust * 0.4);
      g = lerp(g, 74, rust * 0.4);
      b = lerp(b, 48, rust * 0.4);
      r = lerp(r, 78, moss * 0.4);
      g = lerp(g, 92, moss * 0.4);
      b = lerp(b, 58, moss * 0.35);
      r *= 1 - seam * 0.14;
      g *= 1 - seam * 0.14;
      b *= 1 - seam * 0.14;

      const i = (y * size + x) * 4;
      writeRGB(aimg, i, r, g, b);
      const rv = clamp(0.8 + pit * 0.1, 0.6, 0.95) * 255;
      writeRGB(rimg, i, rv, rv, rv);
      height[y * size + x] = n * 0.35 + pit * 0.25 - seam * 0.45;
    }
  }

  actx.putImageData(aimg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  return {
    map: toTexture(albedo, 1, 3),
    roughnessMap: toTexture(rough, 1, 3, false),
    normalMap: toTexture(heightToNormal(height, size, 2.2), 1, 3, false),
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
      const moss = smoothstep(0.48, 0.74, fbm(u * 4, v * 3.5, 4)) * smoothstep(0.22, 0.95, v);
      const dirt = smoothstep(0.58, 1, v);
      const rain = Math.pow(fbm(u * 3.5, v * 0.4, 3), 1.4);
      const stain = smoothstep(0.62, 0.86, fbm(u * 2.4 + 2, v * 1.8, 3));

      let r = 138 + n * 18;
      let g = 132 + n * 16;
      let b = 120 + n * 14;
      if (mortar) {
        r = 112 + n * 10;
        g = 108 + n * 10;
        b = 100 + n * 8;
      }
      r = lerp(r, 82, moss * 0.58);
      g = lerp(g, 100, moss * 0.58);
      b = lerp(b, 58, moss * 0.5);
      r = lerp(r, 92, dirt * 0.38);
      g = lerp(g, 86, dirt * 0.38);
      b = lerp(b, 76, dirt * 0.38);
      r = lerp(r, r * 0.62, rain * 0.55);
      g = lerp(g, g * 0.62, rain * 0.55);
      b = lerp(b, b * 0.6, rain * 0.55);
      r = lerp(r, 70, stain * 0.28);
      g = lerp(g, 64, stain * 0.28);
      b = lerp(b, 54, stain * 0.28);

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
    map: toTexture(albedo, 2, 1),
    roughnessMap: toTexture(rough, 2, 1, false),
    normalMap: toTexture(heightToNormal(height, size, 3.4), 2, 1, false),
  };
}

export function createBarkMaps(size = 512) {
  const albedo = makeCanvas(size);
  const ctx = albedo.getContext("2d");
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const ridge = ridged(u * 8, v * 2.2, 4);
      const n = fbm(u * 14, v * 6, 4);
      let r = 48 + ridge * 28 + n * 12;
      let g = 34 + ridge * 18 + n * 8;
      let b = 22 + ridge * 10 + n * 6;
      const i = (y * size + x) * 4;
      writeRGB(img, i, r, g, b);
      height[y * size + x] = ridge * 0.7 + n * 0.2;
    }
  }
  ctx.putImageData(img, 0, 0);
  return {
    map: toTexture(albedo, 1, 2),
    normalMap: toTexture(heightToNormal(height, size, 3.0), 1, 2, false),
  };
}

function drawLeafCluster(ctx, size, pine) {
  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5;
  const cy = size * 0.52;
  const count = pine ? 280 : 110;
  for (let i = 0; i < count; i++) {
    const ang = hash2(i, 1.7) * Math.PI * 2;
    const rad = Math.pow(hash2(i, 4.2), 0.62) * size * 0.48;
    const x = cx + Math.cos(ang) * rad;
    const y = cy + Math.sin(ang) * rad * 0.9;
    const shade = hash2(i, 8.1);
    if (pine) {
      ctx.strokeStyle = `rgba(${46 + shade * 42}, ${92 + shade * 58}, ${28 + shade * 24}, ${0.78 + shade * 0.18})`;
      ctx.lineWidth = 1.1 + shade * 1.6;
      ctx.beginPath();
      const needleAng = ang + (hash2(i, 2.2) - 0.5) * 1.1;
      const len = 16 + hash2(i, 3.3) * 32;
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(needleAng) * len, y + Math.sin(needleAng) * len);
      ctx.stroke();
    } else {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(hash2(i, 5) * Math.PI);
      ctx.fillStyle = `rgba(${52 + shade * 48}, ${104 + shade * 62}, ${32 + shade * 26}, ${0.84 + shade * 0.12})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 9 + shade * 11, 4.2 + shade * 5.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(${24 + shade * 22}, ${52 + shade * 28}, ${18}, 0.75)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-(9 + shade * 11), 0);
      ctx.lineTo(9 + shade * 11, 0);
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 34; i++) {
    const ang = hash2(i, 11.2) * Math.PI * 2;
    const rad = 0.12 + hash2(i, 13.4) * 0.4;
    ctx.beginPath();
    ctx.ellipse(
      cx + Math.cos(ang) * size * rad,
      cy + Math.sin(ang) * size * rad * 0.86,
      10 + hash2(i, 15) * 20,
      7 + hash2(i, 17) * 14,
      ang,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
}

function drawSingleLeaf(ctx, size) {
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size * 0.5, size * 0.55);
  ctx.fillStyle = "rgba(58, 108, 42, 0.96)";
  ctx.beginPath();
  ctx.moveTo(0, size * 0.38);
  ctx.bezierCurveTo(size * 0.28, size * 0.18, size * 0.26, -size * 0.22, 0, -size * 0.4);
  ctx.bezierCurveTo(-size * 0.26, -size * 0.22, -size * 0.28, size * 0.18, 0, size * 0.38);
  ctx.fill();
  ctx.strokeStyle = "rgba(32, 64, 24, 0.9)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.36);
  ctx.lineTo(0, -size * 0.36);
  ctx.stroke();
  ctx.restore();
}

export function createLeafCard(pine = false) {
  const size = 256;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext("2d");
  drawLeafCluster(ctx, size, pine);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return { map: tex };
}

export function createSingleLeaf() {
  const size = 128;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext("2d");
  drawSingleLeaf(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return { map: tex };
}

export function createRainStainMap(size = 512) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, size, size);
  for (let i = 0; i < 28; i++) {
    const x = hash2(i, 2.1) * size;
    const w = 6 + hash2(i, 3.4) * 18;
    const top = hash2(i, 4.8) * size * 0.25;
    const grad = ctx.createLinearGradient(0, top, 0, size);
    grad.addColorStop(0, "rgba(42, 34, 28, 0)");
    grad.addColorStop(0.18, `rgba(42, 32, 24, ${0.32 + hash2(i, 6) * 0.28})`);
    grad.addColorStop(1, `rgba(28, 22, 16, ${0.46 + hash2(i, 7) * 0.32})`);
    ctx.fillStyle = grad;
    ctx.fillRect(x, top, w, size - top);
  }
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(40, 34, 28, ${0.08 + hash2(i, 9) * 0.12})`;
    ctx.fillRect(hash2(i, 10) * size, size * 0.72 + hash2(i, 11) * size * 0.28, 10 + hash2(i, 12) * 40, 8 + hash2(i, 13) * 18);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return { map: tex };
}

export function createMetalMaps(size = 256) {
  const albedo = makeCanvas(size);
  const ctx = albedo.getContext("2d");
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm((x / size) * 12, (y / size) * 12, 4);
      const rust = smoothstep(0.62, 0.84, fbm((x / size) * 5, (y / size) * 7, 3));
      let r = 88 + n * 28;
      let g = 86 + n * 26;
      let b = 82 + n * 24;
      r = lerp(r, 110, rust * 0.45);
      g = lerp(g, 62, rust * 0.45);
      b = lerp(b, 36, rust * 0.4);
      const i = (y * size + x) * 4;
      writeRGB(img, i, r, g, b);
    }
  }
  ctx.putImageData(img, 0, 0);
  return { map: toTexture(albedo, 1, 1) };
}

export function createAllTextures(fast = false) {
  const big = fast ? 512 : 1024;
  const mid = fast ? 256 : 512;
  return {
    asphalt: createAsphaltMaps(big),
    mortar: createMortarMaps(big, [172, 164, 152]),
    mortarWarm: createMortarMaps(big, [164, 146, 128]),
    mortarCool: createMortarMaps(big, [150, 154, 156]),
    mortarWhite: createMortarMaps(big, [198, 194, 186]),
    wood: createWoodMaps(big, true, false),
    woodSiding: createWoodMaps(big, true, true),
    woodLight: createWoodMaps(big, false, true),
    kawara: createKawaraMaps(mid),
    concrete: createConcreteMaps(mid),
    block: createBlockMaps(mid),
    bark: createBarkMaps(mid),
    leaf: createLeafCard(false),
    needle: createLeafCard(true),
    singleLeaf: createSingleLeaf(),
    rainStain: createRainStainMap(512),
    metal: createMetalMaps(256),
  };
}
