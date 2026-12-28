import * as THREE from 'three';
import { createFurStrandTexture, createFaceTextures } from './furTextures.js';
import { createPlushFurMaterial } from './furMaterial.js';

// --- Shared Character Anatomy Constants (calibrated directly to photo-1.jpg & 4-view turnaround) ---
const FACE_CENTER_Y = 1.375;
const FACE_HALF_W = 0.282;
const FACE_HALF_H = 0.212;
const FACE_SQUIRCLE_P = 2.65;

const EYE_X = 0.130;
const EYE_Y = 1.380;
const MOUTH_Y = 1.326;

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Superellipse normalized radius for the squircle face opening.
 * r <= 1.0 is inside the face opening; r > 1.0 is on the surrounding plush hood.
 */
function faceSquircleRadius(x, y) {
  const nx = Math.abs(x) / FACE_HALF_W;
  const ny = Math.abs(y - FACE_CENTER_Y) / FACE_HALF_H;
  return Math.pow(Math.pow(nx, FACE_SQUIRCLE_P) + Math.pow(ny, FACE_SQUIRCLE_P), 1.0 / FACE_SQUIRCLE_P);
}

/**
 * Exact sculpted Z surface of the smooth pillowy cream face dome at (x, y).
 */
function getFaceSurfaceZ(x, y) {
  const nx = x / (FACE_HALF_W * 1.14);
  const ny = (y - FACE_CENTER_Y) / (FACE_HALF_H * 1.16);
  const r2 = Math.min(1.0, nx * nx * 0.86 + ny * ny * 0.90);
  const dome = Math.sqrt(Math.max(0.0, 1.0 - r2 * 0.68));
  const tilt = -ny * 0.012;
  return 0.252 + 0.146 * dome + tilt;
}

/**
 * Computes the unit outward surface normal of the face dome at (x, y) via central differences.
 */
function getFaceSurfaceNormal(x, y) {
  const eps = 0.004;
  const dzdx = (getFaceSurfaceZ(x + eps, y) - getFaceSurfaceZ(x - eps, y)) / (2 * eps);
  const dzdy = (getFaceSurfaceZ(x, y + eps) - getFaceSurfaceZ(x, y - eps)) / (2 * eps);
  return new THREE.Vector3(-dzdx, -dzdy, 1.0).normalize();
}

/**
 * Welds vertex normals across a periodic U wrap seam (iu = 0 and iu = segU)
 * so there is ZERO visible vertical normal seam anywhere on the body, arms, or legs!
 */
function weldPeriodicSeamNormals(geo, segU, segV) {
  const norm = geo.attributes.normal;
  const stride = segU + 1;
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  for (let iv = 0; iv <= segV; iv++) {
    const i0 = iv * stride;
    const i1 = iv * stride + segU;
    vA.fromBufferAttribute(norm, i0);
    vB.fromBufferAttribute(norm, i1);
    vA.add(vB).normalize();
    norm.setXYZ(i0, vA.x, vA.y, vA.z);
    norm.setXYZ(i1, vA.x, vA.y, vA.z);
  }
  norm.needsUpdate = true;
}

/**
 * Builds the seamless sculpted pear-silhouette body + head + rolled plush hood with recessed face cavity.
 * Wider, softly curved lower hips flow naturally into the two short sturdy legs with ZERO hip shelf!
 */
function createSculptedBodyGeometry() {
  const segU = 64;
  const segV = 48;

  const positions = [];
  const combDirs = [];
  const furMasks = [];
  const partIds = [];
  const indices = [];

  // Bottom crotch arches softly at y = 0.20, crown peaks at y = 1.78
  const yMin = 0.20;
  const yMax = 1.78;
  const yMid = 0.5 * (yMin + yMax);
  const yHalf = 0.5 * (yMax - yMin);

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const phi = v * Math.PI; // 0 = top pole, PI = bottom pole
    const cosPhi = Math.cos(phi);
    const sinPhi = Math.sin(phi);

    const yBase = yMid + yHalf * cosPhi;
    const t = (yBase - yMin) / (yMax - yMin); // 0 = bottom, 1 = top

    // Broad, organic pear silhouette matching photo-1.jpg:
    // - Smooth wide rounded dome at crown
    // - Seamless flare from head into plump belly
    // - Full lower hips (sinPhi^0.68 at bottom!) so the torso flows seamlessly into the legs!
    const bottomFullness = t < 0.35 ? Math.pow(Math.max(0.0001, sinPhi), 0.66) : Math.pow(Math.max(0.0001, sinPhi), 0.84);
    const headWidthBoost = 0.125 * Math.exp(-Math.pow((t - 0.78) / 0.22, 2.0));
    const bellySwellX = 0.16 * Math.exp(-Math.pow((t - 0.32) / 0.26, 2.0));
    const bellySwellZ = 0.135 * Math.exp(-Math.pow((t - 0.32) / 0.26, 2.0));
    const crownSoften = 1.0 - 0.042 * Math.pow(Math.max(0, cosPhi), 4.0);
    // Flatten bottom arch gently so it bridges cleanly between the two legs without hanging down like a pointy egg
    const bottomFlatten = t < 0.14 ? 0.045 * Math.pow((0.14 - t) / 0.14, 1.8) : 0.0;

    const rx = (0.375 + headWidthBoost + bellySwellX) * bottomFullness;
    const rz = (0.345 + headWidthBoost * 0.82 + bellySwellZ) * bottomFullness;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      // Start seam at theta = -PI (back) so front belly (+Z, theta=0) is completely continuous!
      const theta = -Math.PI + u * Math.PI * 2.0;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      let x = rx * sinT;
      let z = rz * cosT;
      let y = yMid + yHalf * cosPhi * crownSoften + bottomFlatten;

      // Subtle tummy roundness in front & cozy plush fullness in back
      if (t > 0.10 && t < 0.64) {
        const bellyBump = Math.exp(-Math.pow((t - 0.30) / 0.22, 2.0));
        z += 0.020 * bellyBump * cosT;
      }

      // Default downward plush combing along curved body
      let combX = 0.14 * sinT;
      let combY = -0.95;
      let combZ = 0.14 * cosT;
      let furMask = 1.0;

      // Sculpt RECESSED PLUSH HOOD on +Z front around face opening
      if (cosT > 0.15) {
        const fR = faceSquircleRadius(x, y);
        const frontWeight = smoothstep(0.15, 0.55, cosT);

        // 1. Thick cozy rolled plush hood lip framing the face edge
        const lipBell = Math.exp(-Math.pow((fR - 1.06) / 0.15, 2.0));
        z += 0.036 * lipBell * frontWeight;

        // 2. Clean inward recess inside face opening (fR < 1.0)
        const recess = 1.0 - smoothstep(0.80, 1.02, fR);
        z -= 0.105 * recess * frontWeight;

        // 3. Fur length mask: zero inside cavity, lush velvet rim right up to fR = 0.96 so ZERO gap shows!
        const rimTrim = smoothstep(0.90, 1.00, fR);
        const outerRamp = 0.68 + 0.32 * smoothstep(1.00, 1.22, fR);
        furMask = Math.min(furMask, THREE.MathUtils.lerp(1.0, rimTrim * outerRamp, frontWeight));

        // 4. Radial outward combing around the face hood border
        const hoodZone = Math.exp(-Math.pow((fR - 1.06) / 0.25, 2.0)) * frontWeight;
        if (hoodZone > 0.01) {
          const radX = x;
          const radY = (y - FACE_CENTER_Y) * 1.15 - 0.06;
          const radLen = Math.max(0.001, Math.hypot(radX, radY));
          combX = THREE.MathUtils.lerp(combX, (radX / radLen) * 0.82, hoodZone * 0.72);
          combY = THREE.MathUtils.lerp(combY, (radY / radLen) * 0.82, hoodZone * 0.72);
          combZ = THREE.MathUtils.lerp(combZ, 0.22, hoodZone * 0.38);
        }
      }

      if (y < 0.27) {
        furMask *= 0.72 + 0.28 * smoothstep(0.20, 0.27, y);
      }

      positions.push(x, y, z);
      const cl = Math.max(0.001, Math.hypot(combX, combY, combZ));
      combDirs.push(combX / cl, combY / cl, combZ / cl);
      furMasks.push(furMask);
      partIds.push(0.0);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d);
      indices.push(d, b, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aCombDir', new THREE.Float32BufferAttribute(combDirs, 3));
  geo.setAttribute('aFurMask', new THREE.Float32BufferAttribute(furMasks, 1));
  geo.setAttribute('aPartId', new THREE.Float32BufferAttribute(partIds, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  weldPeriodicSeamNormals(geo, segU, segV);
  return geo;
}

/**
 * Builds a dedicated razor-smooth plush rolled hood collar ring hugging the exact squircle face border!
 * Eliminates any facet stepping or chin gap around the face from every camera angle (front, 3/4, side).
 */
function createPlushHoodCollarGeometry() {
  const segRing = 72;
  const segTube = 16;
  const tubeRadius = 0.030;

  const positions = [];
  const combDirs = [];
  const furMasks = [];
  const partIds = [];
  const indices = [];

  const centers = [];

  for (let ir = 0; ir <= segRing; ir++) {
    const a = (ir / segRing) * Math.PI * 2.0;
    const ca = Math.cos(a);
    const sa = Math.sin(a);

    const denom = Math.pow(
      Math.pow(Math.abs(ca), FACE_SQUIRCLE_P) + Math.pow(Math.abs(sa), FACE_SQUIRCLE_P),
      1.0 / FACE_SQUIRCLE_P
    );
    const sx = ca / denom;
    const sy = sa / denom;

    // Seat collar flush inside the curved head contour (smoothly tucked at forehead so 90° profile has zero ridge!)
    const cx = sx * FACE_HALF_W * 1.032;
    const cy = FACE_CENTER_Y + sy * FACE_HALF_H * 1.028;
    const foreheadTuck = sy > 0 ? 0.052 * Math.pow(sy, 1.7) : 0.006 * sy * sy;
    const cz = getFaceSurfaceZ(sx * FACE_HALF_W * 0.94, FACE_CENTER_Y + sy * FACE_HALF_H * 0.94) - 0.032 - foreheadTuck;
    centers.push(new THREE.Vector3(cx, cy, cz));

    const rLen = Math.max(0.001, Math.hypot(sx, sy));
    const rx = sx / rLen;
    const ry = sy / rLen;

    for (let it = 0; it <= segTube; it++) {
      const b = (it / segTube) * Math.PI * 2.0;
      const cb = Math.cos(b);
      const sb = Math.sin(b);

      const px = cx + rx * (cb * tubeRadius * 0.95);
      const py = cy + ry * (cb * tubeRadius * 0.95);
      const pz = cz + sb * (tubeRadius * 0.95);

      positions.push(px, py, pz);
      // Radially outward + gently downward plush grooming around the entire face opening
      const combX = rx * 0.80;
      const combY = ry * 0.80 - 0.22;
      const combZ = 0.20;
      const cl = Math.hypot(combX, combY, combZ);
      combDirs.push(combX / cl, combY / cl, combZ / cl);

      // Soft plush rim mask matching body hood density seamlessly
      const mask = 0.56 + 0.36 * smoothstep(-0.5, 0.7, cb);
      furMasks.push(mask);
      partIds.push(0.0);
    }
  }

  const stride = segTube + 1;
  for (let ir = 0; ir < segRing; ir++) {
    for (let it = 0; it < segTube; it++) {
      const a = ir * stride + it;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d);
      indices.push(d, b, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aCombDir', new THREE.Float32BufferAttribute(combDirs, 3));
  geo.setAttribute('aFurMask', new THREE.Float32BufferAttribute(furMasks, 1));
  geo.setAttribute('aPartId', new THREE.Float32BufferAttribute(partIds, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Guarantee outward-facing normals around the entire collar tube!
  const posAttr = geo.attributes.position;
  const normAttr = geo.attributes.normal;
  let outwardScore = 0;
  for (let ir = 0; ir < segRing; ir += 4) {
    const c = centers[ir];
    for (let it = 0; it < segTube; it += 4) {
      const idx = ir * stride + it;
      outwardScore +=
        (posAttr.getX(idx) - c.x) * normAttr.getX(idx) +
        (posAttr.getY(idx) - c.y) * normAttr.getY(idx) +
        (posAttr.getZ(idx) - c.z) * normAttr.getZ(idx);
    }
  }
  if (outwardScore < 0) {
    const idxArr = geo.index.array;
    for (let i = 0; i < idxArr.length; i += 3) {
      const tmp = idxArr[i + 1];
      idxArr[i + 1] = idxArr[i + 2];
      idxArr[i + 2] = tmp;
    }
    geo.index.needsUpdate = true;
    geo.computeVertexNormals();
  }
  weldPeriodicSeamNormals(geo, segTube, segRing);
  return geo;
}

/**
 * Builds a sleek, softly rounded plush hanging arm with curved mitten paw & adorable tucked thumb nub.
 * Matches photo-1.jpg's organic hanging plush arms (NO flat bell flare!).
 */
function createSculptedArmGeometry(side) {
  const segRing = 22;
  const segLen = 26;

  // Natural smooth hanging curve emerging organically from shoulder down to cute curved plush paw
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.30, 1.07, 0.00),
    new THREE.Vector3(side * 0.45, 0.94, 0.015),
    new THREE.Vector3(side * 0.56, 0.72, 0.028),
    new THREE.Vector3(side * 0.63, 0.49, 0.040),
    new THREE.Vector3(side * 0.605, 0.335, 0.048),
  ]);

  const positions = [];
  const combDirs = [];
  const furMasks = [];
  const partIds = [];
  const indices = [];

  for (let il = 0; il <= segLen; il++) {
    const s = il / segLen;
    const pt = curve.getPoint(s);
    const tangent = curve.getTangent(s).normalize();

    const refFwd = new THREE.Vector3(0, 0, 1);
    const binormal = new THREE.Vector3().crossVectors(tangent, refFwd).normalize();
    const normal = new THREE.Vector3().crossVectors(binormal, tangent).normalize();

    // Smooth rounded cylindrical-mitten profile (tapers gently into rounded oval paw tip, NEVER flared flat!)
    let rad;
    if (s < 0.10) {
      rad = 0.118 * Math.sin((s / 0.10) * Math.PI * 0.5);
    } else if (s > 0.72) {
      // Long smooth hemispherical paw tip so the hand looks round & cuddly like photo-1.jpg!
      const capT = (s - 0.72) / 0.28;
      rad = 0.114 * Math.pow(Math.cos(capT * Math.PI * 0.5), 0.78);
    } else {
      const midT = (s - 0.10) / 0.62;
      rad = 0.118 - 0.004 * midT + 0.007 * Math.sin(midT * Math.PI);
    }

    const thumbZone = Math.exp(-Math.pow((s - 0.79) / 0.10, 2.0));

    for (let ir = 0; ir <= segRing; ir++) {
      const a = (ir / segRing) * Math.PI * 2.0;
      const ca = Math.cos(a);
      const sa = Math.sin(a);

      const localX = ca * rad * 0.94;
      const localZ = sa * rad * 1.04;

      let px = pt.x + binormal.x * localX + normal.x * localZ;
      let py = pt.y + binormal.y * localX + normal.y * localZ;
      let pz = pt.z + binormal.z * localX + normal.z * localZ;
      let furMask = 0.90;

      // Subtle cute tucked inward thumb nub (small & organic like photo-1.jpg!)
      const dirToCenter = new THREE.Vector3(px - pt.x, py - pt.y, pz - pt.z);
      const inwardDot = dirToCenter.length() > 0.0001
        ? dirToCenter.clone().normalize().dot(new THREE.Vector3(-side * 0.85, -0.18, 0.48).normalize())
        : 0.0;

      if (inwardDot > 0.35 && thumbZone > 0.05) {
        const thumbBump = Math.pow(smoothstep(0.35, 0.96, inwardDot), 1.9) * thumbZone;
        px += -side * 0.036 * thumbBump;
        py -= 0.010 * thumbBump;
        pz += 0.018 * thumbBump;
        furMask = THREE.MathUtils.lerp(furMask, 0.66, thumbBump * 0.7);
      }

      if (s < 0.20) {
        furMask *= 0.48 + 0.52 * smoothstep(0.0, 0.20, s);
      }
      if (s > 0.82) {
        furMask *= 1.0 - 0.34 * smoothstep(0.82, 1.0, s);
      }

      positions.push(px, py, pz);
      combDirs.push(tangent.x, tangent.y, tangent.z);
      furMasks.push(furMask);
      partIds.push(1.0);
    }
  }

  const stride = segRing + 1;
  for (let il = 0; il < segLen; il++) {
    for (let ir = 0; ir < segRing; ir++) {
      const a = il * stride + ir;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b);
      indices.push(d, c, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aCombDir', new THREE.Float32BufferAttribute(combDirs, 3));
  geo.setAttribute('aFurMask', new THREE.Float32BufferAttribute(furMasks, 1));
  geo.setAttribute('aPartId', new THREE.Float32BufferAttribute(partIds, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Verify outward normals consistently for both -1 and +1 sides
  const posAttr = geo.attributes.position;
  const normAttr = geo.attributes.normal;
  let outwardScore = 0;
  for (let i = 0; i < posAttr.count; i += 7) {
    const midPt = curve.getPoint(0.5);
    const dx = posAttr.getX(i) - midPt.x;
    const dz = posAttr.getZ(i) - midPt.z;
    outwardScore += dx * normAttr.getX(i) + dz * normAttr.getZ(i);
  }
  if (outwardScore < 0) {
    const idx = geo.index.array;
    for (let i = 0; i < idx.length; i += 3) {
      const tmp = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = tmp;
    }
    geo.index.needsUpdate = true;
    geo.computeVertexNormals();
  }
  weldPeriodicSeamNormals(geo, segRing, segLen);
  return geo;
}

/**
 * Builds a seamless, chubby, grounded plush leg & foot planted flush at y = 0.000!
 * Tapers smoothly UP AND INWARD into the wide lower belly so there is ZERO boxy hip crease!
 */
function createSculptedLegGeometry(side) {
  const segRing = 24;
  const segH = 20;

  const baseCenterX = side * 0.195;
  const baseCenterZ = 0.022;
  const yTop = 0.44;

  const positions = [];
  const combDirs = [];
  const furMasks = [];
  const partIds = [];
  const indices = [];

  for (let ih = 0; ih <= segH; ih++) {
    const v = ih / segH; // 0 = bottom sole center (y=0), 1 = top tucked inside belly

    let y, radX, radZ, xShift, zShift, furMask;

    if (v < 0.14) {
      // Flat grounded plush sole disk (y = 0.000 -> 0.016 gentle chamfered paw bottom)
      const st = v / 0.14;
      y = 0.016 * Math.pow(st, 3.0);
      radX = 0.142 * st;
      radZ = 0.172 * st;
      xShift = 0.0;
      zShift = 0.020 * st;
      furMask = 0.16 + 0.30 * st;
    } else if (v > 0.86) {
      // Smooth dome cap tucked deep inside the lower torso (shifted inward toward x=0 so it NEVER sticks out!)
      const ct = (v - 0.86) / 0.14;
      y = 0.34 + (yTop - 0.34) * Math.sin(ct * Math.PI * 0.5);
      const shrink = Math.cos(ct * Math.PI * 0.5);
      radX = 0.128 * shrink;
      radZ = 0.145 * shrink;
      xShift = -side * (0.045 + 0.04 * ct);
      zShift = 0.0;
      furMask = 0.65 * shrink;
    } else {
      // Smooth chubby plush leg that flows seamlessly UPWARD & SLIGHTLY INWARD into the plump hips!
      const lt = (v - 0.14) / 0.72;
      y = 0.016 + lt * (0.34 - 0.016);

      // Gentle padded paw swell near sole, tapering subtly inward as it merges cleanly into lower torso
      const footPad = 0.010 * Math.exp(-Math.pow((lt - 0.10) / 0.18, 2.0));
      radX = THREE.MathUtils.lerp(0.142, 0.128, smoothstep(0.25, 1.0, lt)) + footPad;
      radZ = THREE.MathUtils.lerp(0.172, 0.145, smoothstep(0.20, 1.0, lt)) + footPad * 1.1;

      // Shift upper thigh smoothly inward so outer silhouette stays 100% flush with the pear torso!
      xShift = -side * 0.045 * smoothstep(0.32, 1.0, lt);
      zShift = 0.020 * (1.0 - smoothstep(0.05, 0.72, lt));
      furMask = 0.46 + 0.46 * smoothstep(0.0, 0.28, lt);
    }

    for (let ir = 0; ir <= segRing; ir++) {
      const a = (ir / segRing) * Math.PI * 2.0;
      const sinA = Math.sin(a);
      const cosA = Math.cos(a);

      const toeBoost = cosA > 0 ? 0.010 * Math.pow(cosA, 2.0) * (1.0 - smoothstep(0.18, 0.55, v)) : 0.0;

      const x = baseCenterX + xShift + radX * sinA;
      const z = baseCenterZ + zShift + (radZ + toeBoost) * cosA;

      positions.push(x, y, z);
      combDirs.push(0.10 * sinA, -0.98, 0.10 * cosA);
      furMasks.push(furMask);
      partIds.push(2.0);
    }
  }

  const stride = segRing + 1;
  for (let ih = 0; ih < segH; ih++) {
    for (let ir = 0; ir < segRing; ir++) {
      const a = ih * stride + ir;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b);
      indices.push(d, c, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aCombDir', new THREE.Float32BufferAttribute(combDirs, 3));
  geo.setAttribute('aFurMask', new THREE.Float32BufferAttribute(furMasks, 1));
  geo.setAttribute('aPartId', new THREE.Float32BufferAttribute(partIds, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  weldPeriodicSeamNormals(geo, segRing, segH);
  return geo;
}

/**
 * Merges multiple custom BufferGeometries into one unified plush base geometry for 1-draw-call shell rendering.
 */
function mergeFurGeometries(geos) {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geos) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const combDirs = new Float32Array(totalVerts * 3);
  const furMasks = new Float32Array(totalVerts);
  const partIds = new Float32Array(totalVerts);
  const indices = new Uint32Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  for (const g of geos) {
    const count = g.attributes.position.count;
    positions.set(g.attributes.position.array, vOff * 3);
    normals.set(g.attributes.normal.array, vOff * 3);
    combDirs.set(g.attributes.aCombDir.array, vOff * 3);
    furMasks.set(g.attributes.aFurMask.array, vOff);
    partIds.set(g.attributes.aPartId.array, vOff);

    const gIdx = g.index.array;
    for (let k = 0; k < gIdx.length; k++) {
      indices[iOff + k] = gIdx[k] + vOff;
    }

    vOff += count;
    iOff += gIdx.length;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('aCombDir', new THREE.BufferAttribute(combDirs, 3));
  merged.setAttribute('aFurMask', new THREE.BufferAttribute(furMasks, 1));
  merged.setAttribute('aPartId', new THREE.BufferAttribute(partIds, 1));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

/**
 * Builds the velvety warm-cream squircle face dome tucked deeply inside the rolled plush hood collar (ZERO gap!).
 */
function createFaceMesh() {
  const segR = 36;
  const segA = 84;

  const positions = [];
  const uvs = [];
  const indices = [];

  // Oversized tucked rim (1.16) ensures zero chin or cheek gap from every angle!
  const outerScale = 1.16;

  for (let ir = 0; ir <= segR; ir++) {
    const rNorm = ir / segR;
    const rEff = rNorm * outerScale;

    for (let ia = 0; ia <= segA; ia++) {
      const a = (ia / segA) * Math.PI * 2.0;
      const ca = Math.cos(a);
      const sa = Math.sin(a);

      const denom = Math.pow(
        Math.pow(Math.abs(ca), FACE_SQUIRCLE_P) + Math.pow(Math.abs(sa), FACE_SQUIRCLE_P),
        1.0 / FACE_SQUIRCLE_P
      );
      const sx = (ca / denom) * rEff;
      const sy = (sa / denom) * rEff;

      const x = sx * FACE_HALF_W;
      const y = FACE_CENTER_Y + sy * FACE_HALF_H;
      let z = getFaceSurfaceZ(x, y);

      if (rNorm > 0.80) {
        const tuck = smoothstep(0.80, 1.0, rNorm);
        z -= 0.052 * tuck * tuck;
      }

      positions.push(x, y, z);
      uvs.push(0.5 + sx * 0.45, 0.5 + sy * 0.45);
    }
  }

  const stride = segA + 1;
  for (let ir = 0; ir < segR; ir++) {
    for (let ia = 0; ia < segA; ia++) {
      const a = ir * stride + ia;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d);
      indices.push(d, b, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const { colorMap, roughnessMap } = createFaceTextures(1024);

  const mat = new THREE.MeshPhysicalMaterial({
    map: colorMap,
    roughnessMap,
    roughness: 0.78,
    metalness: 0.0,
    sheen: 0.40,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color(0xffe4c4),
    clearcoat: 0.03,
    clearcoatRoughness: 0.85,
    envMapIntensity: 0.65,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Creates a raycastable-but-invisible hit target material (visible: true so Three.js Raycaster ALWAYS hits it!).
 */
function createHitTargetMaterial() {
  return new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    colorWrite: false,
  });
}

/**
 * Builds a single interactive eye unit:
 * - Deep jet-black glossy glass bead eye (controlled dielectric reflection -> deep black + crisp studio white catchlight!)
 * - Subtle embedded socket AO ring
 * - Smooth animated 3D closed eyelid arc (`︶`)
 * - Generous raycastable invisible tap sphere
 */
function createInteractiveEye(side, name) {
  const group = new THREE.Group();
  const x = side * EYE_X;
  const y = EYE_Y;
  const z = getFaceSurfaceZ(x, y);
  const normal = getFaceSurfaceNormal(x, y);

  group.position.set(x, y, z);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  group.quaternion.copy(quat);

  // 1. Deep obsidian jet-black glass safety bead eye matching photo-1.jpg!
  // Controlled low envMapIntensity keeps 95% of the eye lush pitch-black while studio catchlight dots gleam cleanly!
  const beadGeo = new THREE.SphereGeometry(0.036, 32, 24);
  const beadMat = new THREE.MeshStandardMaterial({
    color: 0x020202,
    roughness: 0.08,
    metalness: 0.0,
    envMapIntensity: 0.09,
  });
  const beadMesh = new THREE.Mesh(beadGeo, beadMat);
  beadMesh.scale.set(1.0, 1.03, 0.68);
  beadMesh.position.z = 0.0038;
  group.add(beadMesh);

  // Crisp primary photographic softbox catchlight + subtle micro secondary glint
  const glintGeo = new THREE.SphereGeometry(0.0086, 14, 12);
  const glintMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
  });
  const glintMesh = new THREE.Mesh(glintGeo, glintMat);
  glintMesh.scale.set(0.95, 1.05, 0.30);
  glintMesh.position.set(0.0115, 0.0135, 0.0245);
  beadMesh.add(glintMesh);

  const glint2Geo = new THREE.SphereGeometry(0.0036, 10, 8);
  const glint2Mat = new THREE.MeshBasicMaterial({
    color: 0xfff4e4,
    transparent: true,
    opacity: 0.42,
  });
  const glint2Mesh = new THREE.Mesh(glint2Geo, glint2Mat);
  glint2Mesh.scale.set(1.0, 1.0, 0.30);
  glint2Mesh.position.set(-0.010, -0.011, 0.0238);
  beadMesh.add(glint2Mesh);

  // 2. Subtle warm socket shadow ring right around the bead eye perimeter
  const socketGeo = new THREE.RingGeometry(0.030, 0.044, 32);
  const socketMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uStrength: { value: 0.32 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = position.xy / 0.044;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uStrength;
      varying vec2 vUv;
      void main() {
        float r = length(vUv);
        float a = (1.0 - smoothstep(0.68, 1.0, r)) * uStrength;
        gl_FragColor = vec4(0.36, 0.22, 0.14, a);
      }
    `,
  });
  const socketRing = new THREE.Mesh(socketGeo, socketMat);
  socketRing.position.z = 0.0015;
  group.add(socketRing);

  // 3. Cute sculpted closed-eye curved arc (`︶`, matching character_expressions_ref!)
  const arcPts = [];
  const arcSteps = 26;
  const arcHalfW = 0.040;
  const arcDip = 0.015;
  for (let i = 0; i <= arcSteps; i++) {
    const t = (i / arcSteps) * 2.0 - 1.0;
    const ax = t * arcHalfW;
    const ay = -arcDip * (1.0 - t * t) + 0.004;
    const az = 0.0042 - 0.0050 * (t * t);
    arcPts.push(new THREE.Vector3(ax, ay, az));
  }
  const arcCurve = new THREE.CatmullRomCurve3(arcPts);
  const arcGeo = new THREE.TubeGeometry(arcCurve, 28, 0.0052, 12, false);
  const arcMat = new THREE.MeshStandardMaterial({
    color: 0x1a1310,
    roughness: 0.58,
    metalness: 0.0,
  });
  const closedArc = new THREE.Mesh(arcGeo, arcMat);

  const capGeo = new THREE.SphereGeometry(0.0052, 10, 8);
  const capL = new THREE.Mesh(capGeo, arcMat);
  capL.position.copy(arcPts[0]);
  const capR = new THREE.Mesh(capGeo, arcMat);
  capR.position.copy(arcPts[arcPts.length - 1]);
  closedArc.add(capL, capR);

  // Soft warm cream-skin subtle upper eyelid cushion above the closed arc
  const lidPuffGeo = new THREE.SphereGeometry(0.035, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const lidPuffMat = new THREE.MeshPhysicalMaterial({
    color: 0xfadbb4,
    roughness: 0.80,
    sheen: 0.35,
    sheenColor: new THREE.Color(0xffe4c4),
  });
  const lidPuff = new THREE.Mesh(lidPuffGeo, lidPuffMat);
  lidPuff.scale.set(1.04, 0.62, 0.22);
  lidPuff.position.set(0, 0.004, 0.001);
  closedArc.add(lidPuff);

  closedArc.scale.set(0.001, 0.001, 0.001);
  closedArc.visible = false;
  group.add(closedArc);

  // 4. Generous raycastable invisible tap target sphere
  const hitGeo = new THREE.SphereGeometry(0.092, 14, 10);
  const hitMesh = new THREE.Mesh(hitGeo, createHitTargetMaterial());
  hitMesh.position.z = 0.025;
  hitMesh.name = name;
  hitMesh.userData.interactivePart = name;
  group.add(hitMesh);

  function setClosedAmount(t) {
    const c = Math.max(0, Math.min(1, t));

    const openScaleY = Math.max(0.001, 1.0 - smoothstep(0.0, 0.72, c));
    const openScaleXZ = Math.max(0.001, 1.0 - 0.28 * smoothstep(0.2, 0.85, c));
    beadMesh.visible = c < 0.86;
    beadMesh.scale.set(openScaleXZ, 1.03 * openScaleY, 0.68 * openScaleXZ);
    beadMesh.position.z = THREE.MathUtils.lerp(0.0035, -0.016, smoothstep(0.0, 0.82, c));

    socketMat.uniforms.uStrength.value = 0.32 * (1.0 - c * 0.85);

    const arcT = smoothstep(0.32, 1.0, c);
    closedArc.visible = arcT > 0.01;
    if (closedArc.visible) {
      closedArc.scale.set(0.65 + 0.35 * arcT, arcT, 0.5 + 0.5 * arcT);
      closedArc.position.z = THREE.MathUtils.lerp(-0.004, 0.001, arcT);
    }
  }

  setClosedAmount(0);

  return { group, hitMesh, setClosedAmount };
}

/**
 * Builds the interactive sculpted mouth:
 * - Closed state (default matching photo-1.jpg): dainty curved dark-espresso smile (`◡`)
 * - Open state (matching character_expressions_ref): clean D-shaped open happy mouth with deep cavity & pink tongue
 *   (fixed duplicate seam point so the closed lip rim is 100% smooth with ZERO upper-left corner knot!)
 */
function createInteractiveMouth() {
  const group = new THREE.Group();
  const z = getFaceSurfaceZ(0, MOUTH_Y);
  const normal = getFaceSurfaceNormal(0, MOUTH_Y);
  group.position.set(0, MOUTH_Y, z);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  group.quaternion.copy(quat);

  // 1. Default Closed Smile Line (`◡`, refined smaller & cuter like photo-1.jpg!)
  const smilePts = [];
  const steps = 26;
  const smileHalfW = 0.039;
  const smileDepth = 0.0165;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 2.0 - 1.0;
    const mx = t * smileHalfW;
    const my = -smileDepth * (1.0 - t * t) + 0.006;
    const mz = 0.0040 - 0.0044 * (t * t);
    smilePts.push(new THREE.Vector3(mx, my, mz));
  }
  const smileCurve = new THREE.CatmullRomCurve3(smilePts);
  const smileGeo = new THREE.TubeGeometry(smileCurve, 28, 0.0050, 12, false);
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1a1310,
    roughness: 0.56,
    metalness: 0.0,
  });
  const closedSmile = new THREE.Mesh(smileGeo, darkMat);

  const capGeo = new THREE.SphereGeometry(0.0050, 10, 8);
  const capL = new THREE.Mesh(capGeo, darkMat);
  capL.position.copy(smilePts[0]);
  const capR = new THREE.Mesh(capGeo, darkMat);
  capR.position.copy(smilePts[smilePts.length - 1]);
  closedSmile.add(capL, capR);
  group.add(closedSmile);

  // 2. Clean Open Happy Mouth Assembly (D-shape cavity + silky seamless lip border + plump rosy tongue!)
  const openGroup = new THREE.Group();
  openGroup.position.set(0, -0.006, 0.003);

  const mouthShape = new THREE.Shape();
  mouthShape.moveTo(-0.048, 0.014);
  mouthShape.quadraticCurveTo(0.0, 0.007, 0.048, 0.014);
  mouthShape.quadraticCurveTo(0.058, 0.012, 0.052, -0.008);
  mouthShape.bezierCurveTo(0.043, -0.044, -0.043, -0.044, -0.052, -0.008);
  mouthShape.quadraticCurveTo(-0.058, 0.012, -0.048, 0.014);

  const cavityGeo = new THREE.ShapeGeometry(mouthShape, 32);
  const posA = cavityGeo.attributes.position;
  for (let i = 0; i < posA.count; i++) {
    const px = posA.getX(i);
    const py = posA.getY(i);
    const r = Math.hypot(px / 0.058, (py + 0.01) / 0.035);
    const pz = -0.008 * Math.max(0, 1.0 - r * r) - 0.0055 * (px * px / 0.0032);
    posA.setZ(i, pz);
  }
  cavityGeo.computeVertexNormals();

  const cavityMat = new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: /* glsl */ `
      varying vec2 vLocal;
      void main() {
        vLocal = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vLocal;
      void main() {
        float topShade = smoothstep(-0.038, 0.014, vLocal.y);
        vec3 deepCol = vec3(0.045, 0.014, 0.012);
        vec3 warmCol = vec3(0.135, 0.042, 0.038);
        vec3 col = mix(warmCol, deepCol, topShade * 0.72);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const cavityMesh = new THREE.Mesh(cavityGeo, cavityMat);
  cavityMesh.position.z = 0.0032;
  openGroup.add(cavityMesh);

  // Drop duplicate last point from getSpacedPoints so closed CatmullRomCurve3 has ZERO tangent kink!
  const rawPts2D = mouthShape.getSpacedPoints(48);
  const uniquePts2D = rawPts2D.slice(0, -1);
  const rimPts3D = uniquePts2D.map((p) => {
    const pz = 0.0026 - 0.0052 * (p.x * p.x / 0.0032);
    return new THREE.Vector3(p.x, p.y, pz);
  });
  const rimCurve = new THREE.CatmullRomCurve3(rimPts3D, true, 'centripetal');
  const rimGeo = new THREE.TubeGeometry(rimCurve, 56, 0.0036, 10, true);
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x3b1c17,
    roughness: 0.62,
    metalness: 0.0,
  });
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  openGroup.add(rimMesh);

  // Plump rosy-pink sculpted 3D tongue nestled warmly inside the lower mouth cavity
  const tongueGeo = new THREE.SphereGeometry(0.032, 24, 18);
  const tongueMat = new THREE.MeshPhysicalMaterial({
    color: 0xec868e,
    roughness: 0.34,
    metalness: 0.0,
    clearcoat: 0.35,
    clearcoatRoughness: 0.28,
    sheen: 0.25,
    sheenColor: new THREE.Color(0xffb5bc),
  });
  const tongueMesh = new THREE.Mesh(tongueGeo, tongueMat);
  tongueMesh.scale.set(1.10, 0.56, 0.42);
  tongueMesh.position.set(0.0, -0.022, 0.0014);
  openGroup.add(tongueMesh);

  openGroup.scale.set(0.001, 0.001, 0.001);
  openGroup.visible = false;
  group.add(openGroup);

  // 3. Generous raycastable invisible tap target sphere for mouth
  const hitGeo = new THREE.SphereGeometry(0.095, 14, 10);
  const hitMesh = new THREE.Mesh(hitGeo, createHitTargetMaterial());
  hitMesh.position.set(0, -0.005, 0.026);
  hitMesh.name = 'mouth';
  hitMesh.userData.interactivePart = 'mouth';
  group.add(hitMesh);

  function setOpenAmount(t) {
    const o = Math.max(0, Math.min(1, t));

    const closedFade = 1.0 - smoothstep(0.0, 0.38, o);
    closedSmile.visible = closedFade > 0.01;
    if (closedSmile.visible) {
      closedSmile.scale.set(1.0 + 0.14 * o, Math.max(0.001, closedFade), 1.0);
    }

    const openPop = smoothstep(0.14, 1.0, o);
    openGroup.visible = openPop > 0.01;
    if (openGroup.visible) {
      const sx = 0.62 + 0.38 * smoothstep(0.0, 0.75, openPop);
      const sy = Math.pow(openPop, 0.85);
      openGroup.scale.set(sx, sy, 0.55 + 0.45 * openPop);
    }
  }

  setOpenAmount(0);

  return { group, hitMesh, setOpenAmount };
}

/**
 * Builds the complete photorealistic 3D plush character.
 */
export function createPlushCharacter(moodConfig, { shellCount = 34 } = {}) {
  const root = new THREE.Group();
  root.name = 'PlushCharacterRoot';

  const rig = new THREE.Group();
  root.add(rig);

  // 1. Unified sculpted plush anatomy (body + rolled hood collar + left/right arms + left/right grounded legs)
  const bodyGeo = createSculptedBodyGeometry();
  const collarGeo = createPlushHoodCollarGeometry();
  const armLGeo = createSculptedArmGeometry(-1);
  const armRGeo = createSculptedArmGeometry(+1);
  const legLGeo = createSculptedLegGeometry(-1);
  const legRGeo = createSculptedLegGeometry(+1);
  const basePlushGeo = mergeFurGeometries([bodyGeo, collarGeo, armLGeo, armRGeo, legLGeo, legRGeo]);

  // 2. Shadow-casting inner opaque proxy mesh
  const shadowProxyMat = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
  });
  const shadowProxy = new THREE.Mesh(basePlushGeo, shadowProxyMat);
  shadowProxy.castShadow = true;
  shadowProxy.receiveShadow = false;
  rig.add(shadowProxy);

  // 3. Multi-Shell Volumetric Fur InstancedMesh (1 draw call for entire plush coat!)
  const SHELL_COUNT = shellCount;
  const furGeo = new THREE.InstancedBufferGeometry();
  furGeo.index = basePlushGeo.index;
  furGeo.attributes.position = basePlushGeo.attributes.position;
  furGeo.attributes.normal = basePlushGeo.attributes.normal;
  furGeo.attributes.aCombDir = basePlushGeo.attributes.aCombDir;
  furGeo.attributes.aFurMask = basePlushGeo.attributes.aFurMask;
  furGeo.attributes.aPartId = basePlushGeo.attributes.aPartId;

  const shellIndices = new Float32Array(SHELL_COUNT);
  for (let i = 0; i < SHELL_COUNT; i++) {
    shellIndices[i] = i;
  }
  furGeo.setAttribute('aShellIndex', new THREE.InstancedBufferAttribute(shellIndices, 1));
  furGeo.instanceCount = SHELL_COUNT;

  const strandTex = createFurStrandTexture(512);
  const furMaterial = createPlushFurMaterial(strandTex, moodConfig);
  furMaterial.uniforms.uShellCount.value = SHELL_COUNT;

  const furMesh = new THREE.Mesh(furGeo, furMaterial);
  furMesh.frustumCulled = false;
  rig.add(furMesh);

  // 4. Velvety Warm-Cream Face Dome
  const faceMesh = createFaceMesh();
  rig.add(faceMesh);

  // 5. Independent Left & Right Interactive Jet-Black Bead Eyes + Animated Eyelids
  const leftEye = createInteractiveEye(-1, 'leftEye');
  const rightEye = createInteractiveEye(+1, 'rightEye');
  rig.add(leftEye.group, rightEye.group);

  // 6. Interactive Sculpted Mouth
  const mouth = createInteractiveMouth();
  rig.add(mouth.group);

  const interactiveTargets = [leftEye.hitMesh, rightEye.hitMesh, mouth.hitMesh];

  const state = {
    leftEyeClosed: false,
    rightEyeClosed: false,
    mouthOpen: false,

    leftEyeValue: 0,
    rightEyeValue: 0,
    mouthValue: 0,

    blinkTimer: 3.8,
    blinkProgress: 0,
    isBlinking: false,

    bounceVel: 0,
    bouncePos: 0,
    tiltTargetZ: 0,
    tiltZ: 0,

    furInertia: new THREE.Vector3(),
  };

  function triggerBounce(strength = 0.42, tiltZ = 0) {
    state.bounceVel = strength;
    state.tiltTargetZ = tiltZ;
  }

  function toggleLeftEye() {
    state.leftEyeClosed = !state.leftEyeClosed;
    triggerBounce(0.32, state.leftEyeClosed ? 0.025 : 0);
    return state.leftEyeClosed;
  }

  function toggleRightEye() {
    state.rightEyeClosed = !state.rightEyeClosed;
    triggerBounce(0.32, state.rightEyeClosed ? -0.025 : 0);
    return state.rightEyeClosed;
  }

  function toggleBothEyes() {
    const nextClosed = !(state.leftEyeClosed && state.rightEyeClosed);
    state.leftEyeClosed = nextClosed;
    state.rightEyeClosed = nextClosed;
    triggerBounce(0.38, 0);
    return nextClosed;
  }

  function toggleMouth() {
    state.mouthOpen = !state.mouthOpen;
    triggerBounce(state.mouthOpen ? 0.52 : 0.28, 0);
    return state.mouthOpen;
  }

  function setExpressions({ leftEyeClosed, rightEyeClosed, mouthOpen } = {}) {
    if (typeof leftEyeClosed === 'boolean') state.leftEyeClosed = leftEyeClosed;
    if (typeof rightEyeClosed === 'boolean') state.rightEyeClosed = rightEyeClosed;
    if (typeof mouthOpen === 'boolean') state.mouthOpen = mouthOpen;
  }

  function setFurInertia(ix, iy, iz) {
    state.furInertia.set(ix, iy, iz);
  }

  function update(dt, elapsed) {
    const safeDt = Math.min(0.05, dt);

    state.blinkTimer -= safeDt;
    if (state.blinkTimer <= 0 && !state.isBlinking) {
      state.isBlinking = true;
      state.blinkProgress = 0;
    }

    let autoBlink = 0;
    if (state.isBlinking) {
      state.blinkProgress += safeDt * 6.8;
      if (state.blinkProgress >= Math.PI) {
        state.isBlinking = false;
        state.blinkProgress = 0;
        state.blinkTimer = 3.8 + Math.random() * 3.0;
      } else {
        autoBlink = Math.pow(Math.sin(state.blinkProgress), 1.4);
      }
    }

    const lerpSpeed = 1.0 - Math.exp(-15.0 * safeDt);
    const targetL = state.leftEyeClosed ? 1.0 : 0.0;
    const targetR = state.rightEyeClosed ? 1.0 : 0.0;
    const targetM = state.mouthOpen ? 1.0 : 0.0;

    state.leftEyeValue += (targetL - state.leftEyeValue) * lerpSpeed;
    state.rightEyeValue += (targetR - state.rightEyeValue) * lerpSpeed;
    state.mouthValue += (targetM - state.mouthValue) * lerpSpeed;

    leftEye.setClosedAmount(Math.max(state.leftEyeValue, autoBlink));
    rightEye.setClosedAmount(Math.max(state.rightEyeValue, autoBlink));
    mouth.setOpenAmount(state.mouthValue);

    const stiffness = 135.0;
    const damping = 12.5;
    const acc = -stiffness * state.bouncePos - damping * state.bounceVel;
    state.bounceVel += acc * safeDt;
    state.bouncePos += state.bounceVel * safeDt;

    state.tiltTargetZ *= Math.exp(-3.5 * safeDt);
    state.tiltZ += (state.tiltTargetZ - state.tiltZ) * (1.0 - Math.exp(-10.0 * safeDt));

    const breath = Math.sin(elapsed * 1.85) * 0.008;
    const sy = 1.0 + breath + state.bouncePos * 0.14;
    const sxz = 1.0 - breath * 0.45 - state.bouncePos * 0.07;

    rig.scale.set(sxz, sy, sxz);
    rig.rotation.z = state.tiltZ;

    furMaterial.uniforms.uTime.value = elapsed;
    furMaterial.uniforms.uInertia.value.lerp(state.furInertia, 1.0 - Math.exp(-12.0 * safeDt));
  }

  return {
    root,
    rig,
    furMaterial,
    interactiveTargets,
    toggleLeftEye,
    toggleRightEye,
    toggleBothEyes,
    toggleMouth,
    setExpressions,
    setFurInertia,
    applyMood: (moodCfg) => furMaterial.userData.applyMood(moodCfg),
    getState: () => ({
      leftEyeClosed: state.leftEyeClosed,
      rightEyeClosed: state.rightEyeClosed,
      mouthOpen: state.mouthOpen,
    }),
    update,
  };
}
