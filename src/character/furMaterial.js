import * as THREE from 'three';

/**
 * Creates a custom Volumetric Multi-Shell HDR GI Plush Fur ShaderMaterial.
 *
 * Key Look-Dev Techniques for Photorealism (matching photo-1.jpg):
 * 1. Instanced 40-shell concentric extrusion (1 draw call for entire volumetric plush coat!).
 * 2. Object-space triplanar strand sampling at un-extruded root position (ZERO UV seams or pole pinching!).
 * 3. Tangent-space grooming vector field + gravity droop + subtle rotational inertia sway.
 * 4. Multi-scatter plush Global Illumination:
 *    - Wrapped diffuse + warm honey/caramel multi-scatter chroma shift in roots & shadows (no muddy grey!).
 *    - Dual-lobe Kajiya-Kay / Marschner anisotropic fur sheen & grazing velvet rim glow.
 *    - Hemisphere sky/ceiling irradiance + height-dependent warm studio floor bounce radiosity.
 *    - Analytical capsule self-occlusion (armpits, inner thighs, face hood recess, grounded floor contact!).
 */
export function createPlushFurMaterial(strandTexture, moodConfig) {
  const gi = moodConfig.furGI;
  const L = moodConfig.lights;

  const keyDir = new THREE.Vector3(...L.keyPos).normalize();
  const fillDir = new THREE.Vector3(...L.fillPos).normalize();
  const rimDir = new THREE.Vector3(...L.rimPos).normalize();

  const uniforms = {
    uStrandMap: { value: strandTexture },
    uShellCount: { value: 34.0 },
    uFurLength: { value: 0.068 },
    uStrandTiling: { value: 3.95 },
    uTime: { value: 0.0 },
    uInertia: { value: new THREE.Vector3(0, 0, 0) },

    // Luminous warm champagne-vanilla cream plush palette calibrated directly to photo-1.jpg!
    uRootColor: { value: new THREE.Color('#ccb391') },
    uMidColor: { value: new THREE.Color('#f0dfc4') },
    uTipColor: { value: new THREE.Color('#fff6e6') },
    uScatterTint: { value: new THREE.Color('#dfa972') },

    // HDR Global Illumination light uniforms (updated dynamically when switching moods!)
    uKeyDir: { value: keyDir },
    uKeyColor: { value: gi.keyColor.clone() },
    uFillDir: { value: fillDir },
    uFillColor: { value: gi.fillColor.clone() },
    uRimDir: { value: rimDir },
    uRimColor: { value: gi.rimColor.clone() },
    uSkyColor: { value: gi.skyColor.clone() },
    uFloorBounceColor: { value: gi.floorBounceColor.clone() },
    uAmbientStrength: { value: gi.ambientStrength },
    uRimStrength: { value: gi.rimStrength },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.FrontSide,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    alphaToCoverage: false,
    vertexShader: /* glsl */ `
      attribute float aShellIndex;
      attribute vec3 aCombDir;
      attribute float aFurMask;
      attribute float aPartId;

      uniform float uShellCount;
      uniform float uFurLength;
      uniform float uTime;
      uniform vec3 uInertia;

      varying vec3 vRootPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldComb;
      varying float vShellH;
      varying float vFurMask;
      varying float vPartId;

      void main() {
        float h = aShellIndex / max(1.0, uShellCount - 1.0);
        vShellH = h;
        vFurMask = aFurMask;
        vPartId = aPartId;
        vRootPos = position;

        vec3 n = normalize(normal);
        vec3 comb = length(aCombDir) > 0.001 ? normalize(aCombDir) : vec3(0.0, -1.0, 0.0);

        float localLen = uFurLength * aFurMask;

        // Silky natural plush grooming along combed tangent + gentle gravity droop
        float bend = pow(h, 1.45);
        vec3 growthDir = normalize(n * (1.0 - 0.34 * bend) + comb * (0.48 * bend));

        vec3 gravity = vec3(0.0, -0.013, 0.0) * (h * h) * aFurMask;
        vec3 inertiaBend = uInertia * (0.018 * h * h) * aFurMask;

        vec3 displaced = position + growthDir * (localLen * h) + gravity + inertiaBend;

        // Keep soles flush above studio floor y = 0.001 (never clipping beneath ground!)
        if (displaced.y < 0.0015) {
          displaced.y = 0.0015 + 0.0008 * h;
        }

        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * n);
        vWorldComb = normalize(mat3(modelMatrix) * growthDir);

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uStrandMap;
      uniform float uStrandTiling;
      uniform vec3 uRootColor;
      uniform vec3 uMidColor;
      uniform vec3 uTipColor;
      uniform vec3 uScatterTint;

      uniform vec3 uKeyDir;
      uniform vec3 uKeyColor;
      uniform vec3 uFillDir;
      uniform vec3 uFillColor;
      uniform vec3 uRimDir;
      uniform vec3 uRimColor;
      uniform vec3 uSkyColor;
      uniform vec3 uFloorBounceColor;
      uniform float uAmbientStrength;
      uniform float uRimStrength;

      varying vec3 vRootPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldComb;
      varying float vShellH;
      varying float vFurMask;
      varying float vPartId;

      float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
        vec3 pa = p - a;
        vec3 ba = b - a;
        float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
        return length(pa - ba * h) - r;
      }

      vec4 sampleTriplanarFur(vec3 p, vec3 n) {
        vec3 w = pow(abs(n), vec3(6.0));
        w /= max(0.0001, w.x + w.y + w.z);

        vec4 tx = w.x > 0.06 ? texture2D(uStrandMap, p.zy * uStrandTiling + vec2(0.17, 0.31)) : vec4(0.0);
        vec4 ty = w.y > 0.06 ? texture2D(uStrandMap, p.xz * uStrandTiling + vec2(0.53, 0.11)) : vec4(0.0);
        vec4 tz = w.z > 0.06 ? texture2D(uStrandMap, p.xy * uStrandTiling + vec2(0.29, 0.67)) : vec4(0.0);

        float hMax = max(tx.r, max(ty.r, tz.r));
        float hAvg = tx.r * w.x + ty.r * w.y + tz.r * w.z;
        float strandH = mix(hAvg, hMax, 0.65);

        float coreMax = max(tx.g, max(ty.g, tz.g));
        float coreAvg = tx.g * w.x + ty.g * w.y + tz.g * w.z;
        float strandCore = mix(coreAvg, coreMax, 0.60);

        float clump = tx.b * w.x + ty.b * w.y + tz.b * w.z;
        float tint  = tx.a * w.x + ty.a * w.y + tz.a * w.z;
        return vec4(strandH, strandCore, clump, tint);
      }

      // Subtle, natural Global Illumination Ambient Occlusion (no harsh dark rings on side view!)
      float computeAnalyticalAO(vec3 p, vec3 n) {
        float ao = 1.0;

        // 1. Gentle armpit / inner-arm crevice occlusion ONLY in the narrow underarm tuck
        if (vPartId < 0.5) {
          float dArmL = sdCapsule(p, vec3(-0.44, 0.94, 0.01), vec3(-0.62, 0.38, 0.04), 0.095);
          float dArmR = sdCapsule(p, vec3( 0.44, 0.94, 0.01), vec3( 0.62, 0.38, 0.04), 0.095);
          float underArmZone = smoothstep(1.06, 0.80, p.y);
          float armOcc = smoothstep(-0.02, 0.16, min(dArmL, dArmR));
          ao *= mix(1.0, mix(0.76, 1.0, armOcc), underArmZone);
        } else if (vPartId < 1.5) {
          // Arms receive gentle occlusion ONLY on the inward-facing side touching the belly
          float inward = clamp(-sign(p.x) * n.x, 0.0, 1.0);
          float dTorso = sdCapsule(p, vec3(0.0, 0.45, 0.0), vec3(0.0, 1.24, 0.0), 0.44);
          float torsoOcc = smoothstep(-0.02, 0.18, dTorso);
          ao *= mix(1.0, mix(0.76, 1.0, torsoOcc), inward);
        } else {
          // Legs receive gentle inner-thigh occlusion between the two feet
          float dOtherLeg = (p.x < 0.0)
            ? sdCapsule(p, vec3( 0.195, 0.04, 0.02), vec3( 0.195, 0.32, 0.02), 0.135)
            : sdCapsule(p, vec3(-0.195, 0.04, 0.02), vec3(-0.195, 0.32, 0.02), 0.135);
          float legOcc = smoothstep(-0.01, 0.14, dOtherLeg);
          ao *= mix(0.74, 1.0, legOcc);
        }

        // 2. Soft inner-crotch shadow where the two short legs arch beneath the belly
        float dArch = length((p - vec3(0.0, 0.21, 0.01)) / vec3(0.14, 0.12, 0.20));
        ao *= mix(0.74, 1.0, smoothstep(0.35, 1.25, dArch));

        // 3. Soft grounded occlusion right at the foot sole rim (y = 0)
        float floorOcc = smoothstep(0.0, 0.09, p.y);
        ao *= mix(0.72, 1.0, floorOcc);

        // 4. Cozy face-hood rim recess AO
        if (p.z > 0.16 && p.y > 1.05 && p.y < 1.68) {
          vec2 fq = vec2(p.x / 0.285, (p.y - 1.372) / 0.214);
          float faceR = pow(pow(abs(fq.x), 2.65) + pow(abs(fq.y), 2.65), 1.0 / 2.65);
          float rimBand = smoothstep(0.86, 1.16, faceR);
          ao *= mix(0.76, 1.0, rimBand);
        }

        return ao;
      }

      void main() {
        float h = vShellH;

        // Discard zero-mask interior face-cavity shells (keeps face 100% clean!)
        if (h > 0.001 && vFurMask < 0.04) {
          discard;
        }

        // Sample fine object-space fur follicles (adding subtle strand curl along shell height)
        vec3 nObj = normalize(vWorldNormal);
        vec3 strandPos = vRootPos + vec3(0.0, -0.008 * h * h, 0.0);
        vec4 fur = sampleTriplanarFur(strandPos, nObj);

        float strandHeight = fur.r;
        float strandCore = fur.g;
        float clump = fur.b;
        float strandTint = fur.a;

        // Shell cutout test:
        // Shell 0 is the solid plush undercoat (never discarded).
        // Shells 1..N-1 taper smoothly from thick plush base to ultra-fine feathery tips!
        if (h > 0.001) {
          float targetH = strandHeight * (0.84 + 0.24 * clump);
          float tipProgress = h / max(0.001, targetH);
          float taperThreshold = pow(clamp(tipProgress, 0.0, 1.2), 1.32) * 0.76;
          if (h > targetH || strandCore < taperThreshold) {
            discard;
          }
        }

        // --- PBR + Multi-Scatter HDR Global Illumination Shading ---
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 T = normalize(vWorldComb);

        // Micro-fiber normal perturbation so light shimmers organically across individual plush hairs
        vec3 microJitter = normalize(vec3(
          (strandHeight - 0.5) * 0.34,
          (strandCore - 0.5) * 0.34,
          (strandTint - 0.5) * 0.28
        ));
        vec3 Nf = normalize(N + microJitter * (0.18 + 0.28 * h));

        // Root -> Mid -> Luminous Tip cream-oatmeal plush color ramp + subtle per-fiber variation
        vec3 albedo = mix(uRootColor, uMidColor, smoothstep(0.0, 0.58, h));
        albedo = mix(albedo, uTipColor, smoothstep(0.45, 1.0, h));
        albedo *= (0.955 + 0.095 * strandTint) * (0.94 + 0.11 * clump);

        // Self-shadowing along hair depth (roots darker, tips luminous)
        float rootAO = mix(0.56, 1.0, pow(h, 0.62));
        float bodyAO = computeAnalyticalAO(vRootPos, N);
        float totalAO = rootAO * bodyAO;

        // Multi-scattering warm chroma saturation in occluded roots/crevices
        // (Physically, light bouncing multiple times inside cream fur picks up warm honey-caramel chroma!)
        vec3 multiScatterAlbedo = mix(albedo * uScatterTint * 1.18, albedo, smoothstep(0.28, 0.85, totalAO));

        // 1. Key Light: wrapped plush diffuse + Kajiya-Kay silky hair sheen
        float keyNdotL = dot(Nf, uKeyDir);
        float keyWrap = clamp((keyNdotL + 0.52) / 1.52, 0.0, 1.0);
        // Soft self-shadowing across body silhouette
        float keySmooth = smoothstep(-0.35, 0.88, dot(N, uKeyDir));
        vec3 keyDiff = uKeyColor * (keyWrap * 0.68 + keySmooth * 0.24);

        // Kajiya-Kay shifted tangent specular lobe (silky sheen on plush fibers!)
        vec3 Hkey = normalize(uKeyDir + V);
        float TdotH = dot(T, Hkey);
        float sinTH = sqrt(max(0.0, 1.0 - TdotH * TdotH));
        float specSheen = pow(sinTH, 14.0) * (0.18 + 0.22 * h) * smoothstep(-0.1, 0.5, keyNdotL);

        // 2. Fill Light (cool-neutral bounce reflector on right)
        float fillWrap = clamp((dot(Nf, uFillDir) + 0.60) / 1.60, 0.0, 1.0);
        vec3 fillDiff = uFillColor * fillWrap * 0.68;

        // 3. Rim Backlight + Marschner Grazing Velvet Transmission (that signature luminous plush halo!)
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 2.35);
        float rimAlign = clamp((dot(N, uRimDir) + 0.65) / 1.65, 0.0, 1.0);
        float backScatter = pow(clamp(dot(-uRimDir, V), 0.0, 1.0), 2.0) * 0.45 + 0.55;
        vec3 rimGlow = uRimColor * fresnel * (0.48 + 0.52 * rimAlign) * backScatter * uRimStrength * (0.45 + 0.72 * h);

        // 4. Hemispherical HDR Indirect GI (Sky ceiling + Height-weighted warm Studio Floor Bounce!)
        float hemiUp = clamp(Nf.y * 0.5 + 0.5, 0.0, 1.0);
        // Surfaces lower & facing downward receive stronger warm indirect radiosity bounce from the bright floor!
        float floorProximity = exp(-max(0.0, vWorldPos.y) * 1.15);
        float downFacing = clamp(-Nf.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 indirectSky = uSkyColor * hemiUp * 0.64;
        vec3 indirectFloor = uFloorBounceColor * (0.36 + 0.64 * downFacing) * (0.62 + 0.52 * floorProximity);
        vec3 indirectGI = (indirectSky + indirectFloor) * uAmbientStrength;

        // Combine direct + multi-scatter indirect GI + silky plush sheen + luminous backlit rim
        vec3 radiance =
          multiScatterAlbedo * (keyDiff * (0.38 + 0.62 * totalAO) + fillDiff * (0.45 + 0.55 * totalAO) + indirectGI * totalAO) +
          uTipColor * uKeyColor * specSheen * (0.5 + 0.5 * bodyAO) +
          mix(uTipColor, vec3(1.0, 0.97, 0.92), 0.45) * rimGlow * (0.55 + 0.45 * bodyAO);

        // Output linear HDR radiance (AgX tone mapping + sRGB encoding applied cleanly by OutputPass!)
        gl_FragColor = vec4(radiance, 1.0);
      }
    `,
  });

  // Helper to update uniforms cleanly when lighting mood changes
  material.userData.applyMood = (moodCfg) => {
    const newGi = moodCfg.furGI;
    const newL = moodCfg.lights;
    uniforms.uKeyDir.value.set(...newL.keyPos).normalize();
    uniforms.uFillDir.value.set(...newL.fillPos).normalize();
    uniforms.uRimDir.value.set(...newL.rimPos).normalize();
    uniforms.uKeyColor.value.copy(newGi.keyColor);
    uniforms.uFillColor.value.copy(newGi.fillColor);
    uniforms.uRimColor.value.copy(newGi.rimColor);
    uniforms.uSkyColor.value.copy(newGi.skyColor);
    uniforms.uFloorBounceColor.value.copy(newGi.floorBounceColor);
    uniforms.uAmbientStrength.value = newGi.ambientStrength;
    uniforms.uRimStrength.value = newGi.rimStrength;
  };

  return material;
}
