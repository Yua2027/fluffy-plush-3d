import * as THREE from 'three';

/**
 * Deterministic PRNG (Mulberry32) so procedural fur & skin textures look identical across devices.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a high-density seamless tileable 512x512 plush fur follicle DataTexture:
 * - R: strand max height [0..1] (organic distribution with wispy tips)
 * - G: distance from strand center [0..1] (1 at core, 0 at perimeter, used for tapering)
 * - B: micro-tuft clump & warmth variation [0..1]
 * - A: per-fiber luminance shimmer variation [0..1]
 */
export function createFurStrandTexture(size = 512) {
  const data = new Uint8Array(size * size * 4);
  const rand = mulberry32(20261227);

  // Jittered cellular grid for ultra-dense plush fibers (approx 84x84 = ~7056 fibers per tile!)
  // When tiled 8x-12x over the character, this yields hundreds of thousands of visible fine hairs!
  const gridN = 88;
  const cellSize = size / gridN;

  // Store cell jitter centers & per-fiber properties
  const cx = new Float32Array(gridN * gridN);
  const cy = new Float32Array(gridN * gridN);
  const heightArr = new Float32Array(gridN * gridN);
  const radiusArr = new Float32Array(gridN * gridN);
  const tintArr = new Float32Array(gridN * gridN);

  // Low-frequency soft plush clump map (seamless via cosine harmonics)
  const clumpPhaseX = rand() * Math.PI * 2;
  const clumpPhaseY = rand() * Math.PI * 2;

  for (let gy = 0; gy < gridN; gy++) {
    for (let gx = 0; gx < gridN; gx++) {
      const idx = gy * gridN + gx;
      cx[idx] = (gx + 0.14 + rand() * 0.72) * cellSize;
      cy[idx] = (gy + 0.14 + rand() * 0.72) * cellSize;

      // Soft organic height distribution: dense plush undercoat + feathery wispy tips
      const u = rand();
      const v = rand();
      // Bias slightly toward 0.55..1.0 so the plush feels thick & velvety, with ~25% extra-fine tips reaching 1.0
      const baseH = 0.28 + 0.72 * Math.pow(u, 0.52);
      heightArr[idx] = Math.min(1.0, baseH * (0.88 + 0.24 * v));

      // Fiber thickness in pixels
      radiusArr[idx] = cellSize * (0.44 + rand() * 0.22);

      // Subtle per-fiber pigment warmth/brightness
      tintArr[idx] = rand();
    }
  }

  for (let py = 0; py < size; py++) {
    const gy0 = Math.floor(py / cellSize);
    const vNorm = py / size;
    for (let px = 0; px < size; px++) {
      const gx0 = Math.floor(px / cellSize);
      const uNorm = px / size;

      let bestCore = 0.0;
      let bestHeight = 0.0;
      let bestTint = 0.5;

      // Search 3x3 neighborhood with periodic wrap
      for (let oy = -1; oy <= 1; oy++) {
        const ngy = (gy0 + oy + gridN) % gridN;
        for (let ox = -1; ox <= 1; ox++) {
          const ngx = (gx0 + ox + gridN) % gridN;
          const idx = ngy * gridN + ngx;

          let dx = px - cx[idx];
          let dy = py - cy[idx];
          // Periodic wrap delta
          if (dx > size * 0.5) dx -= size;
          if (dx < -size * 0.5) dx += size;
          if (dy > size * 0.5) dy -= size;
          if (dy < -size * 0.5) dy += size;

          const dist = Math.sqrt(dx * dx + dy * dy);
          const rad = radiusArr[idx];
          if (dist < rad) {
            const core = 1.0 - dist / rad;
            // Smooth dome profile for circular tapered strand
            const score = core * heightArr[idx];
            if (score > bestCore * bestHeight) {
              bestCore = core;
              bestHeight = heightArr[idx];
              bestTint = tintArr[idx];
            }
          }
        }
      }

      // Soft plush clump variation (seamless periodic wave)
      const clump =
        0.5 +
        0.22 * Math.sin(uNorm * Math.PI * 10.0 + clumpPhaseX) * Math.cos(vNorm * Math.PI * 10.0 + clumpPhaseY) +
        0.16 * Math.sin((uNorm * 16.0 + vNorm * 12.0) * Math.PI + 1.3) +
        0.12 * Math.cos((uNorm * 22.0 - vNorm * 18.0) * Math.PI + 0.7);

      const outIdx = (py * size + px) * 4;
      data[outIdx + 0] = Math.round(Math.min(1, Math.max(0, bestHeight)) * 255);
      data[outIdx + 1] = Math.round(Math.min(1, Math.max(0, bestCore)) * 255);
      data[outIdx + 2] = Math.round(Math.min(1, Math.max(0, clump)) * 255);
      data[outIdx + 3] = Math.round(Math.min(1, Math.max(0, bestTint)) * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates the high-resolution velvety cream face albedo & roughness maps:
 * - Warm ivory-peach skin tone matching photo-1.jpg
 * - Soft airbrushed rosy coral cheeks positioned just below & slightly outward of each eye
 * - Soft recessed hood-perimeter contact AO shading around the outer border of the face
 * - Micro-velvet matte roughness variation so the face feels like tactile vinyl/mochi, never shiny plastic
 */
export function createFaceTextures(size = 1024) {
  // 1. Albedo Canvas
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  // Warm peach-vanilla ivory base gradient matching photo-1.jpg
  const baseGrad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.40,
    size * 0.04,
    size * 0.5,
    size * 0.5,
    size * 0.58
  );
  baseGrad.addColorStop(0.0, '#ffefd4');
  baseGrad.addColorStop(0.48, '#fde1bc');
  baseGrad.addColorStop(0.80, '#f0c99d');
  baseGrad.addColorStop(1.0, '#d5a87a');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Warm recessed hood-rim ambient occlusion around squircle edge (cozy soft inner shadow where fur hugs face)
  const rimGrad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.48,
    size * 0.30,
    size * 0.5,
    size * 0.5,
    size * 0.53
  );
  rimGrad.addColorStop(0.0, 'rgba(176, 126, 82, 0.0)');
  rimGrad.addColorStop(0.60, 'rgba(176, 126, 82, 0.06)');
  rimGrad.addColorStop(0.85, 'rgba(156, 106, 66, 0.28)');
  rimGrad.addColorStop(1.0, 'rgba(128, 82, 48, 0.52)');
  ctx.fillStyle = rimGrad;
  ctx.fillRect(0, 0, size, size);

  // Adorable airbrushed rosy coral-peach cheek blush (clearly visible & silky soft like photo-1.jpg!)
  const drawCheek = (cxNorm, cyNorm) => {
    const cx = size * cxNorm;
    const cy = size * cyNorm;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1.16, 0.94);
    const outer = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.185);
    outer.addColorStop(0.0, 'rgba(241, 134, 118, 0.58)');
    outer.addColorStop(0.42, 'rgba(242, 144, 126, 0.38)');
    outer.addColorStop(0.75, 'rgba(244, 158, 138, 0.14)');
    outer.addColorStop(1.0, 'rgba(244, 158, 138, 0.0)');
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.185, 0, Math.PI * 2);
    ctx.fill();

    const inner = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.105);
    inner.addColorStop(0.0, 'rgba(236, 120, 108, 0.34)');
    inner.addColorStop(0.6, 'rgba(238, 134, 120, 0.14)');
    inner.addColorStop(1.0, 'rgba(238, 134, 120, 0.0)');
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.105, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  drawCheek(0.24, 0.605);
  drawCheek(0.76, 0.605);

  // Ultra-subtle fine velvet powder grain on albedo so it feels like photographic plush/vinyl
  const imgData = ctx.getImageData(0, 0, size, size);
  const px = imgData.data;
  const rand = mulberry32(99123);
  for (let i = 0; i < px.length; i += 4) {
    const n = (rand() - 0.5) * 4.5;
    px[i] = Math.min(255, Math.max(0, px[i] + n));
    px[i + 1] = Math.min(255, Math.max(0, px[i + 1] + n));
    px[i + 2] = Math.min(255, Math.max(0, px[i + 2] + n));
  }
  ctx.putImageData(imgData, 0, 0);

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 4;
  colorMap.needsUpdate = true;

  // 2. Micro-velvet Roughness Map (0.68..0.80 tactile powdery finish)
  const roughSize = 512;
  const roughData = new Uint8Array(roughSize * roughSize * 4);
  const randR = mulberry32(44551);
  for (let i = 0; i < roughSize * roughSize; i++) {
    const val = Math.round((0.70 + randR() * 0.10) * 255);
    roughData[i * 4 + 0] = val;
    roughData[i * 4 + 1] = val;
    roughData[i * 4 + 2] = val;
    roughData[i * 4 + 3] = 255;
  }
  const roughnessMap = new THREE.DataTexture(roughData, roughSize, roughSize, THREE.RGBAFormat);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 3);
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.generateMipmaps = true;
  roughnessMap.needsUpdate = true;

  return { colorMap, roughnessMap };
}

/**
 * Generates a subtle tactile fine-plaster / studio paper micro-normal & roughness map
 * for the studio cyclorama floor so the ground has gentle physical reality without noise.
 */
export function createStudioFloorTextures(size = 512) {
  const roughData = new Uint8Array(size * size * 4);
  const bumpData = new Uint8Array(size * size * 4);
  const rand = mulberry32(77331);

  // Subtle layered studio paper / fine limestone plaster feel
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const wave =
        0.5 +
        0.25 * Math.sin((x / size) * Math.PI * 14.0) * Math.cos((y / size) * Math.PI * 14.0) +
        0.15 * Math.sin(((x + y) / size) * Math.PI * 24.0);
      const grain = rand();
      const rough = Math.round((0.78 + 0.08 * wave + 0.06 * grain) * 255);
      const bump = Math.round((0.45 + 0.15 * wave + 0.35 * grain) * 255);

      roughData[idx + 0] = rough;
      roughData[idx + 1] = rough;
      roughData[idx + 2] = rough;
      roughData[idx + 3] = 255;

      bumpData[idx + 0] = bump;
      bumpData[idx + 1] = bump;
      bumpData[idx + 2] = bump;
      bumpData[idx + 3] = 255;
    }
  }

  const roughnessMap = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(10, 10);
  roughnessMap.generateMipmaps = true;
  roughnessMap.needsUpdate = true;

  const bumpMap = new THREE.DataTexture(bumpData, size, size, THREE.RGBAFormat);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(10, 10);
  bumpMap.generateMipmaps = true;
  bumpMap.needsUpdate = true;

  return { roughnessMap, bumpMap };
}
