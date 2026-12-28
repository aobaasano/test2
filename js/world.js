import * as THREE from "three";
import { Reflector } from "../vendor/addons/objects/Reflector.js";
import { hash2, fbm } from "./noise.js";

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
  const txx = tx / len;
  const tzz = tz / len;
  return { x, z, tx: txx, tz: tzz, nx: tzz, nz: -txx };
}

function matStd(maps, extras = {}) {
  return new THREE.MeshStandardMaterial({
    map: maps.map,
    roughnessMap: maps.roughnessMap,
    normalMap: maps.normalMap,
    roughness: extras.roughness ?? 1,
    metalness: extras.metalness ?? 0.02,
    envMapIntensity: extras.envMapIntensity ?? 0.85,
    color: extras.color ?? 0xffffff,
    ...extras.more,
  });
}

function addMesh(parent, geo, mat, pos, rot, scale, cast = true, receive = true) {
  const m = new THREE.Mesh(geo, mat);
  if (pos) m.position.set(pos[0], pos[1], pos[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  if (scale) m.scale.set(scale[0], scale[1], scale[2]);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

function yawFromTangent(frame) {
  return Math.atan2(frame.tx, frame.tz);
}

function placeOnAlley(group, z, side, dist) {
  const f = alleyFrame(z);
  group.position.set(f.x + f.nx * side * dist, 0, f.z + f.nz * side * dist);
  group.rotation.y = yawFromTangent(f);
  return f;
}

function makeWindow(w, h, lit, warm) {
  const g = new THREE.Group();
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.08, h + 0.08, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x2c2118, roughness: 0.72 })
  );
  const glassMat = new THREE.MeshStandardMaterial({
    color: lit ? warm : 0x1a2430,
    emissive: lit ? warm : 0x05070a,
    emissiveIntensity: lit ? 1.15 : 0.04,
    roughness: 0.1,
    metalness: 0.08,
    envMapIntensity: 1.35,
  });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassMat);
  glass.position.z = 0.035;
  g.add(frame, glass);
  const barMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.7 });
  const cols = Math.max(2, Math.round(w / 0.18));
  const rows = Math.max(2, Math.round(h / 0.22));
  for (let i = 1; i < cols; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.018, h, 0.02), barMat);
    bar.position.set(-w / 2 + (i / cols) * w, 0, 0.048);
    g.add(bar);
  }
  for (let i = 1; i < rows; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.016, 0.02), barMat);
    bar.position.set(0, -h / 2 + (i / rows) * h, 0.048);
    g.add(bar);
  }
  if (lit) {
    const light = new THREE.PointLight(warm, 1.35, 6.2, 2);
    light.position.set(0, 0, 0.45);
    g.add(light);
  }
  return g;
}

function makeDoor(woodMat) {
  const g = new THREE.Group();
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.95, 0.06), woodMat);
  door.position.y = 0.98;
  door.castShadow = true;
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.08, 0.02),
    new THREE.MeshStandardMaterial({ color: 0xc9b48a, roughness: 0.4, metalness: 0.4 })
  );
  plate.position.set(0.28, 1.35, 0.04);
  g.add(door, plate);
  return g;
}

function makeAC() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.78, 0.54, 0.28),
    new THREE.MeshStandardMaterial({ color: 0xcfc8bb, roughness: 0.55, metalness: 0.15 })
  );
  body.position.y = 0.32;
  body.castShadow = true;
  body.receiveShadow = true;
  const grill = new THREE.Mesh(
    new THREE.CircleGeometry(0.16, 16),
    new THREE.MeshStandardMaterial({ color: 0x6d675e, roughness: 0.4, metalness: 0.3 })
  );
  grill.position.set(0, 0.33, 0.145);
  const slats = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.28, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x8a847a, roughness: 0.5, metalness: 0.25 })
  );
  slats.position.set(0, 0.33, 0.15);
  const feet = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.08, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x4a453e, roughness: 0.8 })
  );
  feet.position.y = 0.04;
  g.add(body, grill, slats, feet);
  return g;
}

function makeMeter() {
  const g = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.32, 0.12),
    new THREE.MeshStandardMaterial({ color: 0xd8d2c6, roughness: 0.55, metalness: 0.12 })
  );
  box.position.y = 1.45;
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.12, 0.1),
    new THREE.MeshStandardMaterial({ color: 0x1c2420, roughness: 0.2, metalness: 0.2 })
  );
  glass.position.set(0, 1.5, 0.062);
  g.add(box, glass);
  return g;
}

function makePot(foliageMat, seed) {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.1, 0.2, 10),
    new THREE.MeshStandardMaterial({ color: 0x8a4a32, roughness: 0.78 })
  );
  pot.position.y = 0.1;
  pot.castShadow = true;
  const plant = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16 + hash2(seed, 1) * 0.08, 1), foliageMat);
  plant.position.y = 0.32;
  plant.scale.set(1.05, 0.78, 0.95);
  plant.rotation.y = hash2(seed, 2) * 3.0;
  plant.castShadow = true;
  g.add(pot, plant);
  return g;
}

function makeGutter(len, metalMat) {
  const g = new THREE.Group();
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, len, 8, 1, false, 0, Math.PI), metalMat);
  tube.rotation.z = Math.PI / 2;
  tube.rotation.y = Math.PI / 2;
  g.add(tube);
  return g;
}

function makeDownspout(h, metalMat) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, h, 8), metalMat);
  m.position.y = h / 2;
  m.castShadow = true;
  return m;
}

function makeHouse(tex, rng, style) {
  const g = new THREE.Group();
  const width = 4.6 + rng() * 1.5;
  const depth = 6.2 + rng() * 1.4;
  const wallH = 5.35 + rng() * 0.25;
  const wallMaps = style === "wood" ? tex.wood : style === "warm" ? tex.mortarWarm : tex.mortar;
  const wallMat = matStd(wallMaps, { roughness: 0.9, envMapIntensity: 0.55 });
  const woodMat = matStd(tex.wood, { roughness: 0.82 });
  const roofMat = matStd(tex.kawara, { roughness: 0.34, metalness: 0.16, envMapIntensity: 1.4, color: 0x6e7680 });
  const metalMat = new THREE.MeshStandardMaterial({
    map: tex.metal.map,
    color: 0x6a6560,
    roughness: 0.38,
    metalness: 0.65,
  });
  const foundMat = matStd(tex.concrete, { roughness: 0.88, color: 0xb0aaa0 });

  const foundation = addMesh(g, new THREE.BoxGeometry(width + 0.08, 0.28, depth + 0.08), foundMat, [0, 0.14, 0]);
  foundation.receiveShadow = true;

  const walls = addMesh(g, new THREE.BoxGeometry(width, wallH, depth), wallMat, [0, 0.28 + wallH / 2, 0]);
  walls.receiveShadow = true;

  if (style !== "wood") {
    const skirt = addMesh(g, new THREE.BoxGeometry(width + 0.02, 1.15, 0.04), woodMat, [0, 0.28 + 0.58, depth / 2 + 0.02]);
    skirt.receiveShadow = true;
  }

  const eave = 0.55;
  const roofH = 1.55;
  const roofW = width + eave * 2;
  const roofD = depth + eave * 2;
  const roofGeo = new THREE.BufferGeometry();
  const hw = roofW / 2;
  const hd = roofD / 2;
  const y0 = 0.28 + wallH - 0.02;
  const y1 = y0 + roofH;
  const verts = new Float32Array([
    -hw, y0, hd, hw, y0, hd, 0, y1, hd,
    hw, y0, -hd, -hw, y0, -hd, 0, y1, -hd,
    -hw, y0, hd, 0, y1, hd, 0, y1, -hd,
    -hw, y0, hd, 0, y1, -hd, -hw, y0, -hd,
    hw, y0, hd, hw, y0, -hd, 0, y1, -hd,
    hw, y0, hd, 0, y1, -hd, 0, y1, hd,
  ]);
  const uvs = new Float32Array([
    0, 0, 1, 0, 0.5, 1,
    0, 0, 1, 0, 0.5, 1,
    0, 0, 1, 0, 1, 1,
    0, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1,
    0, 0, 0, 1, 1, 1,
  ]);
  roofGeo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
  roofGeo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  roofGeo.computeVertexNormals();
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  const ridge = addMesh(
    g,
    new THREE.CylinderGeometry(0.09, 0.09, roofD + 0.1, 8),
    roofMat,
    [0, y1 + 0.04, 0],
    [Math.PI / 2, 0, 0]
  );
  ridge.castShadow = true;

  const capCount = Math.round(width / 0.28);
  for (let i = 0; i < capCount; i++) {
    const x = -width / 2 + 0.16 + i * ((width - 0.2) / Math.max(1, capCount - 1));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 10), roofMat);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(x, y0 + 0.02, depth / 2 + eave - 0.02);
    cap.castShadow = true;
    g.add(cap);
  }

  const fascia = addMesh(
    g,
    new THREE.BoxGeometry(width + eave * 1.6, 0.12, 0.08),
    woodMat,
    [0, y0 - 0.02, depth / 2 + eave - 0.08]
  );

  const gutter = makeGutter(width + 0.4, metalMat);
  gutter.position.set(0, y0 - 0.08, depth / 2 + eave + 0.02);
  g.add(gutter);
  const spout = makeDownspout(y0 - 0.05, metalMat);
  spout.position.set(width / 2 - 0.18, 0, depth / 2 + 0.08);
  g.add(spout);

  const door = makeDoor(woodMat);
  door.position.set(-width * 0.18, 0.28, depth / 2 + 0.04);
  g.add(door);

  const warm = rng() > 0.35 ? 0xffc27a : 0xffe0b0;
  const lit1 = rng() > 0.28;
  const lit2 = rng() > 0.4;
  const w1 = makeWindow(0.85, 0.95, lit1, warm);
  w1.position.set(width * 0.22, 1.55, depth / 2 + 0.04);
  g.add(w1);
  const w2 = makeWindow(0.7, 0.72, lit2, warm);
  w2.position.set(-width * 0.22, 3.85, depth / 2 + 0.04);
  g.add(w2);
  const w3 = makeWindow(0.7, 0.72, rng() > 0.5, warm);
  w3.position.set(width * 0.22, 3.85, depth / 2 + 0.04);
  g.add(w3);

  if (rng() > 0.28) {
    const ac = makeAC();
    ac.position.set(width * 0.28, 0.28, depth / 2 + 0.42);
    g.add(ac);
  }

  const meter = makeMeter();
  meter.position.set(width * 0.42, 0.28, depth / 2 + 0.05);
  g.add(meter);

  const step = addMesh(
    g,
    new THREE.BoxGeometry(1.15, 0.12, 0.42),
    foundMat,
    [-width * 0.18, 0.34, depth / 2 + 0.22]
  );
  step.receiveShadow = true;

  const foliageMat = new THREE.MeshStandardMaterial({
    map: tex.foliage.map,
    roughness: 0.85,
    color: 0x9fbf78,
  });
  const pots = 1 + Math.floor(rng() * 3);
  for (let i = 0; i < pots; i++) {
    const pot = makePot(foliageMat, rng() * 20);
    pot.position.set(-width * 0.38 + i * 0.32, 0.28, depth / 2 + 0.38);
    g.add(pot);
  }

  if (rng() > 0.45) {
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 1), foliageMat);
    bush.position.set(width * 0.4, 0.55, depth / 2 + 0.55);
    bush.scale.set(1.15, 0.78, 0.95);
    bush.castShadow = true;
    g.add(bush);
  }

  g.userData = { width, depth, wallH };
  return g;
}

function makeFence(tex, kind, length) {
  const g = new THREE.Group();
  if (kind === "block") {
    const mat = matStd(tex.block, { roughness: 0.9 });
    const wall = addMesh(g, new THREE.BoxGeometry(0.16, 1.35, length), mat, [0, 0.68, 0]);
    wall.receiveShadow = true;
    const cap = addMesh(g, new THREE.BoxGeometry(0.22, 0.08, length + 0.04), mat, [0, 1.38, 0]);
  } else {
    const mat = matStd(tex.woodLight, { roughness: 0.8 });
    const posts = Math.max(2, Math.round(length / 1.1));
    for (let i = 0; i < posts; i++) {
      const z = -length / 2 + (i / (posts - 1)) * length;
      addMesh(g, new THREE.BoxGeometry(0.08, 1.45, 0.08), mat, [0, 0.72, z]);
    }
    addMesh(g, new THREE.BoxGeometry(0.04, 0.08, length), mat, [0, 1.28, 0]);
    addMesh(g, new THREE.BoxGeometry(0.04, 0.08, length), mat, [0, 0.55, 0]);
    const boards = Math.round(length / 0.16);
    for (let i = 0; i < boards; i++) {
      const z = -length / 2 + 0.08 + i * 0.16;
      addMesh(g, new THREE.BoxGeometry(0.03, 1.15, 0.13), mat, [0.03, 0.85, z]);
    }
  }
  return g;
}

function makeGatePillar(tex, number) {
  const g = new THREE.Group();
  const mat = matStd(tex.concrete, { roughness: 0.86 });
  addMesh(g, new THREE.BoxGeometry(0.32, 1.55, 0.32), mat, [0, 0.78, 0]);
  addMesh(g, new THREE.BoxGeometry(0.38, 0.08, 0.38), mat, [0, 1.58, 0]);
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#d8c7a4";
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = "#2a241c";
  ctx.font = "bold 36px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(String(number), 64, 44);
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 0.09),
    new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(canvas), roughness: 0.5 })
  );
  plate.position.set(0.17, 1.15, 0);
  plate.rotation.y = Math.PI / 2;
  g.add(plate);
  return g;
}

function makePole(tex) {
  const g = new THREE.Group();
  const conc = matStd(tex.concrete, { roughness: 0.84 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 11.2, 12), conc);
  pole.position.y = 5.6;
  pole.castShadow = true;
  pole.receiveShadow = true;
  g.add(pole);

  const metal = new THREE.MeshStandardMaterial({ color: 0x4a4742, roughness: 0.45, metalness: 0.55 });
  for (let i = 0; i < 3; i++) {
    const y = 8.4 + i * 0.7;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.08), metal);
    arm.position.y = y;
    g.add(arm);
    for (const x of [-0.7, -0.25, 0.25, 0.7]) {
      const ins = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.05, 0.12, 8),
        new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.35 })
      );
      ins.position.set(x, y + 0.1, 0);
      g.add(ins);
    }
  }

  const trans = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 0.55, 12),
    new THREE.MeshStandardMaterial({ color: 0x6a675f, roughness: 0.5, metalness: 0.4 })
  );
  trans.position.set(0.28, 7.5, 0);
  trans.castShadow = true;
  const trans2 = trans.clone();
  trans2.position.set(-0.26, 7.15, 0.08);
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.38, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x5a5852, roughness: 0.55, metalness: 0.35 })
  );
  box.position.set(0.22, 6.4, 0);
  g.add(trans, trans2, box);

  g.userData.attachY = [8.5, 9.2, 9.9];
  return g;
}

function makeLamp() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x3a332c, roughness: 0.5, metalness: 0.4 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.6, 8), metal);
  pole.position.y = 1.8;
  pole.castShadow = true;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 12, 10),
    new THREE.MeshStandardMaterial({
      color: 0xffd7a0,
      emissive: 0xffb15a,
      emissiveIntensity: 3.4,
      roughness: 0.3,
    })
  );
  head.position.set(0.18, 3.55, 0);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.05), metal);
  arm.position.set(0.1, 3.52, 0);
  const light = new THREE.PointLight(0xffb15a, 4.2, 11, 2);
  light.position.copy(head.position);
  light.castShadow = true;
  light.shadow.mapSize.set(512, 512);
  g.add(pole, arm, head, light);
  g.userData.light = light;
  return g;
}

function makeTree(tex, pine, rng) {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: pine ? 0x4a3424 : 0x5a4030, roughness: 0.9 });
  const h = pine ? 7.5 + rng() * 2 : 6.2 + rng() * 1.8;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, h, 8), trunkMat);
  trunk.position.y = h / 2;
  trunk.castShadow = true;
  g.add(trunk);
  const leafMat = new THREE.MeshStandardMaterial({
    map: pine ? tex.pine.map : tex.foliage.map,
    roughness: 0.9,
    color: pine ? 0x3d5534 : 0x4a6236,
  });
  const clumps = pine ? 14 : 12;
  for (let i = 0; i < clumps; i++) {
    const s = pine ? 0.55 + rng() * 0.55 : 0.7 + rng() * 0.7;
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), leafMat);
    const spread = pine ? 1.35 : 1.9;
    mesh.position.set((rng() - 0.5) * spread, h * (0.48 + rng() * 0.48), (rng() - 0.5) * spread);
    mesh.scale.set(1.05 + rng() * 0.35, pine ? 0.42 + rng() * 0.18 : 0.62 + rng() * 0.22, 1.0 + rng() * 0.3);
    mesh.rotation.set(rng() * 0.6, rng() * 3.1, rng() * 0.5);
    mesh.castShadow = true;
    g.add(mesh);
  }
  return g;
}

function makeCar() {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({
    color: 0x1a1c22,
    metalness: 0.7,
    roughness: 0.28,
    clearcoat: 0.7,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.3,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.48, 4.15), paint);
  body.position.y = 0.5;
  body.castShadow = true;
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.16, 1.15), paint);
  hood.position.set(0, 0.78, 1.35);
  hood.rotation.x = -0.08;
  hood.castShadow = true;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.52, 1.85), paint);
  cabin.position.set(0, 1.02, -0.22);
  cabin.castShadow = true;
  const bumper = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 0.18, 0.16),
    new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.45, metalness: 0.35 })
  );
  bumper.position.set(0, 0.34, 2.1);
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(1.38, 0.4, 1.7),
    new THREE.MeshPhysicalMaterial({
      color: 0x6a8494,
      metalness: 0.15,
      roughness: 0.06,
      transmission: 0.28,
      transparent: true,
      opacity: 0.62,
    })
  );
  glass.position.set(0, 1.04, -0.18);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.7 });
  const wheels = [];
  for (const [x, z] of [
    [-0.78, 1.25],
    [0.78, 1.25],
    [-0.78, -1.3],
    [0.78, -1.3],
  ]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 14), wheelMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(x, 0.3, z);
    w.castShadow = true;
    wheels.push(w);
  }
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff2d2,
    emissive: 0xffe6b0,
    emissiveIntensity: 5.2,
    roughness: 0.18,
  });
  const hlL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), lampMat);
  const hlR = hlL.clone();
  hlL.scale.set(1.35, 0.7, 0.45);
  hlR.scale.set(1.35, 0.7, 0.45);
  hlL.position.set(-0.52, 0.58, 2.08);
  hlR.position.set(0.52, 0.58, 2.08);

  const spotL = new THREE.SpotLight(0xfff1d0, 18, 28, 0.42, 0.45, 1.4);
  const spotR = spotL.clone();
  spotL.position.set(-0.52, 0.58, 2.1);
  spotR.position.set(0.52, 0.58, 2.1);
  const tgtL = new THREE.Object3D();
  const tgtR = new THREE.Object3D();
  tgtL.position.set(-0.4, 0.2, 12);
  tgtR.position.set(0.4, 0.2, 12);
  g.add(tgtL, tgtR);
  spotL.target = tgtL;
  spotR.target = tgtR;
  spotL.castShadow = true;
  spotR.castShadow = true;

  const bounce = new THREE.PointLight(0xffe2b0, 2.4, 10, 2);
  bounce.position.set(0, 0.4, 3.2);

  const mirrorL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.16), paint);
  const mirrorR = mirrorL.clone();
  mirrorL.position.set(-0.88, 0.92, 0.55);
  mirrorR.position.set(0.88, 0.92, 0.55);
  g.add(body, hood, cabin, bumper, glass, hlL, hlR, spotL, spotR, bounce, mirrorL, mirrorR, ...wheels);
  return g;
}

function addWire(scene, a, b, sag, mat) {
  const mid = a.clone().add(b).multiplyScalar(0.5);
  mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  const geo = new THREE.TubeGeometry(curve, 20, 0.012, 5, false);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = false;
  scene.add(mesh);
  return mesh;
}

function buildGround(tex) {
  const segs = 180;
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
    uvs.push(0, i / segs, 1, i / segs);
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
    map: tex.asphalt.map,
    roughnessMap: tex.asphalt.roughnessMap,
    normalMap: tex.asphalt.normalMap,
    roughness: 0.58,
    metalness: 0.04,
    envMapIntensity: 1.55,
    color: 0xffffff,
    clearcoat: 0.72,
    clearcoatRoughness: 0.16,
  });
  mat.normalScale = new THREE.Vector2(1.05, 1.05);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = "asphalt";
  return mesh;
}

function buildGutters(tex) {
  const group = new THREE.Group();
  const mat = matStd(tex.concrete, { roughness: 0.7, color: 0x8e8980, envMapIntensity: 1.1 });
  const segs = 120;
  for (const side of [-1, 1]) {
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let i = 0; i <= segs; i++) {
      const z = (i / segs) * ALLEY_LENGTH;
      const f = alleyFrame(z);
      const inner = 1.72;
      const outer = 2.08;
      const y0 = -0.08;
      const y1 = 0.02;
      const ix = f.x + f.nx * side * inner;
      const iz = f.z + f.nz * side * inner;
      const ox = f.x + f.nx * side * outer;
      const oz = f.z + f.nz * side * outer;
      positions.push(ix, y1, iz, ox, y0, oz, ox, y1, oz);
      uvs.push(0, i / segs, 0.5, i / segs, 1, i / segs);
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

    const grateMat = new THREE.MeshStandardMaterial({
      color: 0x3a3834,
      roughness: 0.42,
      metalness: 0.62,
    });
    for (let z = 1.4; z < ALLEY_LENGTH - 1; z += 2.4) {
      const f = alleyFrame(z);
      const grate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.018, 0.72), grateMat);
      grate.position.set(f.x + f.nx * side * 1.9, 0.012, f.z + f.nz * side * 1.9);
      grate.rotation.y = yawFromTangent(f);
      grate.receiveShadow = true;
      group.add(grate);
    }
  }
  return group;
}

function makeBicycle() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.4, metalness: 0.55 });
  const tire = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.8 });
  for (const z of [-0.42, 0.42]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.025, 8, 16), tire);
    wheel.position.set(0, 0.28, z);
    wheel.rotation.y = Math.PI / 2;
    g.add(wheel);
  }
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.78), metal);
  frame.position.set(0, 0.48, 0);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.18), metal);
  seat.position.set(0, 0.72, -0.18);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.03), metal);
  bar.position.set(0, 0.78, 0.32);
  g.add(frame, seat, bar);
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
    new THREE.SphereGeometry(0.28, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({
      color: 0xc5d0d8,
      roughness: 0.08,
      metalness: 0.85,
      envMapIntensity: 1.6,
    })
  );
  disc.position.set(0, 2.28, 0.08);
  disc.rotation.x = 0.35;
  g.add(pole, disc);
  return g;
}

function buildSurroundGround(tex) {
  const mat = new THREE.MeshStandardMaterial({
    map: tex.asphalt.map,
    color: 0x6a6660,
    roughness: 0.92,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(80, 90), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, -0.03, ALLEY_LENGTH / 2);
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

  const lots = [];
  let z = 1.2;
  let houseIndex = 0;
  while (z < ALLEY_LENGTH - 3) {
    let lotAdvance = 5.4;
    for (const side of [-1, 1]) {
      const style = rng() > 0.55 ? "wood" : rng() > 0.5 ? "warm" : "mortar";
      const house = makeHouse(tex, rng, style);
      const setback = 2.22 + rng() * 0.35;
      const mid = z + house.userData.width * 0.5;
      const f = alleyFrame(mid);
      const dist = setback + house.userData.depth / 2;
      house.position.set(f.x + f.nx * side * dist, 0, f.z + f.nz * side * dist);
      house.rotation.y = Math.atan2(-side * f.nx, -side * f.nz);
      scene.add(house);
      lots.push({ z: mid, side, house });

      if (rng() > 0.4) {
        const fence = makeFence(tex, rng() > 0.5 ? "block" : "wood", 1.6 + rng() * 1.2);
        const ff = alleyFrame(z + 0.4);
        const fd = 2.12;
        fence.position.set(ff.x + ff.nx * side * fd, 0, ff.z + ff.nz * side * fd);
        fence.rotation.y = yawFromTangent(ff);
        scene.add(fence);
      }

      if (rng() > 0.55) {
        const pillar = makeGatePillar(tex, 10 + houseIndex);
        const pf = alleyFrame(mid - 1.4);
        pillar.position.set(pf.x + pf.nx * side * 2.15, 0, pf.z + pf.nz * side * 2.15);
        pillar.rotation.y = yawFromTangent(pf);
        scene.add(pillar);
      }
      houseIndex++;
      lotAdvance = Math.max(lotAdvance, house.userData.width + 0.18);
    }
    z += lotAdvance;
  }

  const poleZs = [5.5, 17.5, 29.5, 41.5, 51];
  const poles = [];
  poleZs.forEach((pz, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const pole = makePole(tex);
    const f = alleyFrame(pz);
    pole.position.set(f.x + f.nx * side * 2.18, 0, f.z + f.nz * side * 2.18);
    pole.rotation.y = yawFromTangent(f);
    scene.add(pole);
    poles.push(pole);
  });

  const wireMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.55, metalness: 0.3 });
  for (let i = 0; i < poles.length - 1; i++) {
    const a = poles[i];
    const b = poles[i + 1];
    for (const y of [8.55, 9.25, 9.95]) {
      for (const ox of [-0.7, -0.25, 0.25, 0.7]) {
        const pa = new THREE.Vector3(ox, y, 0).applyEuler(a.rotation).add(a.position);
        const pb = new THREE.Vector3(ox, y, 0).applyEuler(b.rotation).add(b.position);
        addWire(scene, pa, pb, 0.35 + Math.abs(ox) * 0.08, wireMat);
      }
    }
    const pa = new THREE.Vector3(0.1, 10.4, 0).applyEuler(a.rotation).add(a.position);
    const pb = new THREE.Vector3(-0.1, 10.4, 0).applyEuler(b.rotation).add(b.position);
    addWire(scene, pa, pb, 0.55, wireMat);
  }

  for (const lot of lots) {
    if (hash2(lot.z, lot.side) > 0.45) {
      const house = lot.house;
      const start = new THREE.Vector3(0.4, 4.6, house.userData.depth / 2).applyEuler(house.rotation).add(house.position);
      const pole = poles.reduce((best, p) =>
        p.position.distanceTo(house.position) < best.position.distanceTo(house.position) ? p : best
      );
      const end = new THREE.Vector3(0, 8.3, 0).add(pole.position);
      addWire(scene, start, end, 0.4, wireMat);
    }
  }

  [8.5, 21, 34, 46].forEach((lz, i) => {
    const lamp = makeLamp();
    const side = i % 2 === 0 ? -1 : 1;
    const f = alleyFrame(lz);
    lamp.position.set(f.x + f.nx * side * 2.05, 0, f.z + f.nz * side * 2.05);
    lamp.rotation.y = yawFromTangent(f) + (side < 0 ? Math.PI : 0);
    scene.add(lamp);
  });

  const treeSpots = [
    [6, -1, true],
    [12, 1, false],
    [19, -1, false],
    [25, 1, true],
    [33, -1, true],
    [38, 1, false],
    [44, -1, false],
    [49, 1, true],
  ];
  for (const [tz, side, pine] of treeSpots) {
    const tree = makeTree(tex, pine, rng);
    const f = alleyFrame(tz);
    tree.position.set(f.x + f.nx * side * 3.55, 0, f.z + f.nz * side * 3.55);
    scene.add(tree);
  }

  const car = makeCar();
  const cf = alleyFrame(49.2);
  car.position.set(cf.x, 0, cf.z);
  car.rotation.y = yawFromTangent(cf) + Math.PI;
  scene.add(car);

  const puddles = [];
  const puddleZs = [7.4, 15.8, 31.2];
  for (const pz of puddleZs) {
    const f = alleyFrame(pz);
    const radius = 0.78 + hash2(pz, 2) * 0.38;
    const puddle = new Reflector(new THREE.CircleGeometry(radius, 32), {
      clipBias: 0.003,
      textureWidth: 512,
      textureHeight: 512,
      color: 0x8b97a6,
      multisample: 0,
    });
    puddle.rotation.x = -Math.PI / 2;
    puddle.rotation.z = hash2(pz, 4) * 1.4;
    puddle.scale.set(1.18 + hash2(pz, 5) * 0.22, 1, 0.78 + hash2(pz, 6) * 0.16);
    puddle.position.set(f.x + (hash2(pz, 3) - 0.5) * 0.55, 0.014, f.z);
    puddle.name = "puddle";
    scene.add(puddle);
    puddles.push(puddle);
  }

  const manhole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.32, 0.02, 20),
    new THREE.MeshStandardMaterial({ color: 0x3a3834, roughness: 0.45, metalness: 0.55 })
  );
  const mf = alleyFrame(11.2);
  manhole.position.set(mf.x, 0.012, mf.z);
  scene.add(manhole);

  const bikeSpots = [
    [9.2, -1],
    [27.4, 1],
    [36.8, -1],
  ];
  for (const [bz, side] of bikeSpots) {
    const bike = makeBicycle();
    const f = alleyFrame(bz);
    bike.position.set(f.x + f.nx * side * 1.95, 0, f.z + f.nz * side * 1.95);
    bike.rotation.y = yawFromTangent(f) + (side < 0 ? 0.2 : -0.2);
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
    uSunDir: { value: new THREE.Vector3(0.15, 0.08, 1).normalize() },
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
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p); vec2 f = fract(p);
        f = f*f*(3.0-2.0*f);
        float a = hash(i);
        float b = hash(i+vec2(1,0));
        float c = hash(i+vec2(0,1));
        float d = hash(i+vec2(1,1));
        return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
      }
      float fbm(vec2 p){
        float v=0.0; float a=0.5;
        for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.07; a*=0.5; }
        return v;
      }
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.05, 1.0);
        vec3 zenith = vec3(0.04, 0.07, 0.22);
        vec3 mid = vec3(0.34, 0.16, 0.38);
        vec3 horizon = vec3(0.78, 0.34, 0.16);
        vec3 dusk = mix(horizon, mid, smoothstep(-0.02, 0.26, h));
        vec3 sky = mix(dusk, zenith, smoothstep(0.18, 0.82, h));
        float sun = pow(max(dot(d, normalize(uSunDir)), 0.0), 28.0);
        sky += vec3(0.85, 0.38, 0.16) * sun * 1.15;
        sky += vec3(0.72, 0.24, 0.12) * pow(max(dot(d, normalize(uSunDir)), 0.0), 3.4) * 0.28;
        vec2 cuv = d.xz / max(0.12, d.y + 0.28);
        float clouds = fbm(cuv * 1.45 + vec2(uTime * 0.003, 0.0));
        float detail = fbm(cuv * 3.4 + 8.0);
        float billow = smoothstep(0.38, 0.7, clouds + detail * 0.18) * smoothstep(0.0, 0.28, h);
        vec3 cloudLit = mix(vec3(0.78, 0.42, 0.34), vec3(0.48, 0.34, 0.55), h);
        vec3 cloudDark = vec3(0.18, 0.14, 0.26);
        vec3 cloudCol = mix(cloudDark, cloudLit, smoothstep(0.36, 0.78, clouds + d.y * 0.22));
        sky = mix(sky, cloudCol, billow * 0.88);
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(180, 48, 32), mat);
  mesh.name = "sky";
  return { mesh, uniforms };
}
