// Photocopier, by Simon Regniault. MIT License.
//
// The two steps of a copy: DEVELOP turns the original into greys, SHEET inks them.

export const VERTEX = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

export const DEVELOP = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D uSource;
uniform vec2 uCrop, uRange, uRows;   // the part of the original that fits, its greys (0, 0: as they are), the rows in light
uniform vec3 uFrom, uTo;             // the pose at the first and at the last of those rows
uniform float uMirror, uScale;       // the size of the original on the glass: 1 fills it
uniform vec4 uTone;                  // the grey that becomes white, a gamma, the grey that becomes black, how crisp (1, 1, 0, 0: as it is)
out vec4 color;

float grey(vec2 p) { return dot(texture(uSource, p).rgb, vec3(0.2126, 0.7152, 0.0722)); }

void main() {
  vec2 st = vec2(uv.x, 1.0 - uv.y);
  vec2 sheet = vec2(1.0, 4.0 / 3.0);
  vec3 pose = mix(uFrom, uTo, clamp((st.y - uRows.x) / max(uRows.y - uRows.x, 1e-5), 0.0, 1.0));
  vec2 q = (st - 0.5) * sheet - pose.xy;
  float c = cos(pose.z), s = sin(pose.z);
  q = vec2(c * q.x + s * q.y, c * q.y - s * q.x) / sheet / uScale;
  vec2 p = 0.5 + q * uCrop * vec2(uMirror, 1.0);

  // Beyond the edges of the original: the lid, pale grey. A print whose greys are lifted keeps only very fine dots of it.
  vec2 edge = abs(p - 0.5);
  if (max(edge.x, edge.y) > 0.5) { color = vec4(vec3(uTone.x < 1.0 ? 0.985 : 0.95), 1.0); return; }

  float v = grey(p);
  if (uRange.y > uRange.x) {   // a photo or the camera: a little local contrast, then the range of the original
    vec2 r = 2.25 / vec2(textureSize(uSource, 0));
    float around = 0.25 * (grey(p + r) + grey(p - r) + grey(p + vec2(r.x, -r.y)) + grey(p + vec2(-r.x, r.y)));
    v = clamp((v + 0.45 * (v - around) - uRange.x) / (uRange.y - uRange.x), 0.0, 1.0);
    v = mix(v, smoothstep(0.0, 1.0, v), 0.23);
  }

  if (uTone.w > 0.0) {   // the lines of the face come forward: each place against what is around it
    vec2 r = 0.0045 * vec2(1.0, 0.75);
    v += uTone.w * (v - 0.25 * (grey(p + r) + grey(p - r) + grey(p + vec2(r.x, -r.y)) + grey(p + vec2(-r.x, r.y))));
  }
  v = pow(clamp((v - uTone.z) / (uTone.x - uTone.z), 0.0, 1.0), uTone.y);
  color = vec4(vec3(v), 1.0);
}`;

export const SHEET = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D uPlate;
uniform vec2 uSize;
uniform int uFinish, uBefore;   // 0 dots, 1 lines, 2 toner; and the finish of the print that fades away
uniform float uLine;            // how far the copy has come out, from the top
uniform bool uGlow;             // a sheet alone, without its glass: the light passes over it
uniform float uDots;            // how many dots across the sheet
uniform bool uSmall;            // a sheet the size of a stamp
uniform float uBare;            // how far white is from the first dot: 0, a white place still takes a trace of ink; black stays black
uniform float uKeep;            // how much of the print before still shows
out vec4 color;

const float TAU = 6.2831853;
const float BAND = 0.035;       // the light: a share of the height

float noise(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float cloud(vec2 p) {
  vec2 f = fract(p);
  p = floor(p);
  return mix(mix(noise(p), noise(p + vec2(1, 0)), f.x), mix(noise(p + vec2(0, 1)), noise(p + 1.0), f.x), f.y);
}

// How much ink here: the darkness of the original against a threshold that draws the dots or the lines.
float print(vec2 st, int finish) {
  float dark = 1.0 - texture(uPlate, uv).r;
  dark -= uBare * (1.0 - dark);
  float grain = noise(floor(gl_FragCoord.xy)) - 0.5;
  vec2 p = st * vec2(1.0, 4.0 / 3.0) * uDots;
  float threshold, hard = 4.5;
  if (finish == 0) {
    vec2 q = vec2(p.x + p.y, p.x - p.y) * 0.70711 * TAU;   // rows at 45 degrees
    threshold = 0.5 + 0.25 * (cos(q.x) + cos(q.y));
  } else if (finish == 1) {
    if (uSmall) {   // lines 4 px apart, as thick as the place is dark: any closer, they would beat against the screen
      float away = abs(mod(st.y * uSize.y + 1.0, 4.0) - 2.0);
      return clamp(2.0 * (dark * 1.02 + 0.03 + grain * 0.1) + 0.5 - away, 0.0, 1.0);
    }
    threshold = 0.5 + 0.44 * cos(p.y / 0.95 * TAU);
    hard = 3.2;
  } else {
    // Grains thrown at random: as many as the place is dark, a little uneven from one zone to the next.
    threshold = 0.05 + 0.9 * noise(floor(p * 3.4)) + 0.12 * (cloud(p * 0.35) - 0.5) + 0.1 * grain;
    hard = 9.0;
  }
  return clamp((dark * 1.02 + 0.05 + grain * 0.1 - threshold * 0.96) * hard + 0.5, 0.0, 1.0);
}

void main() {
  vec2 st = vec2(uv.x, 1.0 - uv.y);
  const vec3 PAPER = vec3(0.98), INK = vec3(0.086);
  vec3 c;
  if (st.y < uLine) c = mix(PAPER, INK, print(st, uFinish));
  else {
    c = PAPER;
    if (uKeep > 0.0) c = mix(c, mix(PAPER, INK, print(st, uBefore)), uKeep);
  }
  // The light itself, brightest at the line.
  if (uGlow && uLine >= 0.0 && uLine < 1.0) {
    float far = (st.y - uLine) / BAND;
    float glow = far < 0.0 ? 1.0 + far : 1.0 - far / 0.35;
    c = mix(c, vec3(1.0), 0.95 * clamp(glow, 0.0, 1.0));
  }
  color = vec4(c, 1.0);
}`;
