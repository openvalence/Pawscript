#version 300 es
// The rod and the sleeve, after the owner's picture: an off-white capsule with a fine dark grid, a blue-gray sleeve with a thick, rounded rim and a
// fine light grid, soft light, a dark teal background in an ordered dither. Every frame is a pure function of its uniforms.
precision highp float;
uniform vec2 uRes; uniform float uPos;       // 100 = the rod is free, 0 = all the way in
uniform float uRodY, uLen, uSh;               // the rod's foot, its length, the sleeve's length
uniform vec3 uEye, uS, uV, uC, uL, uF; uniform float uTan; uniform vec2 uOff;   // camera: eye, right, up, back; the two lights; tan(fov / 2); a shift of the picture in px (the background goes along)
uniform vec3 uBox; uniform vec4 uPanel, uBar; uniform vec2 uCube; uniform float uFlash, uInk, uId;   // the blocks' half size (0 = none), panel (y, half width, half height, on), bar (x, y, on, angle), cube alone (on, angle), a flash of the sleeve's grid, flat ink look, part numbers in place of colors
out vec4 o;
const float R = .56, SI = .605, SO = .93, RIM = .085, PI = 3.14159265;
float sat(float x){ return clamp(x, 0., 1.); }
float h1(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h1(i), h1(i + vec3(1,0,0)), f.x), mix(h1(i + vec3(0,1,0)), h1(i + vec3(1,1,0)), f.x), f.y), mix(mix(h1(i + vec3(0,0,1)), h1(i + vec3(1,0,1)), f.x), mix(h1(i + vec3(0,1,1)), h1(i + vec3(1,1,1)), f.x), f.y), f.z); }
float bayer(vec2 p){ ivec2 i = ivec2(floor(p)) & 7; int v = 0, x = i.x ^ i.y, y = i.y; for (int k = 0; k < 3; k++) v = (v << 2) | (((x >> k) & 1) << 1) | ((y >> k) & 1); return (float(v) + .5) / 64.; }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
// the rod's axis is y; its foot (the end that stays outside) at uRodY, its other end at uRodY + uLen; the sleeve's lip where the rod disappears
float lipY(){ return uRodY + uLen * uPos / 100.; }
float dRod(vec3 p){ p.y -= clamp(p.y, uRodY + R, uRodY + uLen - R); return length(p) - R; }
float dSleeve(vec3 p){ vec2 q = vec2(length(p.xz) - (SI + SO) * .5, p.y - lipY() - uSh * .5); vec2 d = abs(q) - vec2((SO - SI) * .5, uSh * .5) + RIM; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - RIM; }
float rbox(vec3 p, vec3 b, float r){ vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
vec3 cLow(){ return vec3(0., uRodY - .30, 0.); } vec3 cUp(){ return vec3(0., lipY() + uSh + .45, 0.); }
vec2 map(vec3 p){
  if (uCube.x > .5) { p.xz *= rot(uCube.y); p.xy *= rot(.5); return vec2(rbox(p, vec3(1.15), .16), 7.); }
  vec2 d = vec2(dRod(p), 1.); float s = dSleeve(p); if (s < d.x) d = vec2(s, 2.);
  if (uBox.x > 0.) { float a = rbox(p - cLow(), uBox, .26), b = rbox(p - cUp(), uBox, .26); if (a < d.x) d = vec2(a, 3.); if (b < d.x) d = vec2(b, 4.); }
  if (uPanel.w > .5) { float a = rbox(p - vec3(0., uPanel.x, 1.75), vec3(uPanel.yz, .05), .04); if (a < d.x) d = vec2(a, 5.); }
  if (uBar.z > .5) { vec3 q = p - vec3(uBar.x, uBar.y, 1.7); q.xy *= rot(uBar.w); q.x -= clamp(q.x, -14., 14.); float a = length(q * vec3(1., 1., 2.)) * .5 - .45; a = max(a, abs(q.y) - .86); if (a < d.x) d = vec2(a, 6.); }
  return d; }
vec3 nrm(vec3 p){ vec2 e = vec2(.0012, 0.); return normalize(vec3(map(p + e.xyy).x - map(p - e.xyy).x, map(p + e.yxy).x - map(p - e.yxy).x, map(p + e.yyx).x - map(p - e.yyx).x)); }
float line(float d, float w){ return 1. - smoothstep(w * .55, w * 1.45, d); }
float per(float x, float n){ return abs(fract(x * n + .5) - .5) / n; }
// grid lines of constant width on the screen: w = half a line in world units at this distance
float gridOf(vec3 p, vec3 n, float id, float w, out vec3 key){
  float a = atan(p.x, p.z) / (2. * PI), rho = length(p.xz);
  if (id < 1.5) { float y = p.y - uRodY, s = y < R ? R * acos(clamp((R - y) / R, -1., 1.)) : y > uLen - R ? R * PI * .5 + (uLen - 2. * R) + R * asin(clamp((y - uLen + R) / R, -1., 1.)) : R * PI * .5 + y - R;
    key = vec3(a * 36., s * 6.1, 1.); return max(line(per(a, 36.) * 2. * PI * rho, w) * smoothstep(.04, .10, rho / R), line(per(s, 6.1), w)); }
  if (id < 2.5) { float y = p.y - lipY(); float side = step(.5, abs(n.y)); float l1 = line(per(a, 40.) * 2. * PI * rho, w), l2 = mix(line(per(y, 5.1), w), line(per(rho - SI, 1. / .1083), w), side); key = vec3(a * 40., mix(y, rho * 3., side) * 5., 2.); return max(l1, l2); }
  if (id < 6.5 && id > 4.5) { key = vec3(0., 0., id); return 0.; }   // the panel and the bar are plain
  if (id > 6.5) { p.xz *= rot(uCube.y); p.xy *= rot(.5); n.xz *= rot(uCube.y); n.xy *= rot(.5); }
  vec3 q = id < 3.5 ? p - cLow() : id < 4.5 ? p - cUp() : p; vec3 an = abs(n); vec2 uv = an.y > an.x && an.y > an.z ? q.xz : an.x > an.z ? q.zy : q.xy; key = vec3(uv * 4.2, id + (an.y > .5 ? .3 : .0)); return max(line(per(uv.x, 4.2), w), line(per(uv.y, 4.2), w)); }
float ao(vec3 p, vec3 n){ float s = 0., k = 1.; for (int i = 1; i <= 5; i++) { float h = .07 * float(i); s += (h - map(p + n * h).x) * k; k *= .72; } return sat(1. - 1.55 * s); }
float shadow(vec3 p, vec3 l){ float t = .05, r = 1.; for (int i = 0; i < 26; i++) { float d = map(p + l * t).x; r = min(r, 7. * d / t); t += clamp(d, .04, .4); if (r < .01 || t > 6.) break; } return sat(r); }
vec4 trace(vec2 px){
  vec2 u = ((px - uOff) * 2. - uRes) / uRes.y;
  vec3 rd = normalize(-uC / uTan + uS * u.x + uV * u.y), ro = uEye;
  float t = 0.; vec2 h = vec2(0.); bool hit = false; for (int i = 0; i < 140; i++) { h = map(ro + rd * t); if (h.x < .0006 * t) { hit = true; break; } t += h.x * .96; if (t > 40.) break; }
  if (!hit) return vec4(0.);
  vec3 p = ro + rd * t, n = nrm(p); float id = h.y, w2 = .00086 * t * uTan * 2.05; if (uId > .5) return vec4(vec3(id / 10.), 1.); vec3 key; float g = gridOf(p, n, id, w2, key);
  vec3 base = id < 1.5 ? vec3(.80, .80, .775) : id < 2.5 ? vec3(.315, .425, .560) : id < 3.5 ? vec3(.62, .62, .60) : id < 4.5 ? vec3(.26, .35, .47) : id < 6.5 ? vec3(.40, .41, .43) : vec3(.52, .47, .60);
  vec3 ln = id < 1.5 || (id > 2.5 && id < 3.5) ? base * .28 : mix(base, vec3(.86, .92, .98), .78);
  // a quiet tone of its own in every patch of the surface: soft mottling plus a little per cell, which stays on the surface as it moves
  vec3 sp = id < 1.5 || (id > 2.5 && id < 3.5) ? p - vec3(0., uRodY, 0.) : id < 4.5 ? p - vec3(0., lipY(), 0.) : p * .4; float m = vn(sp * 5.) * .6 + vn(sp * 13.) * .4, c = h1(vec3(floor(key.xy + .5), key.z)); base *= .93 + .11 * m + .05 * (c - .5);
  vec3 lc = vec3(0.); vec2 r2 = vec2(0.);
  float a = ao(p, n), sh = mix(.45, 1., shadow(p + n * .01, uL)), k = sat(dot(n, uL) * .62 + .38), f = sat(dot(n, uF)); k *= k;
  vec3 hv = normalize(uL - rd); float gl = pow(sat(dot(n, hv)), 22.) * .20 + pow(sat(dot(n, hv)), 90.) * .10, rim = pow(1. - sat(-dot(n, rd)), 3.5);
  vec3 alb = mix(base, ln, g * (id < 1.5 ? .82 : .80)); if (id > 1.5 && id < 2.5) alb = mix(alb, vec3(1.), uFlash * (.35 + .65 * g));
  vec3 col = alb * (.17 * a + 1.02 * k * sh * mix(.6, 1., a) + .16 * f * a) + (gl * sh + rim * .10) * vec3(.85, .93, 1.) * a;
  if (id < 1.5) { float in_ = smoothstep(-.02, .16, lipY() - p.y); col *= mix(.10, 1., in_); }
  if (uInk > .5) { float q = floor(sat(k * sh * a) * 3. + .35) / 3.; col = mix(alb * .42, alb * 1.05, q); if (-dot(n, rd) < .22) col = vec3(.02); }
  return vec4(col, 1.);
}
void main(){
  vec2 fc = gl_FragCoord.xy; if (uId > .5) { o = vec4(trace(fc).rgb, 1.); return; } vec3 acc = vec3(0.); float cov = 0.;
  for (int i = 0; i < 9; i++) { vec2 j = (vec2(float(i % 3), float(i / 3)) - 1.) / 3.; vec4 c = trace(fc + j); if (c.a > .5) { vec3 x = c.rgb / (1. + c.rgb * .22); acc += pow(max(x * 1.12, 0.), vec3(.80)); cov += 1.; } }
  // background: dark violet blue on the left to dark teal on the right, eight tones with an ordered dither between them, cells of 3 px
  vec2 cell = floor((fc - floor(uOff + .5)) / 3.), q = cell * 3. / uRes; float g = sat(q.x * .72 + q.y * .30 + .05 - .28 * length((q - vec2(.86, .62)) * vec2(.9, .7))), st = 7.; g = floor(g * st + bayer(cell)) / st;
  vec3 bg = mix(vec3(.098, .098, .145), vec3(.122, .245, .258), g);
  o = vec4(mix(bg, cov > 0. ? acc / cov : bg, cov / 9.), 1.);
}
