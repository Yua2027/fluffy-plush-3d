import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { createStudioFloorTextures } from '../character/furTextures.js';

/**
 * Curated HDR Global Illumination Studio Presets.
 * Every preset drives:
 * 1) Procedural Float/HalfFloat HDR equirectangular studio map -> PMREM IBL (scene.environment)
 * 2) Physical RectAreaLight softboxes + PCFSoft shadow-casting Key Light
 * 3) Upward floor bounce indirect lights + Hemisphere GI
 * 4) Matching studio cyclorama backdrop & custom plush fur GI uniforms
 */
export const STUDIO_MOODS = {
  studio: {
    name: 'Studio',
    bgHex: 0xf6f4f0,
    floorHex: 0xf6f3ee,
    exposure: 1.04,
    // HDR equirectangular panel energies (true HDR > 1.0!)
    env: {
      zenith: [1.15, 1.13, 1.10],
      horizon: [1.05, 1.01, 0.96],
      floorBounce: [0.95, 0.89, 0.82],
      // Softbox cards: [azimuthRad, elevRad, angularWidth, angularHeight, r, g, b (HDR linear)]
      panels: [
        // Main large warm-white key octabox (front-left-high) -> crisp eye catchlight!
        { az: -0.62, el: 0.62, w: 0.36, h: 0.30, color: [7.8, 7.5, 7.0] },
        // Secondary overhead studio diffuser
        { az: 0.15, el: 1.24, w: 0.85, h: 0.50, color: [4.2, 4.15, 4.05] },
        // Cool-neutral right fill bounce card (subtle warm-cool tonal depth)
        { az: 0.95, el: 0.32, w: 0.65, h: 0.55, color: [2.7, 2.85, 3.05] },
        // Back-top halo rim softbox (illuminates fuzzy cream fur silhouette!)
        { az: Math.PI + 0.18, el: 0.58, w: 0.95, h: 0.38, color: [6.5, 6.2, 5.7] },
        // Low front fill reflector (softens under-chin & belly)
        { az: 0.0, el: -0.22, w: 0.95, h: 0.35, color: [1.65, 1.54, 1.40] },
      ],
    },
    lights: {
      keyPos: [-2.4, 3.8, 2.9],
      keyColor: 0xfff8ee,
      keyIntensity: 1.95,
      fillPos: [3.2, 2.1, 2.2],
      fillColor: 0xeef4ff,
      fillIntensity: 0.72,
      rimPos: [0.5, 3.1, -3.4],
      rimColor: 0xfff3e0,
      rimIntensity: 1.45,
      hemiSky: 0xfffaf3,
      hemiGround: 0xe8d7c3,
      hemiIntensity: 1.05,
      floorBounceColor: 0xf7e6cf,
      floorBounceIntensity: 0.85,
      rectKeyIntensity: 3.4,
      rectKeyColor: 0xfff7ec,
      rectRimIntensity: 2.6,
      rectRimColor: 0xfff2df,
    },
    furGI: {
      keyColor: new THREE.Color(1.18, 1.11, 1.00),
      fillColor: new THREE.Color(0.58, 0.59, 0.61),
      rimColor: new THREE.Color(1.32, 1.24, 1.10),
      skyColor: new THREE.Color(0.84, 0.80, 0.75),
      floorBounceColor: new THREE.Color(0.78, 0.68, 0.56),
      ambientStrength: 1.06,
      rimStrength: 0.78,
    },
    contactShadowOpacity: 0.42,
  },

  golden: {
    name: 'Golden',
    bgHex: 0xf3eadf,
    floorHex: 0xf2e6d8,
    exposure: 1.02,
    env: {
      zenith: [0.88, 0.95, 1.12],
      horizon: [1.18, 0.96, 0.76],
      floorBounce: [0.98, 0.79, 0.62],
      panels: [
        // Low golden afternoon sun window
        { az: -0.92, el: 0.40, w: 0.34, h: 0.32, color: [10.5, 7.6, 4.6] },
        // Warm ceiling bounce
        { az: 0.0, el: 1.25, w: 0.90, h: 0.45, color: [2.8, 2.6, 2.4] },
        // Cool sky window opposite
        { az: 1.15, el: 0.45, w: 0.75, h: 0.55, color: [2.1, 2.65, 3.5] },
        // Golden rim flare
        { az: Math.PI - 0.35, el: 0.42, w: 0.80, h: 0.34, color: [8.8, 6.4, 3.9] },
        // Warm sunlit floor bounce
        { az: -0.4, el: -0.25, w: 1.0, h: 0.35, color: [2.1, 1.62, 1.18] },
      ],
    },
    lights: {
      keyPos: [-3.2, 2.3, 2.5],
      keyColor: 0xffd29e,
      keyIntensity: 2.35,
      fillPos: [3.2, 2.6, 1.8],
      fillColor: 0xd4e5ff,
      fillIntensity: 0.85,
      rimPos: [-1.1, 2.4, -3.2],
      rimColor: 0xffc98b,
      rimIntensity: 1.9,
      hemiSky: 0xffe9cf,
      hemiGround: 0xdcb995,
      hemiIntensity: 0.95,
      floorBounceColor: 0xf7cfa4,
      floorBounceIntensity: 1.05,
      rectKeyIntensity: 3.8,
      rectKeyColor: 0xffcf99,
      rectRimIntensity: 3.1,
      rectRimColor: 0xffc685,
    },
    furGI: {
      keyColor: new THREE.Color(1.22, 0.92, 0.64),
      fillColor: new THREE.Color(0.42, 0.52, 0.68),
      rimColor: new THREE.Color(1.38, 1.00, 0.65),
      skyColor: new THREE.Color(0.66, 0.66, 0.72),
      floorBounceColor: new THREE.Color(0.78, 0.58, 0.40),
      ambientStrength: 0.90,
      rimStrength: 0.85,
    },
    contactShadowOpacity: 0.44,
  },

  cozy: {
    name: 'Cozy',
    bgHex: 0x26201c,
    floorHex: 0x3b312a,
    exposure: 1.06,
    env: {
      zenith: [0.22, 0.19, 0.18],
      horizon: [0.34, 0.27, 0.22],
      floorBounce: [0.30, 0.23, 0.17],
      panels: [
        // Warm desk lamp softbox
        { az: -0.78, el: 0.54, w: 0.32, h: 0.28, color: [9.2, 6.8, 4.4] },
        // Soft overhead warm gallery spot
        { az: 0.1, el: 1.25, w: 0.55, h: 0.40, color: [2.1, 1.8, 1.5] },
        // Dim moody cool slate bounce
        { az: 1.15, el: 0.35, w: 0.70, h: 0.55, color: [0.85, 0.98, 1.25] },
        // Crisp warm rim highlight outlining the fluffy silhouette
        { az: Math.PI + 0.3, el: 0.52, w: 0.78, h: 0.32, color: [8.2, 6.2, 4.2] },
        // Warm tabletop bounce
        { az: 0.0, el: -0.25, w: 0.95, h: 0.35, color: [0.95, 0.74, 0.54] },
      ],
    },
    lights: {
      keyPos: [-2.6, 3.0, 2.6],
      keyColor: 0xffd5a6,
      keyIntensity: 2.2,
      fillPos: [3.2, 1.9, 1.9],
      fillColor: 0x99b3d6,
      fillIntensity: 0.52,
      rimPos: [1.0, 2.8, -3.1],
      rimColor: 0xffcf96,
      rimIntensity: 2.1,
      hemiSky: 0x5c4c40,
      hemiGround: 0x3d2f24,
      hemiIntensity: 0.72,
      floorBounceColor: 0xd9a77a,
      floorBounceIntensity: 0.65,
      rectKeyIntensity: 3.4,
      rectKeyColor: 0xffcfa0,
      rectRimIntensity: 3.4,
      rectRimColor: 0xffc482,
    },
    furGI: {
      keyColor: new THREE.Color(1.16, 0.89, 0.62),
      fillColor: new THREE.Color(0.24, 0.29, 0.38),
      rimColor: new THREE.Color(1.36, 1.02, 0.68),
      skyColor: new THREE.Color(0.32, 0.28, 0.26),
      floorBounceColor: new THREE.Color(0.42, 0.31, 0.22),
      ambientStrength: 0.72,
      rimStrength: 0.95,
    },
    contactShadowOpacity: 0.58,
  },
};

/**
 * Generates a true floating-point HDR Equirectangular DataTexture for PMREM IBL.
 * Uses FloatType (or HalfFloatType fallback via DataUtils) with true HDR radiance > 1.0
 * so specular reflections in the glossy black bead eyes and fur sheen have real photographic dynamic range.
 */
function createProceduralHDREnvironment(envCfg, width = 256, height = 128) {
  const data = new Float32Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    // v = 0 at bottom (south pole) -> v = 1 at top (north pole) in DataTexture!
    const v = (y + 0.5) / height;
    const el = (v - 0.5) * Math.PI; // -PI/2 .. +PI/2
    const cosEl = Math.cos(el);
    const sinEl = Math.sin(el);

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const az = (u - 0.5) * Math.PI * 2.0; // -PI .. +PI

      // Smooth sky -> horizon -> studio floor gradient (hemispherical GI base)
      let r, g, b;
      if (sinEl >= 0.0) {
        const t = Math.pow(sinEl, 0.65);
        r = THREE.MathUtils.lerp(envCfg.horizon[0], envCfg.zenith[0], t);
        g = THREE.MathUtils.lerp(envCfg.horizon[1], envCfg.zenith[1], t);
        b = THREE.MathUtils.lerp(envCfg.horizon[2], envCfg.zenith[2], t);
      } else {
        const t = Math.pow(-sinEl, 0.55);
        r = THREE.MathUtils.lerp(envCfg.horizon[0], envCfg.floorBounce[0], t);
        g = THREE.MathUtils.lerp(envCfg.horizon[1], envCfg.floorBounce[1], t);
        b = THREE.MathUtils.lerp(envCfg.horizon[2], envCfg.floorBounce[2], t);
      }

      // Add physical HDR studio softbox panels with smooth super-elliptical feathering
      for (let i = 0; i < envCfg.panels.length; i++) {
        const p = envCfg.panels[i];
        // Angular wrap difference in azimuth
        let dAz = az - p.az;
        while (dAz > Math.PI) dAz -= Math.PI * 2;
        while (dAz < -Math.PI) dAz += Math.PI * 2;

        // Compensate horizontal angular stretch near poles
        const nx = (dAz * Math.max(0.28, cosEl)) / p.w;
        const ny = (el - p.el) / p.h;

        // Softbox super-ellipse falloff (crisp bright core + silky feathered diffuser edge)
        const d = Math.pow(Math.abs(nx), 3.2) + Math.pow(Math.abs(ny), 3.2);
        if (d < 2.2) {
          const soft = Math.exp(-d * d * 1.45);
          // Subtle softbox center-hotness (realistic photographic diffuser falloff)
          const core = 0.78 + 0.22 * Math.exp(-d * 1.6);
          const w = soft * core;
          r += p.color[0] * w;
          g += p.color[1] * w;
          b += p.color[2] * w;
        }
      }

      const idx = (y * width + x) * 4;
      data[idx + 0] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 1.0;
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a seamless analytical dual-foot + body contact AO shadow plane directly at y = 0.0015.
 * Eliminates any "CG floating" illusion by rendering physically grounded multi-radius
 * indirect occlusion right where the two plush soles press into the studio cyclorama.
 */
function createContactShadowMesh() {
  const geo = new THREE.PlaneGeometry(3.2, 3.2);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uOpacity: { value: 0.38 },
      uShadowTint: { value: new THREE.Color(0.24, 0.17, 0.12) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vWorldXZ;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldXZ = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uShadowTint;
      varying vec2 vWorldXZ;

      // Smooth ellipse distance for grounded plush foot soles
      float footAO(vec2 p, vec2 center, vec2 radii, float blur) {
        vec2 q = (p - center) / radii;
        float d = length(q);
        return 1.0 - smoothstep(0.52, 1.0 + blur, d);
      }

      void main() {
        vec2 p = vWorldXZ;

        // 1. Tight contact occlusion directly under left & right plush soles
        // Feet centers match characterBuilder.js: x = ±0.195, z = +0.025, radii ~(0.155, 0.185)
        float leftTight  = footAO(p, vec2(-0.195, 0.025), vec2(0.165, 0.20), 0.34);
        float rightTight = footAO(p, vec2( 0.195, 0.025), vec2(0.165, 0.20), 0.34);

        // 2. Soft penumbra halo right around each foot base
        float leftSoft  = footAO(p, vec2(-0.195, 0.025), vec2(0.25, 0.29), 0.72);
        float rightSoft = footAO(p, vec2( 0.195, 0.025), vec2(0.25, 0.29), 0.72);

        // 3. Broad hemispherical GI occlusion from plump torso & hanging arms overhead
        float bodyBroad = footAO(p, vec2(0.02, -0.02), vec2(0.86, 0.76), 0.95);

        // 4. Subtle directional key offset soft ground cast
        float keyCast = footAO(p, vec2(0.18, -0.14), vec2(0.74, 0.62), 0.95);

        float tight = clamp(leftTight + rightTight, 0.0, 1.0);
        float penumbra = clamp(leftSoft + rightSoft, 0.0, 1.0);

        float ao = clamp(
          tight * 0.78 +
          penumbra * 0.34 +
          bodyBroad * 0.22 +
          keyCast * 0.14,
          0.0,
          1.0
        );

        // Soft warm-neutral indirect shadow (never dead black!)
        float alpha = ao * uOpacity;
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(uShadowTint, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.0018;
  mesh.renderOrder = 1;
  return mesh;
}

/**
 * Builds the seamless curved photography studio cyclorama (infinity cove) + subtle studio backdrop.
 */
function createStudioCyclorama() {
  const { roughnessMap, bumpMap } = createStudioFloorTextures(512);

  // Large seamless circular floor dish that curves smoothly upward in the distance
  // so there is NEVER a harsh horizon seam when orbiting 360° around the character!
  const radialSegs = 72;
  const ringSegs = 40;
  const maxRadius = 15.0;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let rIdx = 0; rIdx <= ringSegs; rIdx++) {
    const t = rIdx / ringSegs;
    const radius = t * maxRadius;
    // Flat studio floor up to r = 4.2m, then gentle studio cyclorama bowl curve upward!
    let y = 0.0;
    if (radius > 4.2) {
      const k = (radius - 4.2) / (maxRadius - 4.2);
      y = 5.4 * k * k * (1.25 - 0.25 * k);
    }

    for (let aIdx = 0; aIdx <= radialSegs; aIdx++) {
      const a = (aIdx / radialSegs) * Math.PI * 2;
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      positions.push(x, y, z);
      uvs.push(x * 0.28 + 0.5, z * 0.28 + 0.5);
    }
  }

  const stride = radialSegs + 1;
  for (let rIdx = 0; rIdx < ringSegs; rIdx++) {
    for (let aIdx = 0; aIdx < radialSegs; aIdx++) {
      const a = rIdx * stride + aIdx;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b);
      indices.push(d, c, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0xf6f3ee,
    roughness: 0.88,
    metalness: 0.0,
    roughnessMap,
    bumpMap,
    bumpScale: 0.0025,
    envMapIntensity: 0.72,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Sets up the entire HDR Global Illumination lighting rig, PMREM environment cache,
 * physical RectAreaLights, soft shadow caster, floor bounce lights, and studio cyclorama.
 */
export function createHDRStudio(renderer, scene, { enableRectLights = true, shadowMapSize = 2048 } = {}) {
  if (enableRectLights) {
    RectAreaLightUniformsLib.init();
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  // Lazy-bake PMREM HDR environments per mood for instant startup!
  const envCache = {};
  function getEnvForMood(moodKey) {
    if (!envCache[moodKey]) {
      const cfg = STUDIO_MOODS[moodKey] || STUDIO_MOODS.studio;
      const hdrTex = createProceduralHDREnvironment(cfg.env, 192, 96);
      const rt = pmrem.fromEquirectangular(hdrTex);
      hdrTex.dispose();
      envCache[moodKey] = rt.texture;
    }
    return envCache[moodKey];
  }

  // 1. Primary Shadow-Casting Key Light (tight orthographic frustum for ultra-soft accurate shadows)
  const keyLight = new THREE.DirectionalLight(0xfff8ee, 1.95);
  keyLight.position.set(-2.4, 3.8, 2.9);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 12.0;
  const d = 1.65;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d + 0.5;
  keyLight.shadow.camera.bottom = -d + 0.5;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.018;
  keyLight.shadow.radius = 4.5;
  scene.add(keyLight);

  // 2. Soft Fill Directional Light (cool-neutral studio bounce reflector)
  const fillLight = new THREE.DirectionalLight(0xeef4ff, 0.72);
  fillLight.position.set(3.2, 2.1, 2.2);
  scene.add(fillLight);

  // 3. Back Rim Directional Light (halo backlight for plush fur edges)
  const rimLight = new THREE.DirectionalLight(0xfff3e0, 1.45);
  rimLight.position.set(0.5, 3.1, -3.4);
  scene.add(rimLight);

  // 4. Hemisphere Global Illumination Light (sky dome + warm floor bounce)
  const hemiLight = new THREE.HemisphereLight(0xfffaf3, 0xe8d7c3, 1.05);
  hemiLight.position.set(0, 6, 0);
  scene.add(hemiLight);

  // 5. Upward Floor Radiosity Bounce Light (illuminates under-chin, belly underside, inner paws!)
  const floorBounceLight = new THREE.PointLight(0xf7e6cf, 0.85, 5.5, 1.5);
  floorBounceLight.position.set(0.0, 0.14, 0.85);
  scene.add(floorBounceLight);

  // 6. Physical RectAreaLight Softboxes (hardware GPUs; HDR PMREM softbox cards still provide eye reflections on all GPUs!)
  let rectKey = null;
  let rectRim = null;
  if (enableRectLights) {
    rectKey = new THREE.RectAreaLight(0xfff7ec, 3.4, 2.6, 2.2);
    rectKey.position.set(-2.0, 2.8, 2.5);
    rectKey.lookAt(0, 1.0, 0);
    scene.add(rectKey);

    rectRim = new THREE.RectAreaLight(0xfff2df, 2.6, 3.4, 1.6);
    rectRim.position.set(0.3, 2.5, -2.8);
    rectRim.lookAt(0, 1.1, 0);
    scene.add(rectRim);
  }

  // 7. Studio Cyclorama + Grounded Contact AO Shadow Plane
  const cyclorama = createStudioCyclorama();
  scene.add(cyclorama);

  const contactShadow = createContactShadowMesh();
  scene.add(contactShadow);

  // Subtle atmospheric studio fog blending distant cyclorama smoothly into background
  const fog = new THREE.FogExp2(0xf6f4f0, 0.036);
  scene.fog = fog;

  let currentMood = 'studio';

  function applyMood(moodKey) {
    const cfg = STUDIO_MOODS[moodKey] || STUDIO_MOODS.studio;
    currentMood = moodKey in STUDIO_MOODS ? moodKey : 'studio';

    scene.environment = getEnvForMood(currentMood);
    scene.environmentIntensity = currentMood === 'cozy' ? 0.78 : 0.98;
    scene.background = new THREE.Color(cfg.bgHex);
    fog.color.setHex(cfg.bgHex);
    fog.density = currentMood === 'cozy' ? 0.055 : 0.036;

    cyclorama.material.color.setHex(cfg.floorHex);
    cyclorama.material.envMapIntensity = currentMood === 'cozy' ? 0.48 : 0.68;

    renderer.toneMappingExposure = cfg.exposure;

    const L = cfg.lights;
    keyLight.position.set(...L.keyPos);
    keyLight.color.setHex(L.keyColor);
    keyLight.intensity = L.keyIntensity;

    fillLight.position.set(...L.fillPos);
    fillLight.color.setHex(L.fillColor);
    fillLight.intensity = L.fillIntensity;

    rimLight.position.set(...L.rimPos);
    rimLight.color.setHex(L.rimColor);
    rimLight.intensity = L.rimIntensity;

    hemiLight.color.setHex(L.hemiSky);
    hemiLight.groundColor.setHex(L.hemiGround);
    hemiLight.intensity = L.hemiIntensity;

    floorBounceLight.color.setHex(L.floorBounceColor);
    floorBounceLight.intensity = L.floorBounceIntensity;

    if (rectKey) {
      rectKey.color.setHex(L.rectKeyColor);
      rectKey.intensity = L.rectKeyIntensity;
    }
    if (rectRim) {
      rectRim.color.setHex(L.rectRimColor);
      rectRim.intensity = L.rectRimIntensity;
    }

    contactShadow.material.uniforms.uOpacity.value = cfg.contactShadowOpacity;
    contactShadow.material.uniforms.uShadowTint.value.set(
      currentMood === 'cozy' ? 0.06 : 0.24,
      currentMood === 'cozy' ? 0.04 : 0.17,
      currentMood === 'cozy' ? 0.03 : 0.12
    );

    return cfg;
  }

  applyMood('studio');

  return {
    applyMood,
    getCurrentMood: () => currentMood,
    getMoodConfig: (k) => STUDIO_MOODS[k || currentMood],
    lights: { keyLight, fillLight, rimLight, hemiLight, floorBounceLight, rectKey, rectRim },
    cyclorama,
    contactShadow,
  };
}
