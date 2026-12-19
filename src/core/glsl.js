// 共享 GLSL 片段

export const NOISE = /* glsl */`
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
vec3 hash33(vec3 p3) { p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yxx) * p3.zyx); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm2(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(7.3, 3.1); a *= 0.5; }
  return s / 0.96875;
}
float ridged2(vec2 p) {
  float s = 0.0, a = 0.5, w = 1.0;
  for (int i = 0; i < 5; i++) {
    float n = 1.0 - abs(vnoise(p) * 2.0 - 1.0);
    n *= n;
    s += a * n * w;
    w = clamp(n * 1.8, 0.0, 1.0);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(3.1, 1.7);
    a *= 0.5;
  }
  return s / 0.96875;
}
`;

export const SKY_COMMON = /* glsl */`
uniform vec3 uSunDir;
uniform vec3 uSunDiskColor;
uniform vec3 uSunGlowColor;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyHorizonWarm;
uniform vec3 uSkyBelow;
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;
uniform float uTime;
uniform float uStarAmount;
uniform float uNightAmount;

vec3 skyBase(vec3 rd) {
  float y = rd.y;
  float up = clamp(y, 0.0, 1.0);
  float kz = 1.0 - exp(-up * 4.6);
  vec3 col = mix(uSkyHorizon, uSkyZenith, kz);
  float haze = exp(-up * 22.0);
  col = mix(col, uSkyHorizon * 1.08, haze * 0.5);
  vec2 sh = normalize(uSunDir.xz + vec2(1e-5, 0.0));
  vec2 rh = normalize(rd.xz + vec2(1e-5, 0.0));
  float toward = dot(sh, rh) * 0.5 + 0.5;
  float band = pow(1.0 - up, 6.0) * smoothstep(0.15, 1.0, toward);
  col = mix(col, uSkyHorizonWarm, band * 0.85);
  float mu = max(dot(rd, uSunDir), 0.0);
  float glow = pow(mu, 5.0) * 0.26 + pow(mu, 22.0) * 0.42 + pow(mu, 180.0) * 1.15;
  col += uSunGlowColor * glow;
  float hg = pow(1.0 - up, 9.0) * pow(toward, 8.0);
  col += uSunGlowColor * hg * 0.5;
  float sunUp = smoothstep(-0.035, 0.015, uSunDir.y);
  float disk = smoothstep(0.999915, 0.999955, dot(rd, uSunDir));
  col += uSunDiskColor * disk * sunUp;
  float below = 1.0 - smoothstep(-0.10, 0.0, y);
  col = mix(col, uSkyBelow, below);
  return col;
}

vec3 starLayer(vec3 rd, float scale, float density, float size) {
  vec3 p = rd * scale;
  vec3 ip = floor(p);
  vec3 fp = fract(p) - 0.5;
  vec3 rnd = hash33(ip + 0.5);
  vec3 off = (rnd - 0.5) * 0.66;
  float d = length(fp - off);
  float m = smoothstep(size, 0.0, d);
  float bright = step(1.0 - density, hash13(ip + 17.3));
  float tw = 0.72 + 0.28 * sin(uTime * (1.2 + rnd.x * 3.2) + rnd.y * 41.0);
  vec3 tint = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.88, 0.74), rnd.z);
  return tint * (m * m * bright * tw * (0.35 + 0.95 * rnd.y));
}

vec3 starsAndMoon(vec3 rd) {
  vec3 c = vec3(0.0);
  if (rd.y > -0.02) {
    c += starLayer(rd, 170.0, 0.05, 0.15) * 2.4;
    c += starLayer(rd, 330.0, 0.055, 0.19) * 0.9;
    vec3 gn = normalize(vec3(0.42, 0.52, 0.74));
    float band = exp(-pow(dot(rd, gn) / 0.24, 2.0));
    vec2 q = rd.xz * 2.0 + vec2(rd.y * 1.3, rd.y * 0.7);
    float n = fbm2(q * 2.4 + 3.0);
    float mw = band * (0.30 + 0.70 * n);
    c += vec3(0.26, 0.34, 0.68) * mw * 0.42;
    c += vec3(0.52, 0.40, 0.62) * band * band * 0.16 * (0.4 + 0.6 * fbm2(q * 4.6 + 9.0));
    c *= smoothstep(-0.02, 0.22, rd.y);
    float mm = dot(rd, uMoonDir);
    float moonR = 0.99972;
    float md = smoothstep(moonR - 0.00006, moonR, mm);
    c += uMoonColor * md * (0.72 + 0.28 * smoothstep(moonR, 1.0, mm));
    c += uMoonColor * (pow(max(mm, 0.0), 420.0) * 0.55 + pow(max(mm, 0.0), 18.0) * 0.05);
  }
  return c;
}
`;

export const FOG_COMMON = /* glsl */`
uniform vec3 uFogColor;
uniform vec3 uFogSunColor;
uniform vec4 uFogParams;
vec3 applyFog(vec3 color, vec3 wpos, vec3 camPos) {
  vec3 delta = wpos - camPos;
  float dist = length(delta);
  vec3 rd = delta / max(dist, 1e-4);
  float dens = uFogParams.x;
  float fall = uFogParams.y;
  float base = uFogParams.z;
  float h0 = max(camPos.y - base, 0.0);
  float rdy = rd.y;
  float e0 = exp(-fall * h0);
  float k = fall * rdy;
  float od;
  if (abs(k) > 1e-4) { od = dens * e0 * (1.0 - exp(-clamp(k * dist, -30.0, 30.0))) / k; }
  else { od = dens * e0 * dist; }
  od = clamp(od, 0.0, 30.0);
  float f = 1.0 - exp(-od);
  float sunAmt = pow(max(dot(rd, uSunDir), 0.0), uFogParams.w);
  vec3 fogCol = mix(uFogColor, uFogSunColor, sunAmt);
  return mix(color, fogCol, clamp(f, 0.0, 1.0));
}
`;
