import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { G } from './core/globals.js';
import { Environment } from './core/env.js';
import { makeRT, disposeRT } from './core/gfx.js';
import { makeDetailTexture } from './core/textures.js';
import { buildWorld } from './world/heightfield.js';
import { Terrain } from './world/terrain.js';
import { SkySystem } from './world/sky.js';
import { WaterSystem } from './world/water.js';
import { buildVegetation } from './world/vegetation.js';
import { buildProps } from './world/props.js';
import { buildLife } from './world/life.js';
import { buildRocks } from './world/rocks.js';
import { buildGrass } from './world/grass.js';
import { CameraRig } from './core/controls.js';
import { PostPipeline } from './core/post.js';
import { AmbientAudio } from './core/audio.js';
import { buildPOIs } from './pois.js';
import { UI } from './ui.js';
import { Player } from './player.js';
import { Quality } from './core/quality.js';
import { START } from './layout.js';
import * as layout from './layout.js';

const BG = /[?&](once|bg)/.test(location.search);
const nextFrame = () => new Promise((r) => {
  let done = false;
  const go = () => { if (done) return; done = true; r(); };
  requestAnimationFrame(go);
  if (BG) setTimeout(go, 150);
});

async function main() {
  const canvas = document.getElementById('view');
  const loadFill = document.getElementById('load-fill');
  const loadText = document.getElementById('load-text');
  const setStatus = (txt, p) => {
    if (loadText) loadText.textContent = txt;
    if (loadFill && p != null) loadFill.style.width = `${Math.round(p * 100)}%`;
  };

  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: false, alpha: false, depth: true, stencil: false,
    powerPreference: 'high-performance', reversedDepthBuffer: true,
  });
  console.log('[gfx] reversedDepth =', renderer.capabilities.reversedDepthBuffer);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NoToneMapping;

  setStatus('正在准备画布…', 0.04);
  await nextFrame();

  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const detailTex = makeDetailTexture(512, aniso);
  setStatus('正在塑造山川与湖泊…', 0.1);
  await nextFrame();

  const world = await buildWorld(renderer, setStatus);
  setStatus('正在唤醒风与光…', 0.72);
  await nextFrame();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.3, 20000);
  camera.rotation.order = 'YXZ';

  const env = new Environment();
  env.update(0.016);

  const sun = new SunLight(0xffffff, 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = 1100;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.7;
  sun.shadow.radius = 1.5;
  sun.layers.enable(1);
  sun.layers.enable(2);
  scene.add(sun);

  const terrain = new Terrain(world, detailTex);
  terrain.mesh.layers.enable(2);
  scene.add(terrain.mesh);

  const sky = new SkySystem(renderer);
  const water = new WaterSystem(world, detailTex);
  scene.add(water.mesh);

  setStatus('正在种下森林与原野…', 0.8);
  await nextFrame();
  const props = buildProps(world);
  scene.add(props.group);
  const veg = buildVegetation(world, { blockers: props.blockers });
  scene.add(veg.group);
  const rocks = buildRocks(world);
  scene.add(rocks.group);
  const grass = buildGrass(world, detailTex);
  scene.add(grass.group);
  const life = buildLife(world);
  scene.add(life.group);
  console.log('[world] veg', veg.stats);

  const player = new Player({ world, veg, props });
  scene.add(player.group);
  const rig = new CameraRig(camera, canvas, world);
  rig.player = player;
  rig.pos.set(START.x, world.heightAt(START.x, START.z) + START.height, START.z);
  rig.yaw = rig.tYaw = START.yaw;
  rig.pitch = rig.tPitch = START.pitch;
  // 默认以第三人称角色视角启程（网址加 ?fly 则直接进入飞行视角）
  if (!/[?&]fly/.test(location.search)) rig.setMode('third');

  const post = new PostPipeline(renderer);
  const { pois: poiList } = buildPOIs(world);
  const audio = new AmbientAudio();
  let W = 0;
  const quality = new Quality((o) => applyQuality(o));
  function applyQuality(o) {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5) * o.scale);
    grass.setDensity(o.grass);
    sky.off = o.clouds === 0;
    sky.cloudScale = o.clouds || 0.3;
    water.reflScale = o.reflect || 0.12;
    post.bloomOn = o.bloom;
    scene.traverse((m) => { if (m.userData.isOutline) m.visible = o.outline; });
    const sh = o.shadow || 512;
    if (sun.shadow.mapSize.x !== sh) {
      sun.shadow.mapSize.set(sh, sh);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    W = 0;   // 强制重建渲染目标
  }
  quality.emit();
  const ui = new UI({
    pois: poiList, env, rig, camera, world, audio, props, player, quality,
    app: document.getElementById('app'), canvas,
  });
  let sceneRT = null;
  let H = 0;

  function resize() {
    const cw = window.innerWidth, ch = window.innerHeight;
    const pr = renderer.getPixelRatio();
    const w = Math.max(2, Math.floor(cw * pr)), h = Math.max(2, Math.floor(ch * pr));
    if (w === W && h === H) return;
    W = w; H = h;
    renderer.setSize(cw, ch, false);
    disposeRT(sceneRT);
    sceneRT = makeRT(W, H, { depth: true, msaa: 4, type: THREE.HalfFloatType });
    sky.setSize(W, H);
    water.setSize(W, H);
    post.setSize(W, H);
    G.uResolution.value.set(W, H);
    G.uViewport.value.set(W, H);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }

  let last = performance.now();
  let firstFrame = true;
  const ONCE = /[?&]once/.test(location.search);

  function frame(now) {
    if (!ONCE) requestAnimationFrame(frame);
    quality.frame((now - last) / 1000);
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    resize();
    G.uTime.value += dt;
    env.update(dt);

    const sd = G.uSunDir.value;
    sun.position.copy(sd).multiplyScalar(1000);
    G.uCloudOffset.value.x += env.wind * 9.0 * dt;
    G.uCloudOffset.value.y += env.wind * 2.6 * dt;

    G.uWind.value = env.wind;
    veg.update(camera);
    rocks.update(camera);
    props.update(dt, G.uTime.value, G.uNightAmount.value);
    life.update(dt, G.uTime.value);

    rig.update(dt);
    ui.updateRide(dt);
    rig.apply(camera);
    camera.updateMatrixWorld();
    ui.update(dt);
    G.uCamPos.value.copy(camera.position);
    G.uCamXZ.value.set(camera.position.x, camera.position.z);
    G.uMirrorClip.value = 0;

    // 1) 不透明场景（阴影级联在主相机上更新）
    renderer.shadowMap.needsUpdate = true;
    renderer.setRenderTarget(sceneRT);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);

    // 2) 主视角体积云
    if (!sky.off) sky.renderCamera(renderer, camera, sky.mainRT);

    // 3) 平面反射：镜像相机 + 反射云
    water.updateMirror(camera);
    sky.renderCamera(renderer, water.mirrorCam, sky.reflRT);
    renderer.setRenderTarget(water.reflRT);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    G.uMirrorClip.value = 1;
    G.uCamPos.value.copy(water.mirrorCam.position);
    renderer.render(scene, water.mirrorCam);
    G.uMirrorClip.value = 0;
    G.uCamPos.value.copy(camera.position);

    // 4) 后处理链（合成、水面、泛光、体积光、调色）
    post.render(renderer, camera, sceneRT, env, sky, water, scene);
    ui.updateMarkers();

    if (firstFrame) {
      firstFrame = false;
      const loading = document.getElementById('loading');
      if (loading) setTimeout(() => loading.classList.add('hidden'), 200);
    }
  }
  requestAnimationFrame(frame);

  window.__game = { renderer, scene, camera, rig, env, world, post, terrain, sun, sky, water, props, life, veg, rocks, grass, ui, audio, G, THREE, frame, layout, player, quality };
}

main().catch((err) => {
  console.error(err);
  const t = document.getElementById('load-text');
  if (t) t.textContent = '出错了：' + (err && err.message ? err.message : err);
});
