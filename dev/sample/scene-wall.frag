#version 300 es
// The clip "wall" (make-wall.mjs), the look of scene.frag: the rod comes out of a round hole in a wall and the sleeve covers its free end. After the owner's picture: an off-white capsule with a fine dark grid, a blue-gray sleeve with a thick, rounded rim and a
// fine light grid, soft light, a dark teal background in an ordered dither. Every frame is a pure function of its uniforms.
precision highp float;
uniform vec2 uRes; uniform float uLip, uLen, uSh;   // where the sleeve begins (the wall's face is y = 0), how far the rod stands out, the sleeve's length
uniform vec3 uEye, uS, uV, uC, uL, uF; uniform float uTan; uniform float uId;   // camera: eye, right, up, back; the two lights; tan(fov / 2); part numbers in place of colors
out vec4 o;
const vec3 WALL = vec3(2.35, .20, 2.0); const float HOLE = .67, R = .56, SI = .605, SO = .93, RIM = .085, PI = 3.14159265;
float sat(float x){ return clamp(x, 0., 1.); }
float h1(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h1(i), h1(i + vec3(1,0,0)), f.x), mix(h1(i + vec3(0,1,0)), h1(i + vec3(1,1,0)), f.x), f.y), mix(mix(h1(i + vec3(0,0,1)), h1(i + vec3(1,0,1)), f.x), mix(h1(i + vec3(0,1,1)), h1(i + vec3(1,1,1)), f.x), f.y), f.z); }
float bayer(vec2 p){ ivec2 i = ivec2(floor(p)) & 7; int v = 0, x = i.x ^ i.y, y = i.y; for (int k = 0; k < 3; k++) v = (v << 2) | (((x >> k) & 1) << 1) | ((y >> k) & 1); return (float(v) + .5) / 64.; }
// the rod's axis is y; it goes on behind the wall; the sleeve's outer end is closed
float dRod(vec3 p){ p.y -= clamp(p.y, -1.2, uLen - R); return length(p) - R; }
float dSleeve(vec3 p){ float rho = length(p.xz), y = p.y - uLip; vec2 d = abs(vec2(rho, y - uSh * .5)) - vec2(SO, uSh * .5) + RIM; float a = length(max(d, 0.)) + min(max(d.x, d.y), 0.) - RIM;
  vec2 q = vec2(rho - (SI + SO) * .5, y - uSh * .5); d = abs(q) - vec2((SO - SI) * .5, uSh * .5) + RIM; float b = length(max(d, 0.)) + min(max(d.x, d.y), 0.) - RIM; return min(b, max(a, uSh - .2 - y)); }
float rbox(vec3 p, vec3 b, float r){ vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
float dWall(vec3 p){ return max(rbox(p + vec3(0., WALL.y, 0.), WALL, .09), HOLE - length(p.xz)); }
vec2 map(vec3 p){ vec2 d = vec2(dRod(p), 1.); float s = dSleeve(p), w = dWall(p); if (s < d.x) d = vec2(s, 2.); if (w < d.x) d = vec2(w, 3.); return d; }
vec3 nrm(vec3 p){ vec2 e = vec2(.0012, 0.); return normalize(vec3(map(p + e.xyy).x - map(p - e.xyy).x, map(p + e.yxy).x - map(p - e.yxy).x, map(p + e.yyx).x - map(p - e.yyx).x)); }
float line(float d, float w){ return 1. - smoothstep(w * .55, w * 1.45, d); }
float per(float x, float n){ return abs(fract(x * n + .5) - .5) / n; }
// grid lines of constant width on the screen: w = half a line in world units at this distance
float gridOf(vec3 p, vec3 n, float id, float w, out vec3 key){
  float a = atan(p.x, p.z) / (2. * PI), rho = length(p.xz);
  if (id < 1.5) { float y = p.y, s = y > uLen - R ? uLen - R + R * asin(clamp((y - uLen + R) / R, -1., 1.)) : y;
    key = vec3(a * 36., s * 6.1, 1.); return max(line(per(a, 36.) * 2. * PI * rho, w) * smoothstep(.04, .10, rho / R), line(per(s, 6.1), w)); }
  if (id < 2.5) { float y = p.y - uLip; float side = step(.5, abs(n.y)); float l1 = line(per(a, 40.) * 2. * PI * rho, w), l2 = mix(line(per(y, 5.1), w), line(per(rho - SI, 1. / .1083), w), side); key = vec3(a * 40., mix(y, rho * 3., side) * 5., 2.); return max(l1, l2); }
  vec3 q = p, an = abs(n); vec2 uv = an.y > an.x && an.y > an.z ? q.xz : an.x > an.z ? q.zy : q.xy; key = vec3(uv * 2.1, id + (an.y > .5 ? .3 : .0)); return max(line(per(uv.x, 2.1), w), line(per(uv.y, 2.1), w)); }
float ao(vec3 p, vec3 n){ float s = 0., k = 1.; for (int i = 1; i <= 5; i++) { float h = .07 * float(i); s += (h - map(p + n * h).x) * k; k *= .72; } return sat(1. - 1.55 * s); }
float shadow(vec3 p, vec3 l){ float t = .05, r = 1.; for (int i = 0; i < 26; i++) { float d = map(p + l * t).x; r = min(r, 7. * d / t); t += clamp(d, .04, .4); if (r < .01 || t > 6.) break; } return sat(r); }
vec4 trace(vec2 px){
  vec2 u = (px * 2. - uRes) / uRes.y;
  vec3 rd = normalize(-uC / uTan + uS * u.x + uV * u.y), ro = uEye;
  float t = 0.; vec2 h = vec2(0.); bool hit = false; for (int i = 0; i < 140; i++) { h = map(ro + rd * t); if (h.x < .0006 * t) { hit = true; break; } t += h.x * .96; if (t > 40.) break; }
  if (!hit) return vec4(0.);
  vec3 p = ro + rd * t, n = nrm(p); float id = h.y, w2 = .00086 * t * uTan * 2.05; if (uId > .5) return vec4(vec3(id / 10.), 1.); vec3 key; float g = gridOf(p, n, id, w2, key);
  vec3 base = id < 1.5 ? vec3(.80, .80, .775) : id < 2.5 ? vec3(.315, .425, .560) : vec3(.40, .41, .43);
  vec3 ln = id < 1.5 ? base * .28 : mix(base, vec3(.86, .92, .98), id < 2.5 ? .78 : .16);
  // a quiet tone of its own in every patch of the surface: soft mottling plus a little per cell, which stays on the surface as it moves
  vec3 sp = id > 1.5 && id < 2.5 ? p - vec3(0., uLip, 0.) : p; float m = vn(sp * 5.) * .6 + vn(sp * 13.) * .4, c = h1(vec3(floor(key.xy + .5), key.z)); base *= .93 + .11 * m + .05 * (c - .5);
  float a = ao(p, n), sh = mix(.45, 1., shadow(p + n * .01, uL)), k = sat(dot(n, uL) * .62 + .38), f = sat(dot(n, uF)); k *= k;
  vec3 hv = normalize(uL - rd); float gl = pow(sat(dot(n, hv)), 22.) * .20 + pow(sat(dot(n, hv)), 90.) * .10, rim = pow(1. - sat(-dot(n, rd)), 3.5);
  vec3 alb = mix(base, ln, g * (id < 1.5 ? .82 : .80));
  vec3 col = alb * (.17 * a + 1.02 * k * sh * mix(.6, 1., a) + .16 * f * a) + (gl * sh + rim * .10) * vec3(.85, .93, 1.) * a;
  if (id < 1.5) { float in_ = smoothstep(-.02, .16, uLip - p.y) * smoothstep(-.30, .02, p.y); col *= mix(.10, 1., in_); }
  return vec4(col, 1.);
}
void main(){
  vec2 fc = gl_FragCoord.xy; if (uId > .5) { o = vec4(trace(fc).rgb, 1.); return; } vec3 acc = vec3(0.); float cov = 0.;
  for (int i = 0; i < 9; i++) { vec2 j = (vec2(float(i % 3), float(i / 3)) - 1.) / 3.; vec4 c = trace(fc + j); if (c.a > .5) { vec3 x = c.rgb / (1. + c.rgb * .22); acc += pow(max(x * 1.12, 0.), vec3(.80)); cov += 1.; } }
  // background: dark violet blue on the left to dark teal on the right, eight tones with an ordered dither between them, cells of 3 px
  vec2 cell = floor(fc / 3.), q = cell * 3. / uRes; float g = sat(q.x * .72 + q.y * .30 + .05 - .28 * length((q - vec2(.86, .62)) * vec2(.9, .7))), st = 7.; g = floor(g * st + bayer(cell)) / st;
  vec3 bg = mix(vec3(.098, .098, .145), vec3(.122, .245, .258), g);
  o = vec4(mix(bg, cov > 0. ? acc / cov : bg, cov / 9.), 1.);
}
