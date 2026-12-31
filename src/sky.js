import * as THREE from 'three';

/* ================= Painted sky ================= */
// The blue with soft fair-weather clouds is painted once on the graphics card into a picture that then
// just turns slowly around the world, so it costs next to nothing while driving.
function skyMaterial(tex) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { map: { value: tex }, shift: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    // the picture spans the full turn and the upper half of the sky; below the horizon it stays at its edge
    fragmentShader: `uniform sampler2D map; uniform float shift; varying vec3 vP;
      void main(){ vec3 d = normalize(vP); float a = atan(d.z, d.x) / 6.2831853;
        vec2 uv = vec2(a + shift, clamp(d.y, 0.002, 0.998));
        // the seam where the angle jumps must not pick the smallest mip level
        gl_FragColor = vec4(texture2D(map, uv).rgb, 1.0); }`,
  });
}
function paintSky(renderer, th, sunDir) {
  const rt = new THREE.WebGLRenderTarget(2048, 1024, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false });
  rt.texture.wrapS = THREE.RepeatWrapping;
  const c = (h) => new THREE.Color(h);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, fog: false,
    uniforms: { top: { value: c(th.sky[0]) }, mid: { value: c(th.sky[1]) }, bot: { value: c(th.sky[2]) }, sun: { value: sunDir }, amount: { value: th.clouds },
      glow: { value: c(th.glow || 0xffdb9e) }, halo: { value: th.halo || 1 }, white: { value: c(th.cloudy ? th.cloudy[0] : 0xfffcf7) }, grey: { value: c(th.cloudy ? th.cloudy[1] : 0xbdcce0) }, night: { value: th.night || 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `precision highp float; uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform vec3 sun; uniform float amount;
      uniform vec3 glow; uniform float halo; uniform vec3 white; uniform vec3 grey; uniform float night; varying vec2 vU;
      float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float fbm(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * n3(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
      // clouds lie on a flat layer overhead, so they get smaller and closer together towards the horizon
      float cover(vec3 d){ vec3 p = vec3(d.x, 0.0, d.z) / (d.y + 0.16) * 1.15; float big = n3(p * 0.7 + 3.0);
        return smoothstep(0.45, 0.7, amount + fbm(p * 1.5 + 11.0) + (big - 0.5) * 0.35); }
      // the night sky: stars and the curtains of the northern lights
      vec3 lights(vec3 d, float y, float a){
        vec3 q = d * 210.0, cell = floor(q); float st = hash(cell + 3.0);
        vec3 c = vec3(0.95, 0.97, 1.0) * step(0.9965, st) * smoothstep(0.62, 0.1, length(fract(q) - 0.5)) * (0.4 + 0.6 * hash(cell + 9.0)) * smoothstep(0.1, 0.35, y);
        vec2 ring = vec2(cos(a), sin(a));
        for (int i = 0; i < 2; i++) { float k = float(i);
          float foot = 0.2 + k * 0.15 + 0.13 * (n3(vec3(ring * 1.7, k * 7.0)) - 0.5) * 2.0 + 0.03 * sin(a * 9.0 + k), up = y - foot;
          float ray = 0.35 + 0.65 * n3(vec3(ring * 26.0, k * 3.0 + y * 0.6)), on = smoothstep(0.3, 0.68, n3(vec3(ring * 1.3 + 5.0, k * 4.0)));
          float v = smoothstep(-0.012, 0.03, up) * exp(-max(0.0, up) * (7.0 + 5.0 * ray)) * ray * on;
          c += mix(vec3(0.12, 0.95, 0.55), vec3(0.55, 0.3, 0.95), smoothstep(0.03, 0.3, up)) * v * (0.85 - k * 0.25); }
        return c;
      }
      void main(){
        float a = vU.x * 6.2831853, y = vU.y, r = sqrt(max(0.0, 1.0 - y * y));
        vec3 d = vec3(cos(a) * r, y, sin(a) * r);
        vec3 c = mix(mid, top, pow(clamp(y * 1.7, 0.0, 1.0), 0.65)); c = mix(bot, c, smoothstep(0.0, 0.2, y));
        float s = max(0.0, dot(d, sun));
        c += glow * (pow(s, 7.0) * 0.16 * halo + pow(s, 90.0) * 0.35);
        if (night > 0.0) c += lights(d, y, a) * night;
        float k = cover(d), lit = clamp(k - cover(normalize(d + sun * 0.11)), -1.0, 1.0);
        vec3 cloud = mix(grey, white, clamp(0.72 + lit * 0.9 - k * 0.22, 0.0, 1.0));
        c = mix(c, cloud, k * 0.94 * smoothstep(0.02, 0.16, y));
        c = mix(c, vec3(1.0, 0.98, 0.9), smoothstep(0.9993, 0.9997, s));
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  const sc = new THREE.Scene(), cam = new THREE.Camera(), old = renderer.getRenderTarget();
  quad.frustumCulled = false; sc.add(quad);
  renderer.setRenderTarget(rt); renderer.render(sc, cam); renderer.setRenderTarget(old);
  quad.geometry.dispose(); quad.material.dispose();
  return rt.texture;
}
// What the world is lit by and what shiny things reflect: that sky above and a soft green below
function skyLight(renderer, tex, ground) {
  const sc = new THREE.Scene();
  const m = skyMaterial(tex);
  m.uniforms.ground = { value: new THREE.Color(ground).convertSRGBToLinear() };
  m.fragmentShader = `uniform sampler2D map; uniform vec3 ground; varying vec3 vP;
    void main(){ vec3 d = normalize(vP); vec3 c = pow(texture2D(map, vec2(atan(d.z, d.x) / 6.2831853, max(d.y, 0.002))).rgb, vec3(2.2));
      gl_FragColor = vec4(mix(ground, c, smoothstep(-0.03, 0.03, d.y)), 1.0);
      #include <encodings_fragment>
    }`;
  sc.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), m));
  const gen = new THREE.PMREMGenerator(renderer), rt = gen.fromScene(sc, 0.02, 0.1, 100);
  gen.dispose();
  return rt.texture;
}

export { skyMaterial, paintSky, skyLight };
