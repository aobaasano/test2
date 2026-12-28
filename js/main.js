import * as THREE from "three";
import { LightProbeGenerator } from "../vendor/addons/lights/LightProbeGenerator.js";
import { createAllTextures } from "./textures.js";
import { buildWorld, createSky, alleyFrame, alleyX, ALLEY_LENGTH, EYE_HEIGHT } from "./world.js";

const canvas = document.getElementById("view");
const overlay = document.getElementById("overlay");
const loading = document.getElementById("loading");
const params = new URLSearchParams(location.search);
const shotMode = params.get("shot");
let activeShot = shotMode;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: !shotMode,
  powerPreference: "high-performance",
  preserveDrawingBuffer: !!shotMode,
});
renderer.setPixelRatio(shotMode ? 1 : Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = !shotMode;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x6a4e52, 0.00105);

const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 220);
camera.position.set(alleyX(1.4), EYE_HEIGHT, 1.4);
camera.rotation.order = "YXZ";

const sky = createSky();
scene.add(sky.mesh);

const hemi = new THREE.HemisphereLight(0x9eb4d8, 0x8a7864, 1.22);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffb27a, 1.62);
sun.position.set(-14, 5.2, 28);
sun.castShadow = true;
sun.shadow.mapSize.set(shotMode ? 256 : 1024, shotMode ? 256 : 1024);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 80;
sun.shadow.camera.left = -24;
sun.shadow.camera.right = 24;
sun.shadow.camera.top = 24;
sun.shadow.camera.bottom = -24;
sun.shadow.bias = -0.00025;
scene.add(sun);
scene.add(sun.target);
sun.target.position.set(0, 0, 24);

const groundFill = new THREE.HemisphereLight(0x8aa0c4, 0x8a7a68, 0.42);
scene.add(groundFill);

const bounceWarm = new THREE.PointLight(0xffc08a, 0.85, 22, 2);
bounceWarm.position.set(0, 1.2, 18);
scene.add(bounceWarm);
if (!shotMode) {
  for (const z of [6, 14, 22, 30, 38, 46]) {
    const skyBounce = new THREE.PointLight(0x9aadd4, 0.55, 14, 2);
    skyBounce.position.set(alleyX(z), 2.4, z);
    scene.add(skyBounce);
    const warmBounce = new THREE.PointLight(0xffb070, 0.55, 11, 2);
    warmBounce.position.set(alleyX(z), 0.55, z);
    scene.add(warmBounce);
    const roadBounce = new THREE.PointLight(0xc8b8a4, 0.7, 9, 2);
    roadBounce.position.set(alleyX(z), 0.35, z);
    scene.add(roadBounce);
  }
}

const fillCool = new THREE.DirectionalLight(0x7f93c8, 0.22);
fillCool.position.set(-10, 12, -6);
scene.add(fillCool);

const skyFill = new THREE.DirectionalLight(0xb7c6ea, 0.72);
skyFill.position.set(2, 18, 20);
scene.add(skyFill);

const roadFill = new THREE.DirectionalLight(0xe0d0bc, 1.12);
roadFill.position.set(0, 14, 8);
scene.add(roadFill);

if (shotMode) window.__FAST = true;
const tex = createAllTextures(!!shotMode);
const world = buildWorld(scene, tex);

const reflectRT = new THREE.WebGLRenderTarget(shotMode ? 512 : 768, shotMode ? 512 : 768, {
  type: THREE.HalfFloatType,
  samples: 0,
});
const reflectCam = new THREE.PerspectiveCamera();
const wetOverlayMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: {
    tReflect: { value: reflectRT.texture },
    uOpacity: { value: 0.9 },
    uReflectMatrix: { value: new THREE.Matrix4() },
    uP0: { value: new THREE.Vector2() },
    uP1: { value: new THREE.Vector2() },
    uP2: { value: new THREE.Vector2() },
    uP3: { value: new THREE.Vector2() },
    uP4: { value: new THREE.Vector2() },
  },
  vertexShader: `
    uniform mat4 uReflectMatrix;
    varying vec2 vUv;
    varying vec3 vWorld;
    varying vec3 vNormal;
    varying vec4 vReflectUv;
    void main() {
      vUv = uv;
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      vNormal = normalize(mat3(modelMatrix) * normal);
      vReflectUv = uReflectMatrix * w;
      gl_Position = projectionMatrix * viewMatrix * w;
    }
  `,
  fragmentShader: `
    uniform sampler2D tReflect;
    uniform float uOpacity;
    uniform vec2 uP0;
    uniform vec2 uP1;
    uniform vec2 uP2;
    uniform vec2 uP3;
    uniform vec2 uP4;
    varying vec2 vUv;
    varying vec3 vWorld;
    varying vec3 vNormal;
    varying vec4 vReflectUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    float noise(vec2 p){
      vec2 i = floor(p); vec2 f = fract(p);
      f = f*f*(3.0-2.0*f);
      return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), f.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), f.x), f.y);
    }
    float fbm(vec2 p){
      float v=0.0; float a=0.5;
      for(int i=0;i<3;i++){ v+=a*noise(p); p = p*2.07 + vec2(1.7,9.2); a*=0.5; }
      return v;
    }
    void main() {
      vec3 V = normalize(cameraPosition - vWorld);
      float fres = pow(1.0 - max(dot(normalize(vNormal), V), 0.0), 2.2);
      float n1 = fbm(vWorld.xz * 0.31 + 1.4);
      float n2 = fbm(vWorld.xz * 0.86 + 4.8);
      float n3 = fbm(vWorld.xz * 2.15 + 9.1);
      float wet = smoothstep(0.46, 0.72, n1 * 0.55 + n2 * 0.3 + n3 * 0.15);
      float pool = 0.0;
      vec2 d0 = vWorld.xz - uP0;
      vec2 d1 = vWorld.xz - uP1;
      vec2 d2 = vWorld.xz - uP2;
      vec2 d3 = vWorld.xz - uP3;
      vec2 d4 = vWorld.xz - uP4;
      pool = max(pool, 1.0 - smoothstep(0.35, 1.25, length(d0 * vec2(1.05, 0.7)) + (fbm(vWorld.xz * 1.6 + uP0.yx) - 0.5) * 0.85));
      pool = max(pool, 1.0 - smoothstep(0.35, 1.25, length(d1 * vec2(0.9, 0.8)) + (fbm(vWorld.xz * 1.8 + uP1.yx) - 0.5) * 0.9));
      pool = max(pool, 1.0 - smoothstep(0.35, 1.25, length(d2 * vec2(1.15, 0.65)) + (fbm(vWorld.xz * 1.5 + uP2.yx) - 0.5) * 0.8));
      pool = max(pool, 1.0 - smoothstep(0.35, 1.25, length(d3 * vec2(0.85, 0.95)) + (fbm(vWorld.xz * 1.9 + uP3.yx) - 0.5) * 0.85));
      pool = max(pool, 1.0 - smoothstep(0.35, 1.25, length(d4 * vec2(1.0, 0.75)) + (fbm(vWorld.xz * 1.4 + uP4.yx) - 0.5) * 0.9));
      wet = max(wet * 0.55, pool);
      vec2 ruv = vReflectUv.xy / max(vReflectUv.w, 0.0001);
      vec3 refl = texture2D(tReflect, ruv).rgb;
      float a = clamp(wet * (0.78 + fres * 0.28) * uOpacity, 0.0, 0.92);
      gl_FragColor = vec4(refl, a);
    }
  `,
});
world.puddles.forEach((puddle, i) => {
  const key = `uP${i}`;
  if (wetOverlayMat.uniforms[key]) {
    wetOverlayMat.uniforms[key].value.set(puddle.position.x, puddle.position.z);
  }
});
const wetOverlay = world.asphalt.clone();
wetOverlay.material = wetOverlayMat;
wetOverlay.position.y = 0.004;
wetOverlay.castShadow = false;
wetOverlay.receiveShadow = false;
wetOverlay.name = "wetOverlay";
wetOverlay.visible = true;
scene.add(wetOverlay);

const hdrRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
const lumaRT = new THREE.WebGLRenderTarget(32, 32, { type: THREE.UnsignedByteType });
const bloomRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });

const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quadScene = new THREE.Scene();
const quadMat = new THREE.ShaderMaterial({
  uniforms: {
    tColor: { value: null },
    tBloom: { value: null },
    uExposure: { value: 1 },
    uTime: { value: 0 },
    uGrain: { value: 0.07 },
    uDistort: { value: 0.035 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tColor;
    uniform sampler2D tBloom;
    uniform float uExposure;
    uniform float uTime;
    uniform float uGrain;
    uniform float uDistort;
    varying vec2 vUv;
    vec3 aces(vec3 x){
      const float a=2.51; const float b=0.03; const float c=2.43; const float d=0.59; const float e=0.14;
      return clamp((x*(a*x+b))/(x*(c*x+d)+e), 0.0, 1.0);
    }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)) + uTime) * 43758.5453); }
    void main(){
      vec2 uv = vUv * 2.0 - 1.0;
      float r2 = dot(uv, uv);
      uv *= 1.0 + uDistort * r2;
      uv = uv * 0.5 + 0.5;
      vec3 col = texture2D(tColor, uv).rgb;
      vec3 bloom = texture2D(tBloom, uv).rgb;
      col += bloom * 0.22;
      col *= uExposure;
      col = aces(col);
      col = pow(max(col, vec3(0.0)), vec3(1.0/2.2));
      float g = hash(vUv * vec2(1920.0, 1080.0)) - 0.5;
      col += g * uGrain;
      float vig = smoothstep(1.25, 0.35, length(vUv - 0.5) * 1.35);
      col *= mix(0.88, 1.0, vig);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
});
quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), quadMat));

const brightMat = new THREE.ShaderMaterial({
  uniforms: { tColor: { value: null }, uThresh: { value: 2.15 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
  fragmentShader: `
    uniform sampler2D tColor; uniform float uThresh; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tColor, vUv).rgb;
      float l = dot(c, vec3(0.2126,0.7152,0.0722));
      gl_FragColor = vec4(c * smoothstep(uThresh, uThresh + 0.6, l), 1.0);
    }
  `,
});
const blurMat = new THREE.ShaderMaterial({
  uniforms: { tColor: { value: null }, uDir: { value: new THREE.Vector2(1, 0) }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`,
  fragmentShader: `
    uniform sampler2D tColor; uniform vec2 uDir; uniform vec2 uRes; varying vec2 vUv;
    void main(){
      vec2 px = uDir / uRes;
      vec3 c = texture2D(tColor, vUv).rgb * 0.227;
      c += texture2D(tColor, vUv + px * 1.384).rgb * 0.316;
      c += texture2D(tColor, vUv - px * 1.384).rgb * 0.316;
      c += texture2D(tColor, vUv + px * 3.230).rgb * 0.070;
      c += texture2D(tColor, vUv - px * 3.230).rgb * 0.070;
      gl_FragColor = vec4(c, 1.0);
    }
  `,
});
const brightScene = new THREE.Scene();
brightScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), brightMat));
const blurScene = new THREE.Scene();
blurScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMat));

const keys = new Set();
let yaw = 0;
let pitch = 0;
let locked = false;
let bobT = 0;
let exposure = 1.45;
const player = { x: alleyX(1.6), z: 1.6, speed: 0 };

const SHOTS = {
  entrance: { x: alleyX(2.2), y: EYE_HEIGHT, z: 2.2, yaw: 0.02, pitch: 0.04 },
  mid: { x: alleyX(22), y: EYE_HEIGHT, z: 22, yaw: 0.04, pitch: -0.01 },
  puddle: { x: alleyX(15.2), y: 1.05, z: 14.35, yaw: 0.03, pitch: -0.62 },
  sky: { x: alleyX(18), y: EYE_HEIGHT, z: 18, yaw: 0.08, pitch: 0.68 },
  car: { x: alleyX(45.1) - 0.18, y: EYE_HEIGHT, z: 45.1, yaw: -0.04, pitch: -0.04 },
};

function applyShot(name) {
  const s = SHOTS[name];
  if (!s) return;
  player.x = s.x;
  player.z = s.z;
  camera.position.set(s.x, s.y, s.z);
  yaw = s.yaw;
  pitch = s.pitch;
  camera.rotation.order = "YXZ";
  camera.rotation.y = yaw + Math.PI;
  camera.rotation.x = pitch;
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  hdrRT.setSize(Math.floor(w * renderer.getPixelRatio()), Math.floor(h * renderer.getPixelRatio()));
  bloomRT.setSize(Math.floor(w * 0.5), Math.floor(h * 0.5));
  reflectRT.setSize(Math.floor(w * 0.7), Math.floor(h * 0.7));
}
window.addEventListener("resize", resize);
resize();

window.addEventListener("keydown", (e) => keys.add(e.code));
window.addEventListener("keyup", (e) => keys.delete(e.code));
canvas.addEventListener("click", () => {
  if (!shotMode) canvas.requestPointerLock();
});
document.addEventListener("pointerlockchange", () => {
  locked = document.pointerLockElement === canvas;
  overlay.classList.toggle("hidden", locked);
});
document.addEventListener("mousemove", (e) => {
  if (!locked) return;
  yaw -= e.movementX * 0.0022;
  pitch -= e.movementY * 0.0022;
  pitch = Math.max(-1.35, Math.min(1.35, pitch));
});

if (shotMode) {
  overlay.classList.add("hidden");
  applyShot(shotMode);
}

function updatePlayer(dt) {
  if (shotMode) {
    applyShot(activeShot || shotMode);
    return;
  }
  const f = alleyFrame(player.z);
  let ix = 0;
  let iz = 0;
  if (keys.has("KeyW")) iz += 1;
  if (keys.has("KeyS")) iz -= 1;
  if (keys.has("KeyA")) ix -= 1;
  if (keys.has("KeyD")) ix += 1;
  const moving = ix !== 0 || iz !== 0;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const wishX = sy * iz + cy * ix;
  const wishZ = cy * iz - sy * ix;
  const len = Math.hypot(wishX, wishZ) || 1;
  const speed = keys.has("ShiftLeft") ? 3.4 : 2.15;
  if (moving) {
    player.x += (wishX / len) * speed * dt;
    player.z += (wishZ / len) * speed * dt;
    bobT += dt * (speed * 3.1);
  } else {
    bobT += dt * 1.4;
  }
  player.z = Math.max(0.7, Math.min(ALLEY_LENGTH - 2.4, player.z));
  const fr = alleyFrame(player.z);
  const relx = player.x - fr.x;
  const relz = player.z - fr.z;
  const lateral = relx * fr.nx + relz * fr.nz;
  const maxLat = 1.28;
  if (Math.abs(lateral) > maxLat) {
    const clamped = Math.sign(lateral) * maxLat;
    player.x = fr.x + fr.nx * clamped;
    player.z = fr.z + fr.nz * clamped;
  }
  const bob = moving ? Math.sin(bobT) * 0.042 : Math.sin(bobT) * 0.01;
  camera.position.set(player.x, EYE_HEIGHT + bob, player.z);
  camera.rotation.order = "YXZ";
  camera.rotation.y = yaw + Math.PI;
  camera.rotation.x = pitch;
}

const _reflPos = new THREE.Vector3();
const _reflLook = new THREE.Vector3();
const _reflTarget = new THREE.Vector3();
const _reflNormal = new THREE.Vector3(0, 1, 0);
const _reflView = new THREE.Vector3();
const _textureMatrix = new THREE.Matrix4();

function setPuddlesVisible(on) {
  let nearest = null;
  let nearestD = Infinity;
  if (activeShot && SHOTS[activeShot]) {
    const shot = SHOTS[activeShot];
    for (const puddle of world.puddles) {
      const d = Math.hypot(puddle.position.x - shot.x, puddle.position.z - shot.z);
      if (d < nearestD) {
        nearestD = d;
        nearest = puddle;
      }
    }
  }
  for (const puddle of world.puddles) {
    if (!on) {
      puddle.visible = false;
      continue;
    }
    if (shotMode) {
      puddle.visible = activeShot === "puddle" && puddle === nearest;
      continue;
    }
    puddle.visible = true;
  }
}

function updateReflection() {
  wetOverlay.visible = false;
  setPuddlesVisible(false);
  world.asphalt.visible = true;
  camera.updateMatrixWorld();

  _reflPos.setFromMatrixPosition(camera.matrixWorld);
  _reflView.set(0, 0, 0).sub(_reflPos);
  _reflView.reflect(_reflNormal).negate();
  _reflLook.set(0, 0, -1).transformDirection(camera.matrixWorld).add(_reflPos);
  _reflTarget.copy(_reflLook).negate().reflect(_reflNormal).negate();

  reflectCam.position.copy(_reflView);
  reflectCam.up.set(0, 1, 0).reflect(_reflNormal);
  reflectCam.lookAt(_reflTarget);
  reflectCam.near = camera.near;
  reflectCam.far = camera.far;
  reflectCam.updateMatrixWorld();
  reflectCam.projectionMatrix.copy(camera.projectionMatrix);

  _textureMatrix.set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0
  );
  _textureMatrix.multiply(reflectCam.projectionMatrix);
  _textureMatrix.multiply(reflectCam.matrixWorldInverse);
  wetOverlayMat.uniforms.uReflectMatrix.value.copy(_textureMatrix);

  renderer.setRenderTarget(reflectRT);
  renderer.clear();
  renderer.render(scene, reflectCam);
  renderer.setRenderTarget(null);
  wetOverlay.visible = true;
  setPuddlesVisible(true);
}

function renderBloom() {
  brightMat.uniforms.tColor.value = hdrRT.texture;
  renderer.setRenderTarget(bloomRT);
  renderer.render(brightScene, quadCam);
  const tmp = bloomRT;
  blurMat.uniforms.tColor.value = tmp.texture;
  blurMat.uniforms.uRes.value.set(bloomRT.width, bloomRT.height);
  blurMat.uniforms.uDir.value.set(1, 0);
  renderer.setRenderTarget(hdrRT); // reuse? no, don't overwrite hdr. use luma? 
}

const blurRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });

function bloomPass() {
  brightMat.uniforms.tColor.value = hdrRT.texture;
  renderer.setRenderTarget(bloomRT);
  renderer.render(brightScene, quadCam);
  blurMat.uniforms.uRes.value.set(bloomRT.width, bloomRT.height);
  blurMat.uniforms.tColor.value = bloomRT.texture;
  blurMat.uniforms.uDir.value.set(1.2, 0);
  renderer.setRenderTarget(blurRT);
  renderer.render(blurScene, quadCam);
  blurMat.uniforms.tColor.value = blurRT.texture;
  blurMat.uniforms.uDir.value.set(0, 1.2);
  renderer.setRenderTarget(bloomRT);
  renderer.render(blurScene, quadCam);
}

const lumaBuf = new Uint8Array(32 * 32 * 4);
let lumaTick = 0;
function updateExposure() {
  lumaTick++;
  if (lumaTick % 4 !== 0) return;
  renderer.setRenderTarget(lumaRT);
  quadMat.uniforms.tColor.value = hdrRT.texture;
  quadMat.uniforms.tBloom.value = bloomRT.texture;
  renderer.render(quadScene, quadCam);
  renderer.readRenderTargetPixels(lumaRT, 0, 0, 32, 32, lumaBuf);
  renderer.setRenderTarget(null);
  let sum = 0;
  for (let i = 0; i < lumaBuf.length; i += 4) {
    sum += (0.2126 * lumaBuf[i] + 0.7152 * lumaBuf[i + 1] + 0.0722 * lumaBuf[i + 2]) / 255;
  }
  const avg = sum / (32 * 32);
  const target = THREE.MathUtils.clamp(0.46 / Math.max(0.08, avg), 1.12, 1.52);
  exposure += (target - exposure) * 0.18;
}

async function setupIBL() {
  const cubeRT = new THREE.WebGLCubeRenderTarget(shotMode ? 64 : 256, { type: THREE.HalfFloatType });
  const cubeCam = new THREE.CubeCamera(0.1, 200, cubeRT);
  cubeCam.position.set(alleyX(20), 1.6, 20);
  wetOverlay.visible = false;
  setPuddlesVisible(false);
  cubeCam.update(renderer, scene);
  wetOverlay.visible = true;
  setPuddlesVisible(true);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromCubemap(cubeRT.texture);
  scene.environment = env.texture;
  scene.background = null;
  try {
    const probe = await LightProbeGenerator.fromCubeRenderTarget(renderer, cubeRT);
    probe.intensity = 0.85;
    scene.add(probe);
  } catch (err) {
    console.warn("Light probe skipped", err);
  }
  pmrem.dispose();
}

let last = performance.now();
let paused = false;
let reflectedOnce = false;
function frame(now) {
  if (paused) return;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  sky.uniforms.uTime.value = now * 0.001;
  updatePlayer(dt);
  if (!shotMode || !reflectedOnce) {
    const t0 = performance.now();
    updateReflection();
    reflectedOnce = true;
    if (shotMode) console.log("reflect", Math.round(performance.now() - t0));
  }
  const t1 = performance.now();
  renderer.setRenderTarget(hdrRT);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  if (shotMode) console.log("beauty", Math.round(performance.now() - t1));
  bloomPass();
  if (!shotMode) updateExposure();
  quadMat.uniforms.tColor.value = hdrRT.texture;
  quadMat.uniforms.tBloom.value = bloomRT.texture;
  quadMat.uniforms.uExposure.value = exposure * renderer.toneMappingExposure;
  quadMat.uniforms.uTime.value = now * 0.001;
  renderer.setRenderTarget(null);
  renderer.render(quadScene, quadCam);
  if (shotMode) {
    paused = true;
    window.__FRAME_DONE = true;
    return;
  }
  requestAnimationFrame(frame);
}

window.__ALLEY_READY = false;
window.__pause = () => {
  paused = true;
};
window.__resume = () => {
  paused = false;
  reflectedOnce = false;
  window.__FRAME_DONE = false;
  last = performance.now();
  requestAnimationFrame(frame);
};
window.__setShot = (name) => {
  activeShot = name;
  applyShot(name);
};
window.__SHOTS = Object.keys(SHOTS);
window.__walk = (dx, dz) => {
  player.x += dx;
  player.z += dz;
  camera.position.set(player.x, EYE_HEIGHT, player.z);
};
window.__tick = (dt) => updatePlayer(dt);
window.__pose = () => ({ x: player.x, y: camera.position.y, z: player.z, yaw, pitch });

setupIBL().then(() => {
  loading.classList.add("done");
  window.__ALLEY_READY = true;
  last = performance.now();
  if (!shotMode) requestAnimationFrame(frame);
});

window.addEventListener("load", () => {
  blurRT.setSize(Math.floor(window.innerWidth * 0.5), Math.floor(window.innerHeight * 0.5));
});
resize();
blurRT.setSize(Math.floor(window.innerWidth * 0.5), Math.floor(window.innerHeight * 0.5));
