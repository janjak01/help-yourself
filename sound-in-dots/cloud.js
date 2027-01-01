// Sound in Dots, by Simon Regniault. MIT License.
//
// cloud.js: draws the points with the graphics card. One set of them makes the disc at rest and the sound that is heard:
// each point keeps its place in the disc, then takes a place on the curve. Another set makes the column, where every
// height is a moment.

export const RATE = 8000;       // points of a sound, a second

// Dark points on a light page are darker, larger and more numerous than pale points on a dark one: with the same numbers,
// ink on paper looks thinner than light. points: in the disc, in a frame narrower than 600 px, then in a wider one;
// heart: the point in the middle, in px. The shaders hold the rest of the two inks (uDark).
export const INKS = { dark: { points: [10500, 18500], heart: 1.5 }, pale: { points: [9000, 15000], heart: 2.1 } };

const COLUMN = { points: 1.1e6, few: 5e5, thinnest: 6 };   // points at most (few: on a small screen); then one in six

const SAMPLE = `
uniform highp isampler2D uTrace;
vec2 sampleAt(int i) { return vec2(texelFetch(uTrace, ivec2(i % 1024, i / 1024), 0).rg) / 32767.0; }`;

const CLOUD = `#version 300 es
precision highp float; precision highp int;
layout(location = 0) in float aIndex;
uniform vec2 uSize, uCenter;
uniform float uRadius, uReach, uCount, uTime, uBreath, uLight, uLive, uLength, uRatio, uShow, uDark;
uniform vec4 uPoses, uWeights;
out float vAlpha;
${SAMPLE}
float random(float n) {
  uint x = uint(n) * 747796405u + 2891336453u;
  x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u;
  return float((x >> 22u) ^ x) / 4294967295.0;
}
vec2 soundAt(float time) {
  float x = clamp(time * ${RATE}.0, 0.0, max(0.0, uLength - 2.0));
  int i = int(x);
  return mix(sampleAt(i), sampleAt(i + 1), x - float(i));
}
void main() {
  float u = (aIndex + 0.5) / uCount;
  float ring = sqrt(u);
  float a = random(aIndex) * 6.2832 + uTime * 0.22;
  vec2 dust = sqrt(-2.0 * log(max(random(aIndex + 3e5), 1e-4))) * vec2(cos(a), sin(a));
  float lum = random(aIndex + 6e5);
  float twinkle = 0.35 + 0.95 * lum * lum;
  bool dark = uDark > 0.5;

  float angle = aIndex * 2.39996323 + uTime * 0.012 * (1.4 - ring);
  float swell = (1.0 + 0.016 * sin(uTime * 0.45 - ring * 5.0)) * uBreath;
  vec2 rest = (vec2(cos(angle), sin(angle)) * ring * swell + dust * 0.011) * uRadius;
  float restAlpha = uLight * (dark
    ? (0.46 + 0.66 * lum) * pow(1.0 - ring, 0.75) * smoothstep(1.0, 0.88, ring)
    : twinkle * (1.0 - ring) * 0.95 * smoothstep(1.0, 0.9, ring));
  if (dark) restAlpha = min(1.0, restAlpha);

  // The points near the center hold the latest instant, those on the rim the oldest.
  float k = 0.0;
  vec2 heard = vec2(0.0);
  float heardAlpha = 0.0;
  if (uLive > 0.0) {
    k = clamp(uLive * 1.5 - 0.5 * ring, 0.0, 1.0);
    k = k * k * (3.0 - 2.0 * k);
    float age = u * 0.42;
    heard = soundAt(uPoses.x - age) * uWeights.x + soundAt(uPoses.y - age) * uWeights.y
      + soundAt(uPoses.z - age) * uWeights.z + soundAt(uPoses.w - age) * uWeights.w;
    heard *= 1.0 + 0.22 * u;
    float loud = min(1.0, length(heard) * 2.25);
    heard = (heard + dust * mix(0.062, 0.01, loud)) * vec2(1.0, -1.0) * uReach;
    heardAlpha = dark
      ? min(1.0, (0.48 + 0.68 * lum) * pow(1.0 - u, 0.75) * mix(0.29, 0.98, loud))
      : twinkle * pow(1.0 - u, 1.1) * mix(0.16, 0.85, loud);
  }
  float turn = (1.0 - k) * k * 2.2;
  vec2 p = uCenter + mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * mix(rest, heard, k);
  gl_Position = vec4(p / uSize * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
  gl_PointSize = uRatio * (dark
    ? 1.7 * (0.72 + 0.72 * lum) * mix(1.18 - 0.28 * ring, 1.1 - 0.22 * u, k)
    : 1.55 * (0.75 + 0.6 * lum) * mix(1.15 - 0.25 * ring, 1.05 - 0.2 * u, k));
  vAlpha = uShow * mix(restAlpha, heardAlpha, k);
}`;

// The points are read in the texture, by their number: the column keeps nothing else in memory.
const TOWER = `#version 300 es
precision highp float; precision highp int;
uniform vec2 uSize, uCenter, uColumn;
uniform float uTop, uFold, uStand, uSpin, uNow, uLive, uSeconds, uLength, uGap, uThin, uRatio, uDark;
out float vAlpha;
${SAMPLE}
vec2 near(int i) { return sampleAt(clamp(i, 0, int(uLength) - 1)); }
void main() {
  float x = float(gl_VertexID) * uGap;
  float time = x / ${RATE}.0;
  float along = time / uSeconds;
  // It rises from the center, every height in turn.
  float k = clamp(uStand * 1.8 - 0.8 * along, 0.0, 1.0);
  k = k * k * (3.0 - 2.0 * k);
  int i = int(x);
  float f = x - float(i);
  vec2 a = near(i - 1), b = near(i), c = near(i + 1), d = near(i + 2);
  vec2 p = clamp(b + 0.5 * f * (c - a + f * (2.0 * a - 5.0 * b + 4.0 * c - d + f * (3.0 * (b - c) + d - a))), -1.0, 1.0);
  float r = length(p);
  vec2 q = mat2(cos(uSpin), sin(uSpin), -sin(uSpin), cos(uSpin)) * p;
  float age = uNow - time;
  float now = exp(-min(age * age * 49.0, 60.0)) * uLive;
  vAlpha = (0.22 + 0.78 * smoothstep(0.0, 0.12, r)) * ((uDark > 0.5 ? 0.028 + 0.165 * r * r : 0.022 + 0.13 * r * r) * (1.0 - 0.35 * q.y / max(r, 0.01)) * uThin + (0.12 + 0.8 * r) * now) * k * k;
  vec2 at = mix(uCenter + p * vec2(1.0, -1.0) * uFold, vec2(uCenter.x + q.x * uColumn.x, uTop + along * uColumn.y - q.y * uColumn.x * 0.24), k);
  gl_Position = vAlpha < 0.004 ? vec4(3.0, 3.0, 0.0, 1.0) : vec4(at / uSize * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
  gl_PointSize = 1.3 * uRatio * mix(1.15, 1.0 + now * 0.5, k);
}`;

const POINT = `#version 300 es
precision mediump float;
in float vAlpha; uniform vec3 uColor; out vec4 o;
void main() {
  float a = vAlpha * (1.0 - smoothstep(0.34, 0.5, length(gl_PointCoord - 0.5)));
  if (a < 0.004) discard;
  o = vec4(uColor * a, a);
}`;
const HEART_AT = `#version 300 es
precision highp float;
uniform vec2 uSize, uCenter; uniform float uWide;
void main() {
  gl_Position = vec4(uCenter / uSize * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
  gl_PointSize = uWide;
}`;
const HEART_DRAWN = `#version 300 es
precision highp float;
uniform vec3 uColor; uniform float uWide, uShow; out vec4 o;
void main() {
  float a = uShow * smoothstep(uWide * 0.5, uWide * 0.5 - 1.2, length(gl_PointCoord - 0.5) * uWide);
  o = vec4(uColor * a, a);
}`;

/** Null without WebGL 2. */
export function makeCloud(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: true });
  if (!gl) return null;
  let programs = null;
  let disc = null;
  let dust = null;
  let filled = 0;          // points of the disc on the card
  let empty = null;
  let texture = null;

  const program = (...sources) => {
    const made = gl.createProgram();
    sources.forEach((source, i) => {
      const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(made, shader);
    });
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(`sound in dots: ${gl.getProgramInfoLog(made)}`);
    const places = {};
    for (let i = gl.getProgramParameter(made, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i -= 1) {
      const { name } = gl.getActiveUniform(made, i);
      places[name] = gl.getUniformLocation(made, name);
    }
    // A list of values, by name: the length of each says its kind.
    return (values) => {
      gl.useProgram(made);
      for (const [name, value] of Object.entries(values)) {
        if (Array.isArray(value)) gl[`uniform${value.length}fv`](places[name], value);
        else gl.uniform1f(places[name], value);
      }
    };
  };

  const load = (trace) => {
    const [wide, high, points] = trace ? [1024, trace.points.length / 2048, trace.points] : [1, 1, new Int16Array(2)];
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16I, wide, high, 0, gl.RG_INTEGER, gl.SHORT, points);
  };
  const setUp = () => {
    programs = { cloud: program(CLOUD, POINT), tower: program(TOWER, POINT), heart: program(HEART_AT, HEART_DRAWN) };
    disc = gl.createVertexArray();
    gl.bindVertexArray(disc);
    dust = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, dust);
    filled = 0;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 0, 0);
    empty = gl.createVertexArray();
    texture = gl.createTexture();
    load(null);
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.NEAREST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  };
  setUp();
  // In a scattered order: with fewer of them, the dust gets thinner and none moves.
  const fill = (count) => {
    if (count === filled) return;
    filled = count;
    gl.bindBuffer(gl.ARRAY_BUFFER, dust);
    gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: count }, (_, i) => (i * 7919) % count), gl.STATIC_DRAW);
  };

  return {
    setUp,
    load,
    get lost() { return gl.isContextLost(); },
    draw({ width, height, ratio, color, ink, count, center, radius, reach, column, few }, { time, breath, light, live, stand, spin, now, share, thin, poses, weights, trace }) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const [uSize, uCenter, uColor, uRatio, uDark] = [[width, height], center, color, ratio, Number(ink === 'dark')];
      fill(count);
      const shown = Math.min(1, Math.max(0, 1 - stand / 0.6));
      if (shown > 0) {
        programs.cloud({
          uSize, uCenter, uColor, uRatio, uDark, uRadius: radius, uReach: reach, uCount: count, uTime: time, uBreath: breath, uLight: light,
          uLive: live, uShow: shown, uLength: trace?.length ?? 0, uPoses: poses, uWeights: weights,
        });
        gl.bindVertexArray(disc);
        gl.drawArrays(gl.POINTS, 0, Math.round(count * share));
      }
      gl.bindVertexArray(empty);
      if (stand > 0 && trace) {
        // As many points for a long sound as for a short one: the column is never a black block.
        const gap = Math.max(1 / 3, trace.length / (few ? COLUMN.few : COLUMN.points)) * thin;
        programs.tower({
          uSize, uCenter, uColor, uRatio, uDark, uColumn: [column.radius, column.height], uTop: column.top, uFold: 0.33 * radius, uStand: stand,
          uSpin: spin, uNow: now, uLive: live, uSeconds: trace.seconds, uLength: trace.length, uGap: gap, uThin: thin,
        });
        gl.drawArrays(gl.POINTS, 0, Math.floor(trace.length / gap));
      }
      const heart = Math.max(0, 1 - stand * 2);
      if (!heart) return;
      programs.heart({ uSize, uCenter, uColor, uWide: (2 * INKS[ink].heart + 2.4) * ratio, uShow: heart });
      gl.drawArrays(gl.POINTS, 0, 1);
    },
    stop() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

export const THINNEST = COLUMN.thinnest;
