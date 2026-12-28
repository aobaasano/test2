import * as THREE from "three";
import { Reflector } from "../vendor/addons/objects/Reflector.js";
import { hash2 } from "./noise.js";

export const ALLEY_LENGTH = 54;
export const EYE_HEIGHT = 1.62;

export function alleyX(z) {
  return Math.sin(z * 0.062) * 3.15 + Math.sin(z * 0.019 + 0.4) * 1.05;
}

export function alleyFrame(z) {
  const x = alleyX(z);
  const dz = 0.2;
  const x2 = alleyX(z + dz);
  const tx = x2 - x;
  const tz = dz;
  const len = Math.hypot(tx, tz) || 1;
  return { x, z, tx: tx / len, tz: tz / len, nx: tz / len, nz: -tx / len };
}

function cloneMaps(maps, repeatX = 1, repeatY = 1) {
  const out = {};
  for (const key of ["map", "roughnessMap", "normalMap"]) {
    if (!maps[key]) continue;
    const tex = maps[key].clone();
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.needsUpdate = true;
    out[key] = tex;
  }
  return out;
}

function matStd(maps, extras = {}) {
  const used = extras.repeat ? cloneMaps(maps, extras.repeat[0], extras.repeat[1]) : maps;
  const mat = new THREE.MeshStandardMaterial({
    map: used.map,
    roughnessMap: used.roughnessMap,
    normalMap: used.normalMap,
    roughness: extras.roughness ?? 1,
    metalness: extras.metalness ?? 0.02,
    envMapIntensity: extras.envMapIntensity ?? 0.85,
    color: extras.color ?? 0xffffff,
  });
  if (used.normalMap) mat.normalScale = new THREE.Vector2(extras.normalScale ?? 1.15, extras.normalScale ?? 1.15);
  return mat;
}

function addMesh(parent, geo, mat, pos, rot, cast = true, receive = true) {
  const m = new THREE.Mesh(geo, mat);
  if (pos) m.position.set(pos[0], pos[1], pos[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

function yawFromTangent(frame) {
  return Math.atan2(frame.tx, frame.tz);
}

function cylinderBetween(a, b, r0, r1, mat, segs = 6) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length() || 0.001;
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, segs), mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeWindow(w, h, lit, warm, frameMat, aluminum = false) {
  const g = new THREE.Group();
  const alum = new THREE.MeshStandardMaterial({ color: 0xd4d0c6, roughness: 0.32, metalness: 0.58 });
  const trim = aluminum ? alum : frameMat;
  const reveal = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.28, h + 0.28, 0.34),
    new THREE.MeshStandardMaterial({ color: 0x1c1814, roughness: 0.9 })
  );
  reveal.position.z = -0.16;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, h + 0.18, 0.08), trim);
  frame.position.z = 0.02;
  const interior = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 0.96, h * 0.96),
    new THREE.MeshStandardMaterial({
      color: lit ? 0xc4a070 : 0x1a2228,
      emissive: lit ? warm : 0x05070a,
      emissiveIntensity: lit ? 0.28 : 0.02,
      roughness: 0.7,
    })
  );
  interior.position.z = -0.04;
  const curtain = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 0.42, h * 0.9),
    new THREE.MeshStandardMaterial({
      color: lit ? 0xe8d2b0 : 0x8a8478,
      roughness: 0.86,
      transparent: true,
      opacity: 0.72,
    })
  );
  curtain.position.set(-w * 0.22, 0, -0.02);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: lit ? 0xffe2b8 : 0x243240,
    emissive: lit ? warm : 0x07090c,
    emissiveIntensity: lit ? 0.22 : 0.02,
    roughness: 0.06,
    metalness: 0.08,
    transmission: 0.18,
    transparent: true,
    opacity: lit ? 0.55 : 0.42,
    envMapIntensity: 1.7,
  });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassMat);
  glass.position.z = 0.04;
  g.add(reveal, frame, interior, curtain, glass);

  const cols = aluminum ? 2 : Math.max(2, Math.round(w / 0.28));
  const rows = aluminum ? 2 : Math.max(2, Math.round(h / 0.32));
  for (let i = 1; i < cols; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.018, h - 0.02, 0.02), trim);
    bar.position.set(-w / 2 + (i / cols) * w, 0, 0.055);
    g.add(bar);
  }
  for (let i = 1; i < rows; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w - 0.02, 0.016, 0.02), trim);
    bar.position.set(0, -h / 2 + (i / rows) * h, 0.055);
    g.add(bar);
  }
  const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.22, 0.045, 0.14), trim);
  sill.position.set(0, -h / 2 - 0.07, 0.05);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.04, 0.16), trim);
  hood.position.set(0, h / 2 + 0.08, 0.06);
  g.add(sill, hood);
  if (lit) {
    const light = new THREE.PointLight(warm, 0.42, 4.6, 2);
    light.position.set(0, 0, 0.28);
    g.add(light);
  }
  return g;
}

function makeDoor(woodMat, frameMat) {
  const g = new THREE.Group();
  const jamb = new THREE.Mesh(new THREE.BoxGeometry(1.08, 2.12, 0.1), frameMat);
  jamb.position.set(0, 1.06, 0.01);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.96, 0.05), woodMat);
  door.position.set(0, 1.0, 0.06);
  door.castShadow = true;
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.7, 0.02), woodMat);
  panel.position.set(0, 1.18, 0.09);
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.28, 0.42),
    new THREE.MeshStandardMaterial({
      color: 0xffd2a0,
      emissive: 0xffc080,
      emissiveIntensity: 0.08,
      roughness: 0.22,
    })
  );
  glass.position.set(0, 1.55, 0.1);
  const handle = new THREE.Mesh(
    new THREE.SphereGeometry(0.025, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xc9b48a, roughness: 0.35, metalness: 0.55 })
  );
  handle.position.set(0.32, 1.02, 0.1);
  const porch = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.1, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.5, metalness: 0.3 })
  );
  porch.position.set(0.42, 1.92, 0.12);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.035, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xffe0b0, emissive: 0xffc080, emissiveIntensity: 0.35, roughness: 0.3 })
  );
  bulb.position.set(0.42, 1.84, 0.16);
  const light = new THREE.PointLight(0xffc48a, 0.38, 3.8, 2);
  light.position.set(0.2, 1.7, 0.35);
  g.add(jamb, door, panel, glass, handle, porch, bulb, light);
  return g;
}

function makeAC() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.78, 0.54, 0.28),
    new THREE.MeshStandardMaterial({ color: 0xcfc8bb, roughness: 0.55, metalness: 0.18 })
  );
  body.position.y = 0.34;
  body.castShadow = true;
  const grill = new THREE.Mesh(
    new THREE.CircleGeometry(0.17, 18),
    new THREE.MeshStandardMaterial({ color: 0x5e5952, roughness: 0.4, metalness: 0.35 })
  );
  grill.position.set(0.12, 0.34, 0.145);
  const fan = new THREE.Mesh(
    new THREE.CircleGeometry(0.07, 10),
    new THREE.MeshStandardMaterial({ color: 0x2c2a28, roughness: 0.5 })
  );
  fan.position.set(0.12, 0.34, 0.148);
  const slats = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.32, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x8a847a, roughness: 0.5, metalness: 0.25 })
  );
  slats.position.set(-0.2, 0.34, 0.15);
  const feet = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.06, 0.26),
    new THREE.MeshStandardMaterial({ color: 0x4a453e, roughness: 0.8 })
  );
  feet.position.y = 0.03;
  const bracket = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.04, 0.34),
    new THREE.MeshStandardMaterial({ color: 0x6a6560, roughness: 0.45, metalness: 0.5 })
  );
  bracket.position.set(0, 0.08, -0.02);
  g.add(body, grill, fan, slats, feet, bracket);
  return g;
}

function makeMeter() {
  const g = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.34, 0.12),
    new THREE.MeshStandardMaterial({ color: 0xd5cfc3, roughness: 0.52, metalness: 0.14 })
  );
  box.position.y = 1.48;
  const glass = new THREE.Mesh(
    new THREE.CircleGeometry(0.055, 12),
    new THREE.MeshStandardMaterial({ color: 0x1c2420, roughness: 0.18, metalness: 0.25 })
  );
  glass.position.set(0, 1.54, 0.062);
  const pipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.7, 6),
    new THREE.MeshStandardMaterial({ color: 0x8a8478, roughness: 0.4, metalness: 0.4 })
  );
  pipe.position.set(0.08, 1.15, 0.02);
  g.add(box, glass, pipe);
  return g;
}

function makePot(tex, seed) {
  const g = new THREE.Group();
  const clay = new THREE.MeshStandardMaterial({
    color: hash2(seed, 1) > 0.5 ? 0x8a4a32 : hash2(seed, 2) > 0.5 ? 0x6e5340 : 0x4e5a48,
    roughness: 0.78,
  });
  const potH = 0.24 + hash2(seed, 3) * 0.12;
  const potR = 0.12 + hash2(seed, 4) * 0.05;
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(potR * 0.62, 0.0),
    new THREE.Vector2(potR * 0.7, potH * 0.12),
    new THREE.Vector2(potR * 0.92, potH * 0.55),
    new THREE.Vector2(potR, potH * 0.92),
    new THREE.Vector2(potR * 1.08, potH),
    new THREE.Vector2(potR * 0.98, potH),
    new THREE.Vector2(potR * 0.9, potH * 0.9),
  ];
  const pot = new THREE.Mesh(new THREE.LatheGeometry(profile, 18), clay);
  pot.castShadow = true;
  pot.receiveShadow = true;
  const soil = new THREE.Mesh(
    new THREE.CircleGeometry(potR * 0.86, 14),
    new THREE.MeshStandardMaterial({ color: 0x2a2218, roughness: 0.95 })
  );
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = potH * 0.9;
  g.add(pot, soil);

  const leafMat = new THREE.MeshStandardMaterial({
    map: tex.singleLeaf.map,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.82,
    color: hash2(seed, 8) > 0.5 ? 0x6f9a4c : 0x4f7a3a,
  });
  const stems = 7 + Math.floor(hash2(seed, 2) * 4);
  for (let i = 0; i < stems; i++) {
    const ang = (i / stems) * Math.PI * 2 + hash2(seed, i) * 0.4;
    const h = 0.18 + hash2(seed, i + 3) * 0.2;
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.008, h, 5),
      new THREE.MeshStandardMaterial({ color: 0x3d4a28, roughness: 0.9 })
    );
    stem.position.set(Math.cos(ang) * 0.03, potH * 0.9 + h / 2, Math.sin(ang) * 0.03);
    stem.rotation.z = Math.cos(ang) * 0.28;
    stem.rotation.x = Math.sin(ang) * 0.28;
    g.add(stem);
    for (let k = 0; k < 3; k++) {
      const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.13), leafMat);
      const t = 0.45 + k * 0.22;
      leaf.position.set(Math.cos(ang) * (0.04 + t * 0.08), potH * 0.9 + h * t, Math.sin(ang) * (0.04 + t * 0.08));
      leaf.rotation.set(0.55 + k * 0.15, ang + k * 0.7, 0.2);
      leaf.castShadow = true;
      g.add(leaf);
    }
  }
  return g;
}

function makeShrub(tex, seed) {
  const g = new THREE.Group();
  const leafMat = new THREE.MeshStandardMaterial({
    map: tex.singleLeaf.map,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.86,
    color: 0x4e7438,
  });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x3a3224, roughness: 0.9 });
  for (let i = 0; i < 9; i++) {
    const a = hash2(seed, i) * Math.PI * 2;
    const h = 0.28 + hash2(seed, i + 2) * 0.34;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, h, 5), stemMat);
    stem.position.set(Math.cos(a) * 0.08, h / 2, Math.sin(a) * 0.08);
    stem.rotation.z = Math.cos(a) * 0.35;
    stem.rotation.x = Math.sin(a) * 0.35;
    g.add(stem);
    for (let k = 0; k < 4; k++) {
      const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.15), leafMat);
      leaf.position.set(Math.cos(a) * 0.14, 0.12 + h * (0.4 + k * 0.15), Math.sin(a) * 0.14);
      leaf.rotation.set(0.4, a + k, 0.3);
      g.add(leaf);
    }
  }
  return g;
}

function makeTileGeometry() {
  const geo = new THREE.CylinderGeometry(0.092, 0.1, 0.38, 8, 1, false, Math.PI * 0.04, Math.PI * 0.92);
  geo.rotateZ(Math.PI / 2);
  geo.rotateY(Math.PI / 2);
  return geo;
}

function addKawaraRoof(group, width, depth, wallTop, rise, eave, tileMat, deckMat, woodMat) {
  const halfD = depth / 2 + eave;
  const halfW = width / 2 + eave * 0.55;
  const slopeLen = Math.hypot(halfD, rise);
  const pitch = Math.atan2(rise, halfD);

  for (const side of [-1, 1]) {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2, 0.05, slopeLen), deckMat);
    deck.position.set(0, wallTop + rise / 2 - 0.02, side * halfD * 0.5);
    deck.rotation.x = side * pitch;
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);
  }

  const tileGeo = makeTileGeometry();
  const tileW = 0.38;
  const step = 0.3;
  const rows = Math.max(8, Math.round(slopeLen / step));
  const cols = Math.max(8, Math.round((halfW * 2) / tileW));
  const mesh = new THREE.InstancedMesh(tileGeo, tileMat, rows * cols * 2);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let idx = 0;
  for (const side of [-1, 1]) {
    for (let r = 0; r < rows; r++) {
      const along = ((r + 0.45) / rows) * slopeLen;
      const y = wallTop + rise - Math.sin(pitch) * along + 0.045;
      const z = side * Math.cos(pitch) * along;
      for (let c = 0; c < cols; c++) {
        const x = -halfW + (c + 0.5) * tileW + (r % 2) * tileW * 0.5;
        if (Math.abs(x) > halfW + 0.02) continue;
        dummy.position.set(x, y, z);
        dummy.rotation.set(side > 0 ? pitch : Math.PI - pitch, 0, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        const shade = 0.78 + hash2(c + r * 3, side + 2) * 0.28;
        color.setRGB(shade, shade * 0.98, shade * 1.02);
        mesh.setColorAt(idx, color);
        idx++;
      }
    }
  }
  mesh.count = idx;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  group.add(mesh);

  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, halfW * 2 + 0.08, 12), tileMat);
  ridge.rotation.z = Math.PI / 2;
  ridge.position.set(0, wallTop + rise + 0.08, 0);
  ridge.castShadow = true;
  group.add(ridge);

  const capCount = Math.round((halfW * 2) / 0.22);
  for (let i = 0; i < capCount; i++) {
    const x = -halfW + 0.12 + i * ((halfW * 2 - 0.2) / Math.max(1, capCount - 1));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.04, 10), tileMat);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(x, wallTop + 0.02, halfD - 0.02);
    cap.castShadow = true;
    group.add(cap);
  }

  for (const sx of [-1, 1]) {
    const barge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, slopeLen + 0.08), woodMat);
    barge.position.set(sx * (halfW + 0.02), wallTop + rise / 2, 0);
    barge.rotation.x = 0;
    group.add(barge);
    const gable = new THREE.Mesh(new THREE.BoxGeometry(0.04, rise, depth + 0.04), woodMat);
    gable.position.set(sx * (width / 2 + 0.01), wallTop + rise / 2, 0);
    group.add(gable);
  }

  const soffit = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2, 0.03, eave + 0.08), woodMat);
  soffit.position.set(0, wallTop - 0.02, depth / 2 + eave * 0.5);
  group.add(soffit);
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 0.04, 0.12, 0.04), woodMat);
  fascia.position.set(0, wallTop - 0.02, halfD + 0.01);
  group.add(fascia);

  const eaveCaps = Math.max(8, Math.round((halfW * 2) / 0.22));
  for (let i = 0; i < eaveCaps; i++) {
    const x = -halfW + 0.12 + i * ((halfW * 2 - 0.2) / Math.max(1, eaveCaps - 1));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.074, 0.05, 12), tileMat);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(x, wallTop + 0.02, halfD + 0.02);
    cap.castShadow = true;
    group.add(cap);
  }
}

function makeGutter(len, metalMat) {
  const g = new THREE.Group();
  const tube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.048, len, 10, 1, true, 0, Math.PI),
    metalMat
  );
  tube.rotation.z = Math.PI / 2;
  tube.rotation.y = Math.PI / 2;
  g.add(tube);
  const brackets = Math.max(2, Math.round(len / 0.9));
  for (let i = 0; i < brackets; i++) {
    const x = -len / 2 + (i / (brackets - 1)) * len;
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.08, 0.06), metalMat);
    br.position.set(x, 0.02, -0.02);
    g.add(br);
  }
  return g;
}

function makeDownspout(h, metalMat) {
  const g = new THREE.Group();
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, h, 8), metalMat);
  pipe.position.y = h / 2;
  pipe.castShadow = true;
  const elbow = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.03, 6, 8, Math.PI / 2), metalMat);
  elbow.position.set(0, h - 0.02, 0.05);
  elbow.rotation.y = Math.PI / 2;
  const shoe = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.04, 0.12, 8), metalMat);
  shoe.position.set(0, 0.08, 0.06);
  shoe.rotation.x = 0.5;
  g.add(pipe, elbow, shoe);
  return g;
}

const HOUSE_STYLES = [
  { wall: "woodSiding", skirt: null, trim: 0x2a2118, name: "wood" },
  { wall: "mortar", skirt: "woodSiding", trim: 0x3a2a1c, name: "mortar" },
  { wall: "mortarWarm", skirt: "woodLight", trim: 0x4a3424, name: "warm" },
  { wall: "mortarCool", skirt: "woodSiding", trim: 0x243038, name: "cool" },
  { wall: "woodLight", skirt: null, trim: 0x3a2c20, name: "lightwood" },
  { wall: "mortarWhite", skirt: "woodSiding", trim: 0x2c241c, name: "white" },
];

function makeHouse(tex, rng, styleIndex) {
  const g = new THREE.Group();
  const style = HOUSE_STYLES[styleIndex % HOUSE_STYLES.length];
  const width = 4.3 + rng() * 1.6;
  const depth = 5.8 + rng() * 1.5;
  const wallH = 4.7 + rng() * 1.35;
  const wallMaps = tex[style.wall];
  const wallMat = matStd(wallMaps, {
    roughness: 0.9,
    envMapIntensity: 0.5,
    normalScale: 1.85,
    repeat: [width / 2.3, wallH / 2.5],
  });
  const woodMat = matStd(tex.woodSiding, { roughness: 0.8, normalScale: 1.4, repeat: [width / 2.1, 1.4] });
  const trimMat = new THREE.MeshStandardMaterial({ color: style.trim, roughness: 0.72 });
  const tileMat = new THREE.MeshStandardMaterial({
    map: tex.kawara.map,
    roughnessMap: tex.kawara.roughnessMap,
    normalMap: tex.kawara.normalMap,
    roughness: 0.28,
    metalness: 0.22,
    envMapIntensity: 1.55,
    color: styleIndex % 2 === 0 ? 0x8e969e : 0x6f767e,
  });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.9 });
  const metalMat = new THREE.MeshStandardMaterial({
    map: tex.metal.map,
    color: 0x7a756e,
    roughness: 0.4,
    metalness: 0.62,
  });
  const foundMat = matStd(tex.concrete, { roughness: 0.88, color: 0xb0aaa0 });

  addMesh(g, new THREE.BoxGeometry(width + 0.1, 0.32, depth + 0.1), foundMat, [0, 0.16, 0]);

  const wallT = 0.16;
  addMesh(g, new THREE.BoxGeometry(width, wallH, wallT), wallMat, [0, 0.32 + wallH / 2, depth / 2 - wallT / 2]);
  if (style.wall.startsWith("wood")) {
    const boards = Math.max(12, Math.round(wallH / 0.16));
    for (let i = 0; i < boards; i++) {
      const y = 0.4 + i * ((wallH - 0.16) / boards);
      const boardMat = wallMat.clone();
      const tint = 0.82 + hash2(styleIndex * 13 + i, 2.4) * 0.28;
      boardMat.color = new THREE.Color(tint, tint * 0.97, tint * 0.92);
      const bh = 0.118 + hash2(i, styleIndex) * 0.03;
      addMesh(g, new THREE.BoxGeometry(width - 0.06, bh, 0.028), boardMat, [0, y, depth / 2 + 0.012], null, true, true);
    }
  }
  addMesh(g, new THREE.BoxGeometry(width, wallH, wallT), wallMat, [0, 0.32 + wallH / 2, -depth / 2 + wallT / 2]);
  addMesh(g, new THREE.BoxGeometry(wallT, wallH, depth), wallMat, [-width / 2 + wallT / 2, 0.32 + wallH / 2, 0]);
  addMesh(g, new THREE.BoxGeometry(wallT, wallH, depth), wallMat, [width / 2 - wallT / 2, 0.32 + wallH / 2, 0]);

  if (style.skirt) {
    const skirtMat = matStd(tex[style.skirt], { roughness: 0.82, normalScale: 1.3, repeat: [width / 2.0, 0.7] });
    addMesh(g, new THREE.BoxGeometry(width + 0.02, 1.22, 0.05), skirtMat, [0, 0.32 + 0.61, depth / 2 + 0.02]);
  } else if (styleIndex % 2 === 0) {
    const tileBase = matStd(tex.block, { roughness: 0.88, normalScale: 1.4, repeat: [width / 1.6, 0.7] });
    addMesh(g, new THREE.BoxGeometry(width + 0.03, 0.92, 0.06), tileBase, [0, 0.32 + 0.46, depth / 2 + 0.025]);
  }
  if (styleIndex % 3 === 2) {
    addMesh(g, new THREE.BoxGeometry(width + 0.18, 0.16, 0.42), woodMat, [0, 0.32 + 2.72, depth / 2 + 0.16]);
    addMesh(g, new THREE.BoxGeometry(width + 0.08, wallH - 2.7, 0.12), wallMat, [0, 0.32 + 2.7 + (wallH - 2.7) / 2, depth / 2 + 0.08]);
  }

  const band = addMesh(g, new THREE.BoxGeometry(width + 0.04, 0.08, 0.06), trimMat, [0, 0.32 + 2.55, depth / 2 + 0.03]);
  band.castShadow = false;

  const eave = 0.96 + rng() * 0.22;
  const rise = 1.28 + rng() * 0.32;
  const wallTop = 0.32 + wallH;
  addKawaraRoof(g, width, depth, wallTop, rise, eave, tileMat, deckMat, woodMat);
  addMesh(g, new THREE.BoxGeometry(width + eave * 0.7, 0.06, eave + 0.18), woodMat, [0, wallTop - 0.04, depth / 2 + eave * 0.42]);
  const rafters = Math.max(6, Math.round(width / 0.42));
  for (let i = 0; i < rafters; i++) {
    const x = -width / 2 + 0.18 + i * ((width - 0.3) / Math.max(1, rafters - 1));
    addMesh(g, new THREE.BoxGeometry(0.05, 0.08, eave + 0.12), woodMat, [x, wallTop - 0.1, depth / 2 + eave * 0.42]);
  }
  const mossBase = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 0.98, 0.38),
    new THREE.MeshStandardMaterial({ color: 0x3d4a2c, roughness: 0.96, transparent: true, opacity: 0.42, depthWrite: false })
  );
  mossBase.position.set(0, 0.5, depth / 2 + 0.03);
  g.add(mossBase);

  const gutter = makeGutter(width + eave * 1.1, metalMat);
  gutter.position.set(0, wallTop - 0.1, depth / 2 + eave + 0.04);
  g.add(gutter);
  const spout = makeDownspout(wallTop - 0.08, metalMat);
  spout.position.set(width / 2 - 0.16, 0.02, depth / 2 + 0.1);
  g.add(spout);

  const door = makeDoor(woodMat, trimMat);
  const doorX = -width * 0.16 + (rng() - 0.5) * 0.3;
  door.position.set(doorX, 0.32, depth / 2 - 0.04);
  g.add(door);

  const warm = rng() > 0.4 ? 0xffc27a : 0xffe0b0;
  const aluminum = styleIndex % 2 === 1;
  const wY = 1.62 + rng() * 0.08;
    const w1 = makeWindow(1.28 + rng() * 0.32, 1.34, rng() > 0.22, warm, trimMat, aluminum);
  w1.position.set(width * 0.24, wY, depth / 2 - 0.1);
  g.add(w1);
  const w2 = makeWindow(0.86, 0.82 + rng() * 0.12, rng() > 0.38, warm, trimMat, aluminum);
  w2.position.set(-width * 0.22, 3.85, depth / 2 - 0.1);
  g.add(w2);
  if (rng() > 0.25) {
    const w3 = makeWindow(0.62 + rng() * 0.16, 0.68, rng() > 0.45, warm, trimMat, aluminum);
    w3.position.set(width * 0.22, 3.88, depth / 2 - 0.1);
    g.add(w3);
  }
  if (styleIndex % 3 === 1) {
    const slider = makeWindow(1.35, 1.55, rng() > 0.3, warm, trimMat, true);
    slider.position.set(width * 0.02, 1.28, depth / 2 - 0.1);
    g.add(slider);
  }

  if (rng() > 0.45) {
    const shutterMat = matStd(tex.woodLight, { roughness: 0.78, repeat: [0.4, 1.1] });
    const shutter = addMesh(g, new THREE.BoxGeometry(0.08, 1.05, 0.42), shutterMat, [width * 0.24 + 0.52, wY, depth / 2 + 0.08]);
    shutter.castShadow = true;
  }

  if (styleIndex % 3 === 0) {
    const koshiMat = new THREE.MeshStandardMaterial({ color: style.trim, roughness: 0.7 });
    for (let i = 0; i < 7; i++) {
      addMesh(g, new THREE.BoxGeometry(0.018, 0.86, 0.02), koshiMat, [width * 0.24 - 0.32 + i * 0.1, wY, depth / 2 + 0.08]);
    }
  }

  const mail = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.18, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x8a8478, roughness: 0.5, metalness: 0.25 })
  );
  mail.position.set(doorX + 0.62, 1.28, depth / 2 + 0.08);
  g.add(mail);

  if (styleIndex % 2 === 0 || rng() > 0.55) {
    const rail = addMesh(g, new THREE.BoxGeometry(1.45, 0.04, 0.04), trimMat, [width * 0.02, 3.18, depth / 2 + 0.32]);
    rail.castShadow = true;
    addMesh(g, new THREE.BoxGeometry(1.45, 0.03, 0.46), woodMat, [width * 0.02, 2.96, depth / 2 + 0.24]);
    for (let i = 0; i < 5; i++) {
      addMesh(g, new THREE.BoxGeometry(0.03, 0.28, 0.03), trimMat, [width * 0.02 - 0.6 + i * 0.3, 3.08, depth / 2 + 0.32]);
    }
  }

  if (rng() > 0.22) {
    const ac = makeAC();
    ac.position.set(width * 0.28, 0.32, depth / 2 + 0.38);
    g.add(ac);
  }
  if (rng() > 0.4) {
    const ac2 = makeAC();
    ac2.position.set(-width * 0.3, 2.85, depth / 2 + 0.28);
    g.add(ac2);
  }

  const hisashiW = 1.7 + rng() * 0.3;
  const hisashi = new THREE.Group();
  const hisashiDeck = new THREE.Mesh(new THREE.BoxGeometry(hisashiW, 0.04, 0.62), deckMat);
  hisashiDeck.position.set(0, 0, 0.28);
  hisashiDeck.rotation.x = 0.22;
  hisashi.add(hisashiDeck);
  const tileGeo = makeTileGeometry();
  const hisashiTiles = new THREE.InstancedMesh(tileGeo, tileMat, 18);
  const dummy = new THREE.Object3D();
  let ti = 0;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 7; c++) {
      dummy.position.set(-hisashiW / 2 + 0.16 + c * 0.24 + (r % 2) * 0.12, 0.06 - r * 0.05, 0.12 + r * 0.22);
      dummy.rotation.set(0.22, 0, 0);
      dummy.updateMatrix();
      hisashiTiles.setMatrixAt(ti++, dummy.matrix);
    }
  }
  hisashiTiles.count = ti;
  hisashiTiles.instanceMatrix.needsUpdate = true;
  hisashiTiles.castShadow = false;
  hisashi.add(hisashiTiles);
  hisashi.position.set(doorX, 2.38, depth / 2 + 0.02);
  g.add(hisashi);

  const meter = makeMeter();
  meter.position.set(width * 0.4, 0.32, depth / 2 + 0.04);
  g.add(meter);

  const postMat = trimMat;
  addMesh(g, new THREE.BoxGeometry(0.1, wallH, 0.1), postMat, [-width / 2 + 0.04, 0.32 + wallH / 2, depth / 2 + 0.04]);
  addMesh(g, new THREE.BoxGeometry(0.1, wallH, 0.1), postMat, [width / 2 - 0.04, 0.32 + wallH / 2, depth / 2 + 0.04]);
  addMesh(g, new THREE.BoxGeometry(1.2, 0.1, 0.4), foundMat, [doorX, 0.37, depth / 2 + 0.24]);
  addMesh(g, new THREE.BoxGeometry(1.05, 0.08, 0.28), foundMat, [doorX, 0.28, depth / 2 + 0.42]);
  addMesh(g, new THREE.BoxGeometry(1.42, 2.28, 0.1), trimMat, [doorX, 1.46, depth / 2 - 0.02]);
  addMesh(g, new THREE.BoxGeometry(1.18, 2.08, 0.22), new THREE.MeshStandardMaterial({ color: 0x1a1612, roughness: 0.92 }), [doorX, 1.36, depth / 2 - 0.12]);
  if (styleIndex % 2 === 0) {
    const noren = new THREE.Mesh(
      new THREE.PlaneGeometry(0.72, 0.42),
      new THREE.MeshStandardMaterial({ color: styleIndex % 4 === 0 ? 0x6a2a28 : 0x2a3a58, roughness: 0.86, side: THREE.DoubleSide })
    );
    noren.position.set(doorX, 2.18, depth / 2 + 0.08);
    g.add(noren);
  }
  if (styleIndex % 3 !== 1) {
    const laundry = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 1.6, 6),
      metalMat
    );
    laundry.rotation.z = Math.PI / 2;
    laundry.position.set(width * 0.05, 3.35, depth / 2 + 0.42);
    g.add(laundry);
  }
  const stain = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 0.96, wallH * 0.92),
    new THREE.MeshStandardMaterial({
      map: tex.rainStain.map,
      transparent: true,
      opacity: 1.0,
      roughness: 0.95,
      depthWrite: false,
    })
  );
  stain.position.set(0, 0.32 + wallH * 0.46, depth / 2 + 0.02);
  g.add(stain);
  const drip = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 0.9, wallH * 0.7),
    new THREE.MeshStandardMaterial({
      map: tex.rainStain.map,
      transparent: true,
      opacity: 0.72,
      roughness: 0.95,
      depthWrite: false,
    })
  );
  drip.position.set((rng() - 0.5) * 0.3, 0.32 + wallH * 0.38, depth / 2 + 0.024);
  g.add(drip);

  const pots = 2 + Math.floor(rng() * 3);
  for (let i = 0; i < pots; i++) {
    const pot = makePot(tex, rng() * 40 + i);
    pot.position.set(-width * 0.4 + i * 0.3, 0.32, depth / 2 + 0.4);
    g.add(pot);
  }
  if (rng() > 0.35) {
    const shrub = makeShrub(tex, rng() * 20);
    shrub.position.set(width * 0.38, 0.32, depth / 2 + 0.55);
    g.add(shrub);
  }

  g.userData = { width, depth, wallH, wallTop, eave };
  return g;
}

function makeFence(tex, kind, length) {
  const g = new THREE.Group();
  if (kind === "block") {
    const mat = matStd(tex.block, { roughness: 0.9, normalScale: 1.3 });
    addMesh(g, new THREE.BoxGeometry(0.16, 1.35, length), mat, [0, 0.68, 0]);
    addMesh(g, new THREE.BoxGeometry(0.22, 0.08, length + 0.04), mat, [0, 1.38, 0]);
  } else {
    const mat = matStd(tex.woodLight, { roughness: 0.8 });
    const posts = Math.max(2, Math.round(length / 1.1));
    for (let i = 0; i < posts; i++) {
      const z = -length / 2 + (i / (posts - 1)) * length;
      addMesh(g, new THREE.BoxGeometry(0.08, 1.45, 0.08), mat, [0, 0.72, z]);
    }
    addMesh(g, new THREE.BoxGeometry(0.04, 0.08, length), mat, [0, 1.28, 0]);
    addMesh(g, new THREE.BoxGeometry(0.04, 0.08, length), mat, [0, 0.55, 0]);
    const boards = Math.round(length / 0.14);
    for (let i = 0; i < boards; i++) {
      const z = -length / 2 + 0.07 + i * 0.14;
      addMesh(g, new THREE.BoxGeometry(0.028, 1.18, 0.12), mat, [0.03, 0.86, z]);
    }
  }
  return g;
}

function makeGatePillar(tex, number) {
  const g = new THREE.Group();
  const mat = matStd(tex.concrete, { roughness: 0.86 });
  addMesh(g, new THREE.BoxGeometry(0.34, 1.58, 0.34), mat, [0, 0.79, 0]);
  addMesh(g, new THREE.BoxGeometry(0.4, 0.08, 0.4), mat, [0, 1.6, 0]);
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#d8c7a4";
  ctx.fillRect(0, 0, 128, 64);
  ctx.strokeStyle = "#6a5a40";
  ctx.strokeRect(4, 4, 120, 56);
  ctx.fillStyle = "#2a241c";
  ctx.font = "bold 34px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(String(number), 64, 44);
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 0.09),
    new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(canvas), roughness: 0.5 })
  );
  plate.position.set(0.18, 1.18, 0);
  plate.rotation.y = Math.PI / 2;
  g.add(plate);
  return g;
}

function makeInsulator() {
  const g = new THREE.Group();
  const ceramic = new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.32, metalness: 0.05 });
  const a = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.05, 8), ceramic);
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.046, 0.035, 8), ceramic);
  b.position.y = 0.04;
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.04, 8), ceramic);
  c.position.y = 0.08;
  g.add(a, b, c);
  return g;
}

function makePole(tex) {
  const g = new THREE.Group();
  const conc = matStd(tex.concrete, { roughness: 0.84, normalScale: 1.2 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.19, 11.4, 14), conc);
  pole.position.y = 5.7;
  pole.castShadow = true;
  pole.receiveShadow = true;
  g.add(pole);

  const metal = new THREE.MeshStandardMaterial({ color: 0x4a4742, roughness: 0.45, metalness: 0.55 });
  const attach = [];
  for (let i = 0; i < 5; i++) {
    const y = 8.05 + i * 0.52;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.065, 0.065), metal);
    arm.position.y = y;
    g.add(arm);
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.55), metal);
    brace.position.set(0, y - 0.22, 0.18);
    brace.rotation.x = 0.6;
    g.add(brace);
    for (const x of [-0.95, -0.62, -0.3, 0.0, 0.3, 0.62, 0.95]) {
      const ins = makeInsulator();
      ins.position.set(x, y + 0.04, 0);
      g.add(ins);
      attach.push({ x, y: y + 0.14 });
    }
  }

  const transMat = new THREE.MeshStandardMaterial({ color: 0x6a675f, roughness: 0.48, metalness: 0.42 });
  for (const [x, y] of [
    [0.32, 7.45],
    [-0.3, 7.05],
  ]) {
    const trans = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.62, 14), transMat);
    trans.position.set(x, y, 0.02);
    trans.castShadow = true;
    g.add(trans);
    for (let k = 0; k < 6; k++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.012, 0.08), transMat);
      fin.position.set(x, y - 0.22 + k * 0.08, 0.02);
      g.add(fin);
    }
    const bushing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.035, 0.12, 8),
      new THREE.MeshStandardMaterial({ color: 0xcfc6b4, roughness: 0.35 })
    );
    bushing.position.set(x, y + 0.36, 0.02);
    g.add(bushing);
  }

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.18), metal);
  box.position.set(0.24, 6.25, 0.04);
  const box2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.14), metal);
  box2.position.set(-0.22, 5.85, 0.02);
  g.add(box, box2);

  g.userData.attach = attach;
  return g;
}

function makeLamp() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.42, metalness: 0.55 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.068, 3.28, 12), metal);
  pole.position.y = 1.64;
  pole.castShadow = true;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.12, 12), metal);
  base.position.y = 0.06;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 10), metal);
  collar.position.y = 3.26;
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, 3.28, 0),
    new THREE.Vector3(0.28, 3.62, 0),
    new THREE.Vector3(0.62, 3.42, 0)
  );
  const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.022, 7, false), metal);
  const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.2, 0.1, 14), metal);
  hood.position.set(0.62, 3.46, 0);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.018, 14), metal);
  brim.position.set(0.62, 3.4, 0);
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.11, 0.18, 12),
    new THREE.MeshStandardMaterial({
      color: 0xffe0b0,
      emissive: 0xffb15a,
      emissiveIntensity: 0.48,
      roughness: 0.22,
      transparent: true,
      opacity: 0.82,
    })
  );
  glass.position.set(0.62, 3.28, 0);
  const cage = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.008, 6, 14), metal);
  cage.rotation.x = Math.PI / 2;
  cage.position.set(0.62, 3.2, 0);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), metal);
  finial.position.set(0.62, 3.53, 0);
  const light = new THREE.SpotLight(0xffb86a, 7.6, 13, 0.78, 0.55, 1.45);
  light.position.set(0.62, 3.18, 0);
  light.castShadow = false;
  const target = new THREE.Object3D();
  target.position.set(0.85, 0, 0.15);
  g.add(pole, base, collar, arm, hood, brim, glass, cage, finial, light, target);
  light.target = target;
  const fill = new THREE.PointLight(0xffb15a, 1.35, 8.2, 2);
  fill.position.set(0.62, 3.12, 0);
  g.add(fill);
  g.userData.light = light;
  return g;
}

function addLeafCard(group, mat, pos, scale, rot) {
  const leaf = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  leaf.position.copy(pos);
  leaf.scale.set(scale, scale * (0.72 + Math.abs(rot[2]) * 0.2), 1);
  leaf.rotation.set(rot[0], rot[1], rot[2]);
  leaf.castShadow = false;
  group.add(leaf);
}

function growBranch(group, start, dir, length, radius, depth, rng, barkMat, leafMat, pine) {
  const end = start.clone().addScaledVector(dir, length);
  group.add(cylinderBetween(start, end, radius, radius * 0.58, barkMat, 7));
  if (depth <= 0) {
    const cards = pine ? 16 : 18;
    for (let i = 0; i < cards; i++) {
      const p = end.clone().add(new THREE.Vector3((rng() - 0.5) * 0.95, (rng() - 0.35) * 0.62, (rng() - 0.5) * 0.95));
      addLeafCard(group, leafMat, p, pine ? 0.34 + rng() * 0.22 : 0.36 + rng() * 0.24, [
        rng() * 1.1,
        rng() * Math.PI,
        rng() * 0.8,
      ]);
    }
    return;
  }
  const kids = pine ? 2 : 3;
  for (let i = 0; i < kids; i++) {
    const nd = dir
      .clone()
      .add(new THREE.Vector3((rng() - 0.5) * 0.9, pine ? 0.08 + rng() * 0.22 : 0.18 + rng() * 0.38, (rng() - 0.5) * 0.9))
      .normalize();
    growBranch(group, end, nd, length * (0.58 + rng() * 0.14), radius * 0.58, depth - 1, rng, barkMat, leafMat, pine);
  }
}

function makeTree(tex, pine, rng, overhang) {
  const g = new THREE.Group();
  const barkMat = new THREE.MeshStandardMaterial({
    map: tex.bark.map,
    normalMap: tex.bark.normalMap,
    roughness: 0.92,
    color: pine ? 0x6a5340 : 0x7a624c,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    map: pine ? tex.needle.map : tex.leaf.map,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.86,
    color: pine ? 0x6a8a48 : 0x6d8c4a,
    emissive: pine ? 0x142010 : 0x182414,
    emissiveIntensity: 0.08,
  });
  const h = pine ? 7.2 + rng() * 1.6 : 6.1 + rng() * 1.5;
  const trunkTop = new THREE.Vector3((rng() - 0.5) * 0.18, pine ? h * 0.62 : h * 0.48, (rng() - 0.5) * 0.12);
  g.add(cylinderBetween(new THREE.Vector3(0, 0, 0), trunkTop, pine ? 0.26 : 0.3, pine ? 0.12 : 0.14, barkMat, 12));
  const root = cylinderBetween(new THREE.Vector3(0, 0.02, 0), new THREE.Vector3((rng() - 0.5) * 0.4, 0.02, (rng() - 0.5) * 0.4), 0.08, 0.03, barkMat, 7);
  g.add(root);

  if (pine) {
    const layers = 5;
    for (let L = 0; L < layers; L++) {
      const y = h * 0.34 + L * (h * 0.12);
      const reach = 1.55 - L * 0.18;
      const arms = 6;
      for (let i = 0; i < arms; i++) {
        const ang = (i / arms) * Math.PI * 2 + L * 0.35 + rng() * 0.2;
        const dir = new THREE.Vector3(Math.cos(ang), -0.08 + rng() * 0.1, Math.sin(ang)).normalize();
        const start = new THREE.Vector3(0, y, 0);
        growBranch(g, start, dir, reach * (0.75 + rng() * 0.3), 0.045, 1, rng, barkMat, leafMat, true);
      }
    }
  } else {
    const limbs = 6;
    for (let i = 0; i < limbs; i++) {
      const ang = (i / limbs) * Math.PI * 2 + rng() * 0.4;
      const lift = 0.32 + rng() * 0.34;
      const dir = new THREE.Vector3(Math.cos(ang), lift, Math.sin(ang)).normalize();
      const start = trunkTop.clone().lerp(new THREE.Vector3(0, h * 0.28, 0), rng() * 0.35);
      growBranch(g, start, dir, 1.7 + rng() * 0.7, 0.075, 2, rng, barkMat, leafMat, false);
    }
  }
  if (overhang) {
    const start = trunkTop.clone().lerp(new THREE.Vector3(0, h * 0.36, 0), 0.15);
    const dir = overhang.clone().setY(pine ? 0.05 : 0.16).normalize();
    growBranch(g, start, dir, pine ? 2.6 : 2.9, 0.06, pine ? 1 : 2, rng, barkMat, leafMat, pine);
    growBranch(
      g,
      start.clone().add(new THREE.Vector3(0, 0.28, 0)),
      dir.clone().add(new THREE.Vector3(0.18, 0.08, -0.12)).normalize(),
      2.2,
      0.048,
      pine ? 1 : 2,
      rng,
      barkMat,
      leafMat,
      pine
    );
  }
  return g;
}

function makeCar() {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({
    color: 0xe8e2d4,
    metalness: 0.42,
    roughness: 0.28,
    clearcoat: 0.86,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.35,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.5, metalness: 0.32 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x6f8ea0,
    metalness: 0.12,
    roughness: 0.06,
    transmission: 0.22,
    transparent: true,
    opacity: 0.62,
    envMapIntensity: 1.8,
  });
  const pillar = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.4, metalness: 0.35 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xc5c8cc, roughness: 0.22, metalness: 0.82 });

  const add = (mesh, cast = true) => {
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };

  const rocker = add(new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.14, 3.15), dark));
  rocker.position.set(0, 0.24, 0.0);
  const body = add(new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.42, 3.28), paint));
  body.position.set(0, 0.54, -0.02);
  const hood = add(new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.07, 1.18), paint));
  hood.position.set(0, 0.8, 1.02);
  hood.rotation.x = 0.1;
  const nose = add(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 0.28), paint));
  nose.position.set(0, 0.56, 1.62);
  const cabin = add(new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.46, 1.62), paint));
  cabin.position.set(0, 1.04, -0.28);
  const roof = add(new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.05, 1.48), paint));
  roof.position.set(0, 1.3, -0.32);
  const hatch = add(new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.38, 0.16), paint));
  hatch.position.set(0, 0.9, -1.58);
  hatch.rotation.x = -0.32;
  const rearBumper = add(new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.14, 0.16), dark));
  rearBumper.position.set(0, 0.3, -1.72);

  for (const x of [-0.82, 0.82]) {
    const archF = add(new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.055, 8, 18, Math.PI), paint));
    archF.rotation.y = Math.PI / 2;
    archF.position.set(x, 0.34, 1.05);
    const archR = archF.clone();
    archR.position.z = -1.1;
    g.add(archR);
  }

  const interior = add(
    new THREE.Mesh(
      new THREE.BoxGeometry(1.22, 0.38, 1.38),
      new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.78 })
    ),
    false
  );
  interior.position.set(0, 1.04, -0.28);

  const windshield = add(new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.5), glassMat), false);
  windshield.position.set(0, 1.1, 0.5);
  windshield.rotation.x = -0.5;
  const rearGlass = add(new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.38), glassMat), false);
  rearGlass.position.set(0, 1.1, -1.08);
  rearGlass.rotation.x = 0.42;
  const sideL = add(new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.36), glassMat), false);
  sideL.position.set(-0.72, 1.1, -0.28);
  sideL.rotation.y = -Math.PI / 2;
  const sideR = sideL.clone();
  sideR.position.x = 0.72;
  sideR.rotation.y = Math.PI / 2;
  g.add(sideR);

  for (const x of [-0.68, 0.68]) {
    const aPillar = add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.52, 0.06), pillar));
    aPillar.position.set(x, 1.1, 0.46);
    aPillar.rotation.x = -0.5;
    const bPillar = add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.48, 0.055), pillar));
    bPillar.position.set(x, 1.12, -0.22);
    const cPillar = add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.055), pillar));
    cPillar.position.set(x, 1.12, -0.96);
    cPillar.rotation.x = 0.26;
  }

  const bumper = add(new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.16, 0.2), dark));
  bumper.position.set(0, 0.3, 1.78);
  const grill = add(new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.05), dark));
  grill.position.set(0, 0.52, 1.78);
  for (let i = 0; i < 5; i++) {
    const slat = add(new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.012, 0.02), chrome), false);
    slat.position.set(0, 0.46 + i * 0.024, 1.81);
  }
  const plateCanvas = document.createElement("canvas");
  plateCanvas.width = 128;
  plateCanvas.height = 64;
  const pctx = plateCanvas.getContext("2d");
  pctx.fillStyle = "#f2efe4";
  pctx.fillRect(0, 0, 128, 64);
  pctx.strokeStyle = "#2a6a3a";
  pctx.strokeRect(3, 3, 122, 58);
  pctx.fillStyle = "#1a3a22";
  pctx.font = "bold 22px sans-serif";
  pctx.textAlign = "center";
  pctx.fillText("品川 50", 64, 28);
  pctx.font = "bold 20px sans-serif";
  pctx.fillText("あ 12-34", 64, 52);
  const plate = add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(0.34, 0.16),
      new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(plateCanvas), roughness: 0.45 })
    ),
    false
  );
  plate.position.set(0, 0.32, 1.89);

  const lampHousing = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.3, metalness: 0.5 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff4dc,
    emissive: 0xffe2b0,
    emissiveIntensity: 0.55,
    roughness: 0.12,
  });
  for (const x of [-0.52, 0.52]) {
    const housing = add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 0.08), lampHousing));
    housing.position.set(x, 0.6, 1.76);
    const lens = add(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.03), lampMat), false);
    lens.position.set(x, 0.6, 1.81);
    const turn = add(
      new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.07, 0.03),
        new THREE.MeshStandardMaterial({ color: 0xffb24a, emissive: 0xff9a30, emissiveIntensity: 0.22, roughness: 0.2 })
      ),
      false
    );
    turn.position.set(x + Math.sign(x) * 0.24, 0.5, 1.78);
  }

  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.82 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.28, metalness: 0.76 });
  for (const [x, z] of [
    [-0.86, 1.05],
    [0.86, 1.05],
    [-0.86, -1.1],
    [0.86, -1.1],
  ]) {
    const tire = add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 20), wheelMat));
    tire.rotation.z = Math.PI / 2;
    tire.position.set(x, 0.32, z);
    const rim = add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.21, 14), rimMat));
    rim.rotation.z = Math.PI / 2;
    rim.position.set(x, 0.32, z);
    const hub = add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 8), dark));
    hub.rotation.z = Math.PI / 2;
    hub.position.set(x, 0.32, z);
    for (let s = 0; s < 5; s++) {
      const spoke = add(new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.15, 0.028), rimMat), false);
      spoke.position.set(x + Math.sign(x) * 0.09, 0.3, z);
      spoke.rotation.x = (s / 5) * Math.PI;
    }
  }

  const mirrorL = add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.18), paint));
  const mirrorR = mirrorL.clone();
  const stalkL = add(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.03), dark));
  const stalkR = stalkL.clone();
  mirrorL.position.set(-0.9, 1.0, 0.38);
  mirrorR.position.set(0.9, 1.0, 0.38);
  stalkL.position.set(-0.8, 0.98, 0.38);
  stalkR.position.set(0.8, 0.98, 0.38);
  g.add(mirrorR, stalkR);

  const spotL = new THREE.SpotLight(0xfff1d0, 3.1, 18, 0.42, 0.58, 1.5);
  const spotR = spotL.clone();
  spotL.position.set(-0.52, 0.6, 1.86);
  spotR.position.set(0.52, 0.6, 1.86);
  const tgtL = new THREE.Object3D();
  const tgtR = new THREE.Object3D();
  tgtL.position.set(-0.2, 0.02, 11);
  tgtR.position.set(0.2, 0.02, 11);
  g.add(tgtL, tgtR, spotL, spotR);
  spotL.target = tgtL;
  spotR.target = tgtR;

  const bounce = new THREE.PointLight(0xffe2b0, 0.7, 7.2, 2);
  bounce.position.set(0, 0.32, 2.4);
  g.add(bounce);
  return g;
}

function addWire(scene, a, b, sag, mat, radius = 0.011) {
  const mid = a.clone().add(b).multiplyScalar(0.5);
  mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  const geo = new THREE.TubeGeometry(curve, 18, radius, 5, false);
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);
  return mesh;
}

function buildGround(tex) {
  const segs = 220;
  const half = 1.72;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= segs; i++) {
    const z = (i / segs) * ALLEY_LENGTH;
    const f = alleyFrame(z);
    const l = [f.x - f.nx * half, 0.0, f.z - f.nz * half];
    const r = [f.x + f.nx * half, 0.0, f.z + f.nz * half];
    positions.push(...l, ...r);
    uvs.push(l[0] * 0.045, z * 0.045, r[0] * 0.045, z * 0.045);
    if (i < segs) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshPhysicalMaterial({
    roughness: 0.5,
    metalness: 0.05,
    envMapIntensity: 1.9,
    color: 0xffffff,
    clearcoat: 0.38,
    clearcoatRoughness: 0.26,
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorldPos;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;"
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vWorldPos;
float aHash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float aNoise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(aHash(i), aHash(i+vec2(1.0,0.0)), f.x), mix(aHash(i+vec2(0.0,1.0)), aHash(i+vec2(1.0,1.0)), f.x), f.y);
}
float aFbm(vec2 p){
  float v=0.0; float a=0.5;
  for(int i=0;i<5;i++){ v+=a*aNoise(p); p = p*2.07 + vec2(1.7,9.2); a*=0.5; }
  return v;
}`
      )
      .replace(
        "#include <map_fragment>",
        `{
  vec2 wp = vWorldPos.xz;
  float grit = aFbm(wp * 11.5);
  float pebble = smoothstep(0.58, 0.9, aFbm(wp * 31.0));
  float wear = aFbm(wp * 0.37 + 3.1);
  float repair = smoothstep(0.58, 0.82, aFbm(wp * 0.23 + 8.0));
  float crack = smoothstep(0.76, 0.95, aFbm(vec2(wp.x * 1.35 + wp.y * 0.42, wp.y * 3.6))) * smoothstep(0.24, 0.7, aFbm(wp * 0.48));
  float crack2 = smoothstep(0.8, 0.97, aFbm(vec2(wp.x * 3.8, wp.y * 1.15 + wp.x * 0.55 + 2.2))) * smoothstep(0.3, 0.72, aFbm(wp * 0.33 + 5.0));
  vec3 base = vec3(0.46, 0.44, 0.4) + grit * 0.2 + pebble * 0.14;
  base = mix(base, base * 0.62, wear * 0.7);
  base = mix(base, vec3(0.22, 0.21, 0.19), repair * 0.78);
  base = mix(base, vec3(0.08, 0.075, 0.07), max(crack, crack2 * 0.85));
  float wetDark = smoothstep(0.4, 0.78, aFbm(wp * 0.29 + 2.2) * 0.7 + aFbm(wp * 0.71 + 6.4) * 0.3);
  base *= 1.0 - wetDark * 0.28;
  diffuseColor.rgb = base;
}`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
{
  vec2 wp = vWorldPos.xz;
  float wet = smoothstep(0.46, 0.76, aFbm(wp * 0.36 + 2.2));
  float dry = smoothstep(0.52, 0.76, aFbm(wp * 0.62 + 11.0));
  roughnessFactor = mix(0.92, 0.05, wet * (1.0 - dry * 0.7));
}`
      );
  };
  mat.customProgramCacheKey = () => "world-asphalt-v11";
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = "asphalt";
  return mesh;
}

function buildGutters(tex) {
  const group = new THREE.Group();
  const mat = matStd(tex.concrete, { roughness: 0.68, color: 0x8e8980, envMapIntensity: 1.15 });
  const segs = 140;
  for (const side of [-1, 1]) {
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let i = 0; i <= segs; i++) {
      const z = (i / segs) * ALLEY_LENGTH;
      const f = alleyFrame(z);
      const inner = 1.72;
      const outer = 2.1;
      const ix = f.x + f.nx * side * inner;
      const iz = f.z + f.nz * side * inner;
      const ox = f.x + f.nx * side * outer;
      const oz = f.z + f.nz * side * outer;
      positions.push(ix, 0.02, iz, ox, -0.1, oz, ox, 0.02, oz);
      uvs.push(0, z / 1.6, 0.5, z / 1.6, 1, z / 1.6);
      if (i < segs) {
        const a = i * 3;
        indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
        indices.push(a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);

    const grateMat = new THREE.MeshStandardMaterial({ color: 0x3a3834, roughness: 0.4, metalness: 0.65 });
    for (let z = 1.2; z < ALLEY_LENGTH - 1; z += 2.2) {
      const f = alleyFrame(z);
      const grate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.016, 0.7), grateMat);
      grate.position.set(f.x + f.nx * side * 1.91, 0.012, f.z + f.nz * side * 1.91);
      grate.rotation.y = yawFromTangent(f);
      grate.receiveShadow = true;
      group.add(grate);
      for (let k = 0; k < 5; k++) {
        const slot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.01, 0.03), grateMat);
        slot.position.copy(grate.position);
        slot.position.y = 0.02;
        slot.rotation.y = grate.rotation.y;
        slot.translateZ(-0.24 + k * 0.12);
        group.add(slot);
      }
    }
  }
  return group;
}

function makeBicycle() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.4, metalness: 0.55 });
  const tire = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.8 });
  for (const z of [-0.42, 0.42]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.022, 8, 18), tire);
    wheel.position.set(0, 0.28, z);
    wheel.rotation.y = Math.PI / 2;
    g.add(wheel);
  }
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.78), metal);
  frame.position.set(0, 0.5, 0);
  const seatPost = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 6), metal);
  seatPost.position.set(0, 0.62, -0.16);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.18), metal);
  seat.position.set(0, 0.76, -0.18);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.025, 0.025), metal);
  bar.position.set(0, 0.8, 0.32);
  const basket = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.16, 0.22),
    new THREE.MeshStandardMaterial({ color: 0x8a8478, roughness: 0.6, metalness: 0.3 })
  );
  basket.position.set(0, 0.62, 0.4);
  g.add(frame, seatPost, seat, bar, basket);
  return g;
}

function makeMirror() {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.035, 2.4, 8),
    new THREE.MeshStandardMaterial({ color: 0xb8b2a6, roughness: 0.45, metalness: 0.4 })
  );
  pole.position.y = 1.2;
  const disc = new THREE.Mesh(
    new THREE.SphereGeometry(0.3, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({ color: 0xc5d0d8, roughness: 0.08, metalness: 0.88, envMapIntensity: 1.6 })
  );
  disc.position.set(0, 2.28, 0.08);
  disc.rotation.x = 0.35;
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.3, 0.018, 8, 20),
    new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.4, metalness: 0.3 })
  );
  rim.position.copy(disc.position);
  rim.rotation.x = 0.35;
  g.add(pole, disc, rim);
  return g;
}

function makePuddleShape(seed, rx, rz) {
  const shape = new THREE.Shape();
  const n = 36;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const wobble =
      0.58 +
      hash2(seed, i * 0.37) * 0.34 +
      Math.sin(a * 3.0 + seed) * 0.1 +
      Math.sin(a * 7.0 + seed * 0.4) * 0.06;
    const x = Math.cos(a) * rx * wobble;
    const y = Math.sin(a) * rz * wobble;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  return new THREE.ShapeGeometry(shape, 8);
}

function makePuddleReflector(seed, rx, rz) {
  const shader = {
    uniforms: {
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      uSeed: { value: seed },
    },
    vertexShader: `
      uniform mat4 textureMatrix;
      varying vec4 vUv;
      varying vec2 vPlaneUv;
      varying vec3 vWorld;
      void main() {
        vUv = textureMatrix * vec4(position, 1.0);
        vPlaneUv = uv;
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 color;
      uniform sampler2D tDiffuse;
      uniform float uSeed;
      varying vec4 vUv;
      varying vec2 vPlaneUv;
      varying vec3 vWorld;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p); vec2 f = fract(p);
        f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), f.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), f.x), f.y);
      }
      float fbm(vec2 p){
        float v=0.0; float a=0.5;
        for(int i=0;i<4;i++){ v+=a*noise(p); p = p*2.11 + vec2(1.7,9.2); a*=0.5; }
        return v;
      }
      void main() {
        vec2 p = vPlaneUv * 2.0 - 1.0;
        float n = fbm(vWorld.xz * 2.2 + uSeed);
        float edge = smoothstep(1.2, 0.2, length(p) + (n - 0.5) * 0.16);
        float mask = edge * (0.82 + n * 0.18);
        if (mask < 0.06) discard;
        vec4 base = texture2DProj(tDiffuse, vUv);
        gl_FragColor = vec4(base.rgb * color * 1.08, mask * 0.94);
      }
    `,
  };
  const puddle = new Reflector(makePuddleShape(seed, rx * 1.15, rz * 1.2), {
    clipBias: 0.003,
    textureWidth: 256,
    textureHeight: 256,
    color: 0xd5dee6,
    multisample: 0,
    shader,
  });
  puddle.material.transparent = true;
  puddle.material.depthWrite = false;
  puddle.material.uniforms.uSeed.value = seed;
  return puddle;
}

function buildSurroundGround(tex) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x3c3a36,
    roughness: 0.94,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(80, 90), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, -0.04, ALLEY_LENGTH / 2);
  mesh.receiveShadow = true;
  return mesh;
}

export function buildWorld(scene, tex) {
  const rng = (() => {
    let s = 17;
    return () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  })();

  const asphalt = buildGround(tex);
  scene.add(asphalt);
  scene.add(buildGutters(tex));
  scene.add(buildSurroundGround(tex));

  const manholeMat = new THREE.MeshStandardMaterial({ color: 0x3a3834, roughness: 0.42, metalness: 0.55 });
  for (const mz of [6.4, 19.2, 33.8, 46.5]) {
    const f = alleyFrame(mz);
    const cover = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.018, 20), manholeMat);
    cover.position.set(f.x + (hash2(mz, 2) - 0.5) * 0.4, 0.01, f.z);
    cover.receiveShadow = true;
    scene.add(cover);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.016, 8, 20), manholeMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.copy(cover.position);
    ring.position.y = 0.016;
    scene.add(ring);
  }

  const crackMat = new THREE.MeshStandardMaterial({ color: 0x2c2a28, roughness: 0.94 });
  for (let i = 0; i < 42; i++) {
    const z = 1.2 + hash2(i, 9) * (ALLEY_LENGTH - 3.2);
    const f = alleyFrame(z);
    const crack = new THREE.Mesh(new THREE.BoxGeometry(0.012 + hash2(i, 1) * 0.018, 0.004, 0.28 + hash2(i, 2) * 1.6), crackMat);
    crack.position.set(f.x + (hash2(i, 3) - 0.5) * 2.1, 0.003, f.z);
    crack.rotation.y = yawFromTangent(f) + (hash2(i, 4) - 0.5) * 1.6;
    scene.add(crack);
  }

  const treeZs = [7.2, 18.6, 31.4, 44.2];
  const lots = [];
  let z = 1.0;
  let houseIndex = 0;
  while (z < ALLEY_LENGTH - 3.2) {
    const nearTree = treeZs.some((tz) => Math.abs(z + 2.4 - tz) < 1.6);
    let lotAdvance = nearTree ? 3.4 : 5.2;
    if (!nearTree) {
      for (const side of [-1, 1]) {
        const house = makeHouse(tex, rng, houseIndex);
        const setback = 2.28 + rng() * 0.22;
        const mid = z + house.userData.width * 0.5;
        const f = alleyFrame(mid);
        const dist = setback + house.userData.depth / 2;
        house.position.set(f.x + f.nx * side * dist, 0, f.z + f.nz * side * dist);
        house.rotation.y = Math.atan2(-side * f.nx, -side * f.nz);
        scene.add(house);
        lots.push({ z: mid, side, house });

        if (rng() > 0.35) {
          const fence = makeFence(tex, rng() > 0.48 ? "block" : "wood", 1.5 + rng() * 1.1);
          const ff = alleyFrame(z + 0.35);
          fence.position.set(ff.x + ff.nx * side * 2.14, 0, ff.z + ff.nz * side * 2.14);
          fence.rotation.y = yawFromTangent(ff);
          scene.add(fence);
        }
        if (rng() > 0.5) {
          const pillar = makeGatePillar(tex, 8 + houseIndex);
          const pf = alleyFrame(mid - 1.3);
          pillar.position.set(pf.x + pf.nx * side * 2.16, 0, pf.z + pf.nz * side * 2.16);
          pillar.rotation.y = yawFromTangent(pf);
          scene.add(pillar);
        }
        houseIndex++;
        lotAdvance = Math.max(lotAdvance, house.userData.width + 0.12);
      }
    }
    z += lotAdvance;
  }

  const poleZs = [4.8, 16.4, 28.2, 40.0, 51.2];
  const poles = [];
  poleZs.forEach((pz, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const pole = makePole(tex);
    const f = alleyFrame(pz);
    pole.position.set(f.x + f.nx * side * 2.2, 0, f.z + f.nz * side * 2.2);
    pole.rotation.y = yawFromTangent(f);
    scene.add(pole);
    poles.push(pole);
  });

  const wireMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.55, metalness: 0.28 });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.7, metalness: 0.1 });
  for (let i = 0; i < poles.length - 1; i++) {
    const a = poles[i];
    const b = poles[i + 1];
    const attachA = a.userData.attach;
    const attachB = b.userData.attach;
    const n = Math.min(attachA.length, attachB.length);
    for (let k = 0; k < n; k++) {
      const pa = new THREE.Vector3(attachA[k].x, attachA[k].y, 0).applyEuler(a.rotation).add(a.position);
      const pb = new THREE.Vector3(attachB[k].x, attachB[k].y, 0).applyEuler(b.rotation).add(b.position);
      addWire(scene, pa, pb, 0.28 + Math.abs(attachA[k].x) * 0.06, wireMat, 0.01);
    }
    const ca = new THREE.Vector3(0.05, 10.55, 0).applyEuler(a.rotation).add(a.position);
    const cb = new THREE.Vector3(-0.05, 10.55, 0).applyEuler(b.rotation).add(b.position);
    addWire(scene, ca, cb, 0.62, cableMat, 0.018);
    const da = new THREE.Vector3(0.12, 7.7, 0.1).applyEuler(a.rotation).add(a.position);
    const db = new THREE.Vector3(-0.08, 7.55, 0.1).applyEuler(b.rotation).add(b.position);
    addWire(scene, da, db, 0.4, cableMat, 0.014);
    const xa = new THREE.Vector3(-0.7, 9.4, 0.05).applyEuler(a.rotation).add(a.position);
    const xb = new THREE.Vector3(0.7, 8.8, -0.05).applyEuler(b.rotation).add(b.position);
    addWire(scene, xa, xb, 0.55, wireMat, 0.009);
    const ya = new THREE.Vector3(0.7, 8.85, -0.04).applyEuler(a.rotation).add(a.position);
    const yb = new THREE.Vector3(-0.65, 9.35, 0.04).applyEuler(b.rotation).add(b.position);
    addWire(scene, ya, yb, 0.5, cableMat, 0.008);
    const za = new THREE.Vector3(-0.4, 10.2, 0.08).applyEuler(a.rotation).add(a.position);
    const zb = new THREE.Vector3(0.35, 9.7, -0.06).applyEuler(b.rotation).add(b.position);
    addWire(scene, za, zb, 0.48, wireMat, 0.008);
    const wa = new THREE.Vector3(0.55, 8.3, 0.1).applyEuler(a.rotation).add(a.position);
    const wb = new THREE.Vector3(-0.5, 8.55, -0.08).applyEuler(b.rotation).add(b.position);
    addWire(scene, wa, wb, 0.42, cableMat, 0.007);
    const ua = new THREE.Vector3(-0.85, 9.9, 0.12).applyEuler(a.rotation).add(a.position);
    const ub = new THREE.Vector3(0.8, 9.15, -0.1).applyEuler(b.rotation).add(b.position);
    addWire(scene, ua, ub, 0.58, wireMat, 0.007);
    const va = new THREE.Vector3(0.9, 10.05, -0.08).applyEuler(a.rotation).add(a.position);
    const vb = new THREE.Vector3(-0.75, 9.45, 0.1).applyEuler(b.rotation).add(b.position);
    addWire(scene, va, vb, 0.52, cableMat, 0.006);
    const sa = new THREE.Vector3(-0.2, 7.2, 0.16).applyEuler(a.rotation).add(a.position);
    const sb = new THREE.Vector3(0.25, 7.05, -0.12).applyEuler(b.rotation).add(b.position);
    addWire(scene, sa, sb, 0.7, cableMat, 0.01);
  }

  for (const lot of lots) {
    const house = lot.house;
    const start = new THREE.Vector3(0.35, house.userData.wallTop - 0.3, house.userData.depth / 2)
      .applyEuler(house.rotation)
      .add(house.position);
    const pole = poles.reduce((best, p) =>
      p.position.distanceTo(house.position) < best.position.distanceTo(house.position) ? p : best
    );
    const end = new THREE.Vector3(0.1, 8.2, 0).applyEuler(pole.rotation).add(pole.position);
    addWire(scene, start, end, 0.45, wireMat, 0.008);
    if (hash2(lot.z, lot.side) > 0.4) {
      const start2 = start.clone();
      start2.y -= 0.35;
      addWire(scene, start2, end.clone().add(new THREE.Vector3(0.08, -0.25, 0)), 0.5, cableMat, 0.007);
    }
  }

  [8.2, 20.4, 33.2, 45.6].forEach((lz, i) => {
    const lamp = makeLamp();
    const side = i % 2 === 0 ? -1 : 1;
    const f = alleyFrame(lz);
    lamp.position.set(f.x + f.nx * side * 2.02, 0, f.z + f.nz * side * 2.02);
    lamp.rotation.y = yawFromTangent(f) + (side < 0 ? Math.PI : 0);
    scene.add(lamp);
  });

  const treeSpots = [
    [7.2, -1, true],
    [18.6, 1, false],
    [31.4, -1, true],
    [44.2, 1, false],
    [12.4, 1, true],
    [37.0, -1, false],
  ];
  for (const [tz, side, pine] of treeSpots) {
    const f = alleyFrame(tz);
    const yaw = rng() * 0.35;
    const overhang = new THREE.Vector3(-side * f.nx, 0.2, -side * f.nz).applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
    const tree = makeTree(tex, pine, rng, overhang);
    tree.position.set(f.x + f.nx * side * 2.42, 0, f.z + f.nz * side * 2.42);
    tree.rotation.y = yaw;
    scene.add(tree);
  }

  const car = makeCar();
  const cf = alleyFrame(49.0);
  car.position.set(cf.x, 0, cf.z);
  car.rotation.y = yawFromTangent(cf) + Math.PI;
  scene.add(car);

  const puddles = [];
  const puddleZs = [8.4, 15.8, 22.6, 28.6, 36.2];
  for (const pz of puddleZs) {
    const f = alleyFrame(pz);
    const rx = 0.7 + hash2(pz, 2) * 0.45;
    const rz = 0.95 + hash2(pz, 8) * 0.55;
    const puddle = makePuddleReflector(pz, rx, rz);
    puddle.rotation.x = -Math.PI / 2;
    puddle.rotation.z = hash2(pz, 4) * 1.8;
    puddle.position.set(f.x + (hash2(pz, 3) - 0.5) * 0.5, 0.012, f.z);
    puddle.name = "puddle";
    scene.add(puddle);
    puddles.push(puddle);
  }

  const manhole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.32, 0.02, 22),
    new THREE.MeshStandardMaterial({ color: 0x3a3834, roughness: 0.42, metalness: 0.58 })
  );
  const mf = alleyFrame(11.2);
  manhole.position.set(mf.x, 0.012, mf.z);
  scene.add(manhole);

  for (const [bz, side] of [
    [9.4, -1],
    [27.2, 1],
    [36.6, -1],
  ]) {
    const bike = makeBicycle();
    const f = alleyFrame(bz);
    bike.position.set(f.x + f.nx * side * 1.95, 0, f.z + f.nz * side * 1.95);
    bike.rotation.y = yawFromTangent(f) + (side < 0 ? 0.15 : -0.15);
    scene.add(bike);
  }

  const mirror = makeMirror();
  const mirF = alleyFrame(24.5);
  mirror.position.set(mirF.x + mirF.nx * 2.12, 0, mirF.z + mirF.nz * 2.12);
  mirror.rotation.y = yawFromTangent(mirF);
  scene.add(mirror);

  return { asphalt, puddles, car, poles };
}

export function createSky() {
  const uniforms = {
    uSunDir: { value: new THREE.Vector3(0.18, 0.06, 1).normalize() },
    uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uSunDir;
      uniform float uTime;
      float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
      float noise(vec3 p){
        vec3 i = floor(p); vec3 f = fract(p);
        f = f*f*(3.0-2.0*f);
        float n000 = hash(i);
        float n100 = hash(i+vec3(1,0,0));
        float n010 = hash(i+vec3(0,1,0));
        float n110 = hash(i+vec3(1,1,0));
        float n001 = hash(i+vec3(0,0,1));
        float n101 = hash(i+vec3(1,0,1));
        float n011 = hash(i+vec3(0,1,1));
        float n111 = hash(i+vec3(1,1,1));
        float nx00 = mix(n000, n100, f.x);
        float nx10 = mix(n010, n110, f.x);
        float nx01 = mix(n001, n101, f.x);
        float nx11 = mix(n011, n111, f.x);
        return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
      }
      float fbm(vec3 p){
        float v=0.0; float a=0.5;
        for(int i=0;i<5;i++){ v+=a*noise(p); p = p*2.07 + vec3(1.7, 9.2, 3.4); a*=0.5; }
        return v;
      }
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.04, 1.0);
        vec3 zenith = vec3(0.02, 0.05, 0.22);
        vec3 high = vec3(0.08, 0.14, 0.42);
        vec3 violet = vec3(0.46, 0.18, 0.52);
        vec3 pink = vec3(1.02, 0.42, 0.4);
        vec3 horizon = vec3(1.35, 0.46, 0.12);
        vec3 sky = mix(horizon, pink, smoothstep(-0.02, 0.14, h));
        sky = mix(sky, violet, smoothstep(0.1, 0.3, h));
        sky = mix(sky, high, smoothstep(0.26, 0.54, h));
        sky = mix(sky, zenith, smoothstep(0.48, 0.98, h));
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        sky += vec3(1.05, 0.38, 0.1) * pow(sunDot, 18.0) * 0.85;
        sky += vec3(0.72, 0.24, 0.07) * pow(sunDot, 3.2) * 0.28;
        vec3 p = d * 2.8 + vec3(uTime * 0.002, 0.0, 1.4);
        float warp = fbm(p * 0.85 + vec3(1.7, 0.4, 2.2));
        float clouds = fbm(p * 1.35 + warp * 1.4);
        float detail = fbm(p * 4.6 + vec3(4.0, 1.2, 0.6));
        float puff = fbm(p * 2.3 + warp * 1.1 + vec3(2.4, 0.8, 1.1));
        float mass = clouds * 0.5 + puff * 0.36 + detail * 0.14;
        float billow = smoothstep(0.42, 0.56, mass) * smoothstep(-0.02, 0.08, h);
        float edge = smoothstep(0.46, 0.54, mass) * (1.0 - smoothstep(0.6, 0.74, mass));
        float lit = smoothstep(0.16, 0.7, clouds + sunDot * 0.42 + d.y * 0.16);
        vec3 cloudLit = mix(vec3(1.22, 0.64, 0.3), vec3(0.94, 0.52, 0.58), smoothstep(0.02, 0.28, h));
        cloudLit = mix(cloudLit, vec3(0.5, 0.56, 0.74), smoothstep(0.26, 0.66, h));
        vec3 cloudDark = vec3(0.12, 0.1, 0.2);
        vec3 cloudCol = mix(cloudDark, cloudLit, lit);
        float rim = smoothstep(0.28, 0.7, detail) * lit;
        cloudCol += vec3(0.38, 0.16, 0.06) * rim;
        float shade = smoothstep(0.4, 0.74, puff) * (1.0 - lit);
        cloudCol = mix(cloudCol, cloudDark, shade * 0.7);
        float volume = smoothstep(0.38, 0.74, puff) * billow;
        cloudCol *= 0.68 + volume * 0.5;
        cloudCol += vec3(0.24, 0.11, 0.05) * edge;
        sky = mix(sky, cloudCol, billow * 0.94);
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(180, 48, 32), mat);
  mesh.name = "sky";
  return { mesh, uniforms };
}
