import * as THREE from 'three';

/**
 * Mobile-first & desktop-polished orbital touch/mouse controller + precision tap raycaster.
 *
 * - Single-finger / mouse drag: turns seamlessly left/right (full 360°) and up/down (-14° .. +62°).
 * - Two-finger pinch / mouse wheel: smooth zoom in/out (1.75m .. 4.6m).
 * - Tap (< 10px drag & < 380ms): raycasts against generous eye & mouth hit spheres to toggle expressions!
 * - Passes smooth angular velocity to the character fur shader for tactile fiber micro-inertia.
 */
export function createTouchController({
  canvas,
  camera,
  interactiveTargets,
  onTapPart,
  onInertiaChange,
}) {
  const DEFAULT_TARGET_Y = 0.85;
  const target = new THREE.Vector3(0, DEFAULT_TARGET_Y, 0);

  // Spherical camera coordinates (yaw=0 looks straight at +Z front of character)
  const DEFAULT_YAW = 0.0;
  const DEFAULT_PITCH = 0.06; // ~3.4° classic editorial toy studio elevation
  const DEFAULT_DIST = 4.05;  // Frames full plush silhouette + grounded feet & floor shadow cleanly above dock!

  const MIN_PITCH = -0.22; // Low upward angle safely above studio floor
  const MAX_PITCH = 1.08;  // Overhead inspection
  const MIN_DIST = 1.65;
  const MAX_DIST = 5.4;

  const state = {
    yaw: DEFAULT_YAW,
    pitch: DEFAULT_PITCH,
    dist: DEFAULT_DIST,
    targetYaw: DEFAULT_YAW,
    targetPitch: DEFAULT_PITCH,
    targetDist: DEFAULT_DIST,
    velYaw: 0,
    velPitch: 0,
  };

  // Multi-pointer tracking (works uniformly across iPhone Safari Touch, Android, Trackpad, and Mouse!)
  const activePointers = new Map();
  let isDragging = false;
  let downPos = { x: 0, y: 0 };
  let downTime = 0;
  let totalMoved = 0;
  let prevCentroid = { x: 0, y: 0 };
  let prevPinchDist = 0;

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const worldPosTmp = new THREE.Vector3();
  const worldQuatTmp = new THREE.Quaternion();
  const forwardTmp = new THREE.Vector3();
  const toCamTmp = new THREE.Vector3();
  const closestPtTmp = new THREE.Vector3();

  function getPointerNDC(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    return ndc;
  }

  function pickInteractivePart(clientX, clientY) {
    camera.updateMatrixWorld(true);
    getPointerNDC(clientX, clientY);
    raycaster.setFromCamera(ndc, camera);

    // 1. Analytical ray-to-sphere intersection selecting the feature closest to the tapped ray!
    let bestPart = null;
    let bestPerpDist = Infinity;

    for (let i = 0; i < interactiveTargets.length; i++) {
      const targetObj = interactiveTargets[i];
      targetObj.updateWorldMatrix(true, false);
      targetObj.getWorldPosition(worldPosTmp);

      // Only allow tapping eyes/mouth when the face is generally facing the camera (prevents back-of-head taps!)
      targetObj.getWorldQuaternion(worldQuatTmp);
      forwardTmp.set(0, 0, 1).applyQuaternion(worldQuatTmp).normalize();
      toCamTmp.subVectors(camera.position, worldPosTmp).normalize();
      if (forwardTmp.dot(toCamTmp) < 0.05) continue;

      const hitRadius = targetObj.geometry?.parameters?.radius || 0.092;
      raycaster.ray.closestPointToPoint(worldPosTmp, closestPtTmp);
      const perpDist = closestPtTmp.distanceTo(worldPosTmp);
      if (perpDist <= hitRadius && perpDist < bestPerpDist) {
        bestPerpDist = perpDist;
        bestPart = targetObj.userData.interactivePart || targetObj.name;
      }
    }

    if (bestPart) return bestPart;

    // 2. Standard Three.js mesh raycast fallback
    const hits = raycaster.intersectObjects(interactiveTargets, false);
    if (hits.length > 0) {
      return hits[0].object.userData.interactivePart || hits[0].object.name;
    }
    return null;
  }

  function computeCentroidAndPinch() {
    const pts = Array.from(activePointers.values());
    if (pts.length === 1) {
      return { x: pts[0].x, y: pts[0].y, pinch: 0 };
    }
    const x = (pts[0].x + pts[1].x) * 0.5;
    const y = (pts[0].y + pts[1].y) * 0.5;
    const pinch = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    return { x, y, pinch };
  }

  function onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    canvas.setPointerCapture?.(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1) {
      isDragging = true;
      downPos = { x: e.clientX, y: e.clientY };
      downTime = performance.now();
      totalMoved = 0;
      prevCentroid = { x: e.clientX, y: e.clientY };
      prevPinchDist = 0;
      canvas.classList.add('is-dragging');
    } else if (activePointers.size === 2) {
      const info = computeCentroidAndPinch();
      prevCentroid = { x: info.x, y: info.y };
      prevPinchDist = info.pinch;
      totalMoved = 999; // Pinch gesture is never a tap
    }
  }

  function onPointerMove(e) {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const info = computeCentroidAndPinch();
      const dx = info.x - prevCentroid.x;
      const dy = info.y - prevCentroid.y;

      totalMoved += Math.hypot(dx, dy);

      const scale = Math.min(window.innerWidth, window.innerHeight);
      const sensitivity = 3.1 / Math.max(360, scale);

      state.targetYaw -= dx * sensitivity;
      state.targetPitch = THREE.MathUtils.clamp(
        state.targetPitch + dy * sensitivity * 0.85,
        MIN_PITCH,
        MAX_PITCH
      );

      if (activePointers.size >= 2 && prevPinchDist > 1) {
        const pinchDelta = info.pinch - prevPinchDist;
        state.targetDist = THREE.MathUtils.clamp(
          state.targetDist - pinchDelta * 0.0065,
          MIN_DIST,
          MAX_DIST
        );
        prevPinchDist = info.pinch;
      }

      prevCentroid = { x: info.x, y: info.y };
      return;
    }

    if (e.pointerType === 'mouse') {
      const hovered = pickInteractivePart(e.clientX, e.clientY);
      canvas.classList.toggle('is-interactive-hover', Boolean(hovered));
    }
  }

  function onPointerUp(e) {
    const wasSingle = activePointers.size === 1 && activePointers.has(e.pointerId);
    activePointers.delete(e.pointerId);

    if (wasSingle) {
      const elapsed = performance.now() - downTime;
      const moveDist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      // Generous 1400ms tap window so both crisp mobile taps and slower software-rendered clicks always register!
      if (totalMoved < 16 && moveDist < 16 && elapsed < 1400) {
        const part = pickInteractivePart(e.clientX, e.clientY);
        if (part && onTapPart) {
          onTapPart(part);
        }
      }
    }

    if (activePointers.size === 0) {
      isDragging = false;
      canvas.classList.remove('is-dragging');
    } else if (activePointers.size === 1) {
      const info = computeCentroidAndPinch();
      prevCentroid = { x: info.x, y: info.y };
      prevPinchDist = 0;
    }
  }

  function onWheel(e) {
    e.preventDefault();
    const delta = e.deltaY * 0.0018;
    state.targetDist = THREE.MathUtils.clamp(state.targetDist + delta, MIN_DIST, MAX_DIST);
  }

  // Prevent iOS Safari gesture pinch/scroll interference on the canvas
  function preventGesture(e) {
    e.preventDefault();
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('gesturestart', preventGesture, { passive: false });
  canvas.addEventListener('gesturechange', preventGesture, { passive: false });

  function resetView() {
    const nearestTurn = Math.round(state.targetYaw / (Math.PI * 2)) * (Math.PI * 2);
    state.targetYaw = nearestTurn + DEFAULT_YAW;
    state.targetPitch = DEFAULT_PITCH;
    state.targetDist = DEFAULT_DIST;
    target.y = DEFAULT_TARGET_Y;
  }

  function setView(yawDeg, pitchDeg, dist = DEFAULT_DIST, instant = false, targetY = DEFAULT_TARGET_Y) {
    const yawRad = THREE.MathUtils.degToRad(yawDeg);
    const pitchRad = THREE.MathUtils.clamp(THREE.MathUtils.degToRad(pitchDeg), MIN_PITCH, MAX_PITCH);
    const clampedDist = THREE.MathUtils.clamp(dist, MIN_DIST, MAX_DIST);
    state.targetYaw = yawRad;
    state.targetPitch = pitchRad;
    state.targetDist = clampedDist;
    target.y = targetY;
    if (instant) {
      state.yaw = yawRad;
      state.pitch = pitchRad;
      state.dist = clampedDist;
      updateCameraTransform();
    }
  }

  function updateCameraTransform() {
    const cosP = Math.cos(state.pitch);
    const sinP = Math.sin(state.pitch);
    const sinY = Math.sin(state.yaw);
    const cosY = Math.cos(state.yaw);

    const cx = target.x + state.dist * cosP * sinY;
    const cy = Math.max(0.16, target.y + state.dist * sinP);
    const cz = target.z + state.dist * cosP * cosY;

    camera.position.set(cx, cy, cz);
    camera.lookAt(target);
  }

  function update(dt) {
    const safeDt = Math.min(0.05, dt);
    const damp = 1.0 - Math.exp(-11.5 * safeDt);

    const prevYaw = state.yaw;
    const prevPitch = state.pitch;

    state.yaw += (state.targetYaw - state.yaw) * damp;
    state.pitch += (state.targetPitch - state.pitch) * damp;
    state.dist += (state.targetDist - state.dist) * damp;

    state.velYaw = (state.yaw - prevYaw) / Math.max(0.001, safeDt);
    state.velPitch = (state.pitch - prevPitch) / Math.max(0.001, safeDt);

    if (onInertiaChange) {
      // Subtle plush fur inertial sway when spinning fast!
      const ix = THREE.MathUtils.clamp(state.velYaw * 0.18, -0.8, 0.8);
      const iy = THREE.MathUtils.clamp(-state.velPitch * 0.14, -0.6, 0.6);
      onInertiaChange(ix, iy, 0);
    }

    updateCameraTransform();
  }

  updateCameraTransform();

  return {
    update,
    resetView,
    setView,
    getView: () => ({
      yawDeg: THREE.MathUtils.radToDeg(state.yaw),
      pitchDeg: THREE.MathUtils.radToDeg(state.pitch),
      dist: state.dist,
    }),
    isDragging: () => isDragging,
  };
}
