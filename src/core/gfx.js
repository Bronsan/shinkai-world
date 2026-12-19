import * as THREE from 'three';

// 全屏三角形（裁剪空间直接覆盖屏幕）
export const PASS_GEO = (() => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  return g;
})();

export const RAW_VS = /* glsl */`
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const FRAG_PRECISION = 'precision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler3D;\n';

export function rawMat(frag, uniforms = {}, opts = {}) {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: RAW_VS,
    fragmentShader: FRAG_PRECISION + frag,
    uniforms,
    depthTest: false,
    depthWrite: false,
    ...opts,
  });
}

export class FullscreenPass {
  constructor(material) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mesh = new THREE.Mesh(PASS_GEO, material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.material = material;
    this.target = null;
  }
  render(renderer, target = null, layer = 0) {
    renderer.setRenderTarget(target, layer);
    renderer.render(this.scene, this.camera);
  }
}

export function makeRT(w, h, opts = {}) {
  const {
    depth = false, msaa = 0, type = THREE.HalfFloatType, format = THREE.RGBAFormat,
    filter = THREE.LinearFilter, depthType = THREE.FloatType, count = 1,
  } = opts;
  w = Math.max(1, Math.floor(w));
  h = Math.max(1, Math.floor(h));
  const rt = new THREE.WebGLRenderTarget(w, h, {
    type, format, minFilter: filter, magFilter: filter,
    depthBuffer: depth, stencilBuffer: false, samples: msaa, generateMipmaps: false, count,
  });
  if (depth) {
    const dt = new THREE.DepthTexture(w, h, depthType);
    dt.minFilter = THREE.NearestFilter;
    dt.magFilter = THREE.NearestFilter;
    rt.depthTexture = dt;
  }
  return rt;
}

export function disposeRT(rt) {
  if (!rt) return;
  if (rt.depthTexture) rt.depthTexture.dispose();
  rt.dispose();
}
