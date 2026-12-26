#version 300 es
// Push-ups: a jointed figure of capsules, balls and rounded boxes on a mat, in the look of the rod and the sleeve (off-white with a fine dark
// grid, blue-gray with a fine light grid, soft light, dark teal background in an ordered dither). Every frame is a pure function of its uniforms.
precision highp float;
uniform vec2 uRes; uniform vec3 uCam, uAim; uniform float uFov;
uniform float uLean;                       // the body's angle over the ground: it turns about the ankle
uniform vec3 uSho, uElb;                   // shoulder and elbow (the near side; the far one is its mirror image)
out vec4 o;
const float PI = 3.14159265;
const vec3 ANK = vec3(0., .42, .19), WRI = vec3(3.0, .17, .56);
float sat(float x){ return clamp(x, 0., 1.); }
float h1(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h1(i), h1(i + vec3(1,0,0)), f.x), mix(h1(i + vec3(0,1,0)), h1(i + vec3(1,1,0)), f.x), f.y), mix(mix(h1(i + vec3(0,0,1)), h1(i + vec3(1,0,1)), f.x), mix(h1(i + vec3(0,1,1)), h1(i + vec3(1,1,1)), f.x), f.y), f.z); }
float bayer(vec2 p){ ivec2 i = ivec2(p) & 7; int v = 0, x = i.x ^ i.y, y = i.y; for (int k = 0; k < 3; k++) v = (v << 2) | (((x >> k) & 1) << 1) | ((y >> k) & 1); return (float(v) + .5) / 64.; }
float rbox(vec3 p, vec3 b, float r){ vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
float limb(vec3 p, vec3 a, vec3 b, float ra, float rb){ vec3 q = p - a, d = b - a; float h = sat(dot(q, d) / dot(d, d)); return length(q - d * h) - mix(ra, rb, h); }
float egg(vec3 p, vec3 r){ float k = length(p / r); return k * (k - 1.) / max(length(p / (r * r)), 1e-4); }
// the body's own frame: x from the ankle to the head, y out of its back
vec3 toBody(vec3 p){ p.xy -= ANK.xy; float c = cos(uLean), s = sin(uLean); return vec3(c * p.x + s * p.y, -s * p.x + c * p.y, p.z); }
const vec3 KNEE = vec3(1.0, -.015, .185), HIP = vec3(1.86, 0., .20), CHEST = vec3(2.80, .02, 0.), PELV = vec3(2.02, .02, 0.), HEAD = vec3(3.80, .02, 0.);
const vec3 FOOT = vec3(.02, .21, .19), HAND = vec3(3.07, .085, .56);
#define U(d_, i_) { float x_ = d_; if (x_ < d.x) d = vec2(x_, i_); }
vec2 map(vec3 w){ vec3 p = vec3(w.xy, abs(w.z)), b = toBody(p); vec2 d = vec2(w.y + .0, 30.);
  d.x = rbox(w - vec3(1.95, -.09, 0.), vec3(2.75, .09, 1.15), .06);
  U(rbox(b - CHEST, vec3(.44, .24, .40), .20), 1.) U(egg(b - vec3(2.38, .01, 0.), vec3(.27, .20, .29)), 21.) U(rbox(b - PELV, vec3(.25, .22, .34), .18), 2.)
  U(limb(b, vec3(3.2, .02, 0.), vec3(3.55, .03, 0.), .115, .105), 22.) U(egg(b - HEAD, vec3(.33, .235, .215)), 3.)
  U(length(b - HIP) - .165, 23.) U(limb(b, HIP - vec3(.10, 0., 0.), KNEE + vec3(.10, 0., 0.), .175, .125), 4.) U(length(b - KNEE) - .118, 24.)
  U(limb(b, KNEE - vec3(.12, 0., 0.), vec3(.13, 0., .19), .125, .080), 5.) U(length(p - ANK) - .092, 25.)
  // the foot stands on its toes: a ball under the toes, the heel up
  { vec3 q = p - FOOT; float c = cos(1.22), s = sin(1.22); q.xy = vec2(c * q.x + s * q.y, -s * q.x + c * q.y); U(rbox(q, vec3(.225, .062, .098), .055), 6.) }
  U(rbox(p - vec3(.095, .062, .19), vec3(.105, .060, .105), .05), 6.5)
  U(length(p - uSho) - .165, 26.) U(limb(p, mix(uSho, uElb, .12), mix(uSho, uElb, .86), .125, .098), 7.) U(length(p - uElb) - .100, 27.)
  U(limb(p, mix(uElb, WRI, .14), mix(uElb, WRI, .90), .102, .070), 8.) U(length(p - WRI) - .074, 28.) U(rbox(p - HAND, vec3(.20, .062, .115), .055), 9.)
  return d; }
vec3 nrm(vec3 p){ vec2 e = vec2(.0012, 0.); return normalize(vec3(map(p + e.xyy).x - map(p - e.xyy).x, map(p + e.yxy).x - map(p - e.yxy).x, map(p + e.yyx).x - map(p - e.yyx).x)); }
float line(float d, float w){ return 1. - smoothstep(w * .55, w * 1.45, d); }
float per(float x, float n){ return abs(fract(x * n + .5) - .5) / n; }
float boxG(vec3 q, vec3 n, float k, float w, out vec3 key){ vec3 an = abs(n); vec2 uv = an.y > an.x && an.y > an.z ? q.xz : an.x > an.z ? q.zy : q.xy; key = vec3(uv * k, an.y > .5 ? .3 : 0.); return max(line(per(uv.x, k), w), line(per(uv.y, k), w)); }
// around and along a limb: n lines around, one every .115 along
float limbG(vec3 p, vec3 a, vec3 b, float n, float w, out vec3 key){ vec3 d = normalize(b - a), q = p - a, s = normalize(cross(d, vec3(0., 1., .013))), v = cross(s, d); float l = dot(q, d), x = dot(q, s), y = dot(q, v), g = atan(y, x) / (2. * PI), r = length(vec2(x, y)); key = vec3(g * n, l * 8.7, 0.); return max(line(per(g, n) * 2. * PI * r, w) * smoothstep(.02, .05, r), line(per(l, 8.7), w)); }
float gridOf(vec3 w3, vec3 n, float id, float w, out vec3 key, out vec3 sp){
  vec3 p = vec3(w3.xy, abs(w3.z)), b = toBody(p); float c = cos(uLean), s = sin(uLean); vec3 nb = vec3(c * n.x + s * n.y, -s * n.x + c * n.y, n.z); float g; sp = b;
  if (id > 29.) { sp = w3; g = boxG(w3, n, 4.2, w, key); }
  else if (id < 1.5) g = boxG(b - CHEST, nb, 8., w, key); else if (id < 2.5) g = boxG(b - PELV, nb, 8., w, key);
  else if (id < 3.5) g = limbG(b, HEAD - vec3(.33, 0., 0.), HEAD, 16., w, key);
  else if (id < 4.5) g = limbG(b, HIP, KNEE, 10., w, key); else if (id < 5.5) g = limbG(b, KNEE, vec3(0., 0., .19), 8., w, key);
  else if (id < 7. && id < 6.9) { sp = p; g = boxG(p - FOOT, n, 10., w, key); }
  else if (id < 7.5) { g = limbG(p, uSho, uElb, 8., w, key); sp = key * vec3(.1, .115, 1.) + 3.; } else if (id < 8.5) { g = limbG(p, uElb, WRI, 7., w, key); sp = key * vec3(.1, .115, 1.) + 6.; }
  else if (id < 9.5) { sp = p; g = boxG(p - HAND, n, 10., w, key); }
  else { g = 0.; key = vec3(id); if (id > 25.5) sp = id < 26.5 ? p - uSho : id < 27.5 ? p - uElb : p; }
  key.z += id + (w3.z < 0. ? 40. : 0.); if (w3.z < 0.) sp.z += 9.; return g; }
float ao(vec3 p, vec3 n){ float s = 0., k = 1.; for (int i = 1; i <= 5; i++) { float h = .055 * float(i); s += (h - map(p + n * h).x) * k; k *= .72; } return sat(1. - 1.7 * s); }
float shadow(vec3 p, vec3 l){ float t = .04, r = 1.; for (int i = 0; i < 30; i++) { float d = map(p + l * t).x; r = min(r, 8. * d / t); t += clamp(d, .03, .3); if (r < .01 || t > 4.) break; } return sat(r); }
vec4 trace(vec2 px){
  vec2 u = (px * 2. - uRes) / uRes.y; vec3 w = normalize(uAim - uCam), s = normalize(cross(w, vec3(0, 1, 0))), v = cross(s, w), rd = normalize(w / tan(uFov * .5) + s * u.x + v * u.y), ro = uCam;
  float t = 3.; vec2 h = vec2(0.); bool hit = false; for (int i = 0; i < 130; i++) { h = map(ro + rd * t); if (h.x < .0005 * t) { hit = true; break; } t += h.x * .92; if (t > 20.) break; }
  if (!hit) return vec4(0.);
  vec3 p = ro + rd * t, n = nrm(p); float id = h.y, w2 = .00086 * t * tan(uFov * .5) * 2.05; vec3 key, sp; float g = gridOf(p, n, id, w2, key, sp); bool mat_ = id > 29., joint = id > 20. && !mat_;
  vec3 base = mat_ ? vec3(.225, .305, .405) : joint ? vec3(.47, .48, .475) : vec3(.80, .80, .775), ln = mat_ ? mix(base, vec3(.86, .92, .98), .42) : base * .28;
  float m = vn(sp * 7.) * .6 + vn(sp * 17.) * .4, c = h1(vec3(floor(key.xy + .5), key.z)); base *= .92 + .13 * m + .06 * (c - .5);
  vec3 L = normalize(vec3(-.38, .86, .60)), F = normalize(vec3(.75, .12, .65));
  float a = ao(p, n), sh = mix(.42, 1., shadow(p + n * .01, L)), k = sat(dot(n, L) * .62 + .38), f = sat(dot(n, F)); k *= k;
  vec3 hv = normalize(L - rd); float gl = pow(sat(dot(n, hv)), 22.) * .20 + pow(sat(dot(n, hv)), 90.) * .10, rim = pow(1. - sat(-dot(n, rd)), 3.5); if (mat_) gl *= .25;
  vec3 alb = mix(base, ln, g * .80), col = alb * (.17 * a + 1.02 * k * sh * mix(.6, 1., a) + .16 * f * a) + (gl * sh + rim * .10) * vec3(.85, .93, 1.) * a;
  return vec4(col, 1.);
}
void main(){
  vec2 fc = gl_FragCoord.xy; vec3 acc = vec3(0.); float cov = 0.;
  for (int i = 0; i < 9; i++) { vec2 j = (vec2(float(i % 3), float(i / 3)) - 1.) / 3.; vec4 c = trace(fc + j); if (c.a > .5) { vec3 x = c.rgb / (1. + c.rgb * .22); acc += pow(max(x * 1.12, 0.), vec3(.80)); cov += 1.; } }
  // the background of the other clips: dark violet blue to dark teal, eight tones with an ordered dither between them, cells of 3 px
  vec2 cell = floor(fc / 3.), q = cell * 3. / uRes; float g = sat(q.x * .72 + q.y * .30 + .05 - .28 * length((q - vec2(.86, .62)) * vec2(.9, .7))), st = 7.; g = floor(g * st + bayer(cell)) / st;
  vec3 bg = mix(vec3(.098, .098, .145), vec3(.122, .245, .258), g);
  o = vec4(mix(bg, cov > 0. ? acc / cov : bg, cov / 9.), 1.);
}
