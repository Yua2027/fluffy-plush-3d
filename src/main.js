import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

import { createHDRStudio } from './scene/hdrStudio.js';
import { createPlushCharacter } from './character/characterBuilder.js';
import { createTouchController } from './controls/touchController.js';

/**
 * Subtle photographic finishing shader (barely perceptible lens vignette + organic micro-grain)
 * to eliminate sterile digital flatness while preserving warm studio clarity.
 */
const StudioFinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.14 },
    uGrain: { value: 0.008 },
    uTime: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uTime;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 col = texture2D(tDiffuse, vUv);

      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);
      float vig = 1.0 - r2 * uVignette * 1.4;
      col.rgb *= vig;

      float g = (hash12(gl_FragCoord.xy + fract(uTime) * 137.0) - 0.5) * uGrain;
      col.rgb += g;

      gl_FragColor = col;
    }
  `,
};

/**
 * Detects CPU software WebGL rasterizers (SwiftShader, llvmpipe, Mesa OffScreen)
 * via both standard RENDERER string and WEBGL_debug_renderer_info.
 */
function detectSoftwareRenderer(renderer) {
  try {
    const gl = renderer.getContext();
    const baseRenderer = String(gl.getParameter(gl.RENDERER) || '');
    if (/SwiftShader|llvmpipe|Software|Mesa OffScreen|Basic Render/i.test(baseRenderer)) {
      return true;
    }
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const unmasked = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      if (/SwiftShader|llvmpipe|Software|Mesa OffScreen|Basic Render/i.test(unmasked)) {
        return true;
      }
    }
  } catch {
    // Ignore extension errors
  }
  return false;
}

function init() {
  const appEl = document.getElementById('app');
  const canvas = document.getElementById('scene-canvas');

  // 1. WebGL2 Renderer with AgX Filmic HDR Tone Mapping & Soft Shadows
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
    preserveDrawingBuffer: true,
  });

  let isLowPower = detectSoftwareRenderer(renderer);
  const maxDpr = isLowPower ? 1 : Math.min(window.devicePixelRatio || 1, 2);

  renderer.setPixelRatio(maxDpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // 2. Scene & Photographic Portrait Camera (50mm-equivalent mild telephoto 34° FOV)
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    34,
    window.innerWidth / window.innerHeight,
    0.1,
    45
  );

  // 3. HDR Global Illumination Studio Environment, Softboxes, Floor Bounce & Grounded Contact Shadow
  const studio = createHDRStudio(renderer, scene, {
    enableRectLights: !isLowPower,
    shadowMapSize: isLowPower ? 512 : 2048,
  });

  // 4. Sculpted Multi-Shell Volumetric Plush Character + Interactive Eyes & Mouth
  const shellCount = isLowPower ? 18 : 34;
  const character = createPlushCharacter(studio.getMoodConfig('studio'), { shellCount });
  scene.add(character.root);

  // 5. HDR HalfFloat Post-Processing Pipeline on hardware GPUs (direct AgX HDR rendering on software GPUs)
  let composer = null;
  let bloomPass = null;
  let finishPass = null;

  if (!isLowPower) {
    const renderTarget = new THREE.WebGLRenderTarget(
      window.innerWidth,
      window.innerHeight,
      {
        type: THREE.HalfFloatType,
        samples: 4,
      }
    );
    composer = new EffectComposer(renderer, renderTarget);
    composer.setPixelRatio(maxDpr);
    composer.setSize(window.innerWidth, window.innerHeight);

    composer.addPass(new RenderPass(scene, camera));

    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.12,
      0.52,
      1.28
    );
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    finishPass = new ShaderPass(StudioFinishShader);
    composer.addPass(finishPass);
  } else {
    character.furMaterial.fragmentShader = character.furMaterial.fragmentShader.replace(
      'gl_FragColor = vec4(radiance, 1.0);',
      'gl_FragColor = vec4(radiance, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>'
    );
    character.furMaterial.needsUpdate = true;
  }

  // 6. UI Feedback & Dock Sync
  const btnEyes = document.getElementById('btn-eyes');
  const btnMouth = document.getElementById('btn-mouth');
  const btnReset = document.getElementById('btn-reset');
  const moodButtons = document.querySelectorAll('[data-mood]');
  const feedbackEl = document.getElementById('tap-feedback');

  let feedbackTimer = null;
  function showFeedback(text) {
    if (!feedbackEl) return;
    feedbackEl.textContent = text;
    feedbackEl.classList.add('is-visible');
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      feedbackEl.classList.remove('is-visible');
    }, 1800);
  }

  // Wake / render pacing system:
  // - Hardware GPUs: continuous 60fps living animation loop (breathing + periodic natural blinks)
  // - Software GPUs: on-demand animated wake window (renders smoothly during interaction, then goes idle so compositor never stalls!)
  let rafId = null;
  let activeUntil = performance.now() + 350;
  let lastTime = performance.now();
  const startTime = lastTime;

  function syncDomState() {
    if (!appEl) return;
    const st = character.getState();
    const v = controller.getView();
    appEl.dataset.ready = 'true';
    appEl.dataset.mood = studio.getCurrentMood();
    appEl.dataset.leftEye = st.leftEyeClosed ? 'closed' : 'open';
    appEl.dataset.rightEye = st.rightEyeClosed ? 'closed' : 'open';
    appEl.dataset.mouth = st.mouthOpen ? 'open' : 'closed';
    appEl.dataset.yaw = String(Math.round(v.yawDeg));
    appEl.dataset.pitch = String(Math.round(v.pitchDeg));
  }

  function wakeRenderer(durationMs = 550) {
    activeUntil = Math.max(activeUntil, performance.now() + durationMs);
    if (rafId === null) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  function syncExpressionUI() {
    const st = character.getState();
    const anyEyeClosed = st.leftEyeClosed || st.rightEyeClosed;
    const bothEyesClosed = st.leftEyeClosed && st.rightEyeClosed;

    btnEyes?.classList.toggle('is-active', anyEyeClosed);
    btnEyes?.setAttribute('aria-pressed', String(anyEyeClosed));
    const eyeIcon = btnEyes?.querySelector('.dock-icon');
    if (eyeIcon) {
      eyeIcon.textContent = bothEyesClosed ? '︶' : anyEyeClosed ? '😉' : '◉';
    }

    btnMouth?.classList.toggle('is-active', st.mouthOpen);
    btnMouth?.setAttribute('aria-pressed', String(st.mouthOpen));
    const mouthIcon = btnMouth?.querySelector('.dock-icon');
    if (mouthIcon) {
      mouthIcon.textContent = st.mouthOpen ? 'ᗜ' : '◡';
    }
    syncDomState();
  }

  function setMood(moodKey) {
    const cfg = studio.applyMood(moodKey);
    character.applyMood(cfg);
    document.body.dataset.mood = moodKey;

    if (finishPass) {
      finishPass.uniforms.uVignette.value = moodKey === 'cozy' ? 0.34 : 0.14;
    }
    if (bloomPass) {
      bloomPass.strength = moodKey === 'cozy' ? 0.22 : 0.12;
    }

    moodButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.mood === moodKey);
    });
    syncDomState();
    wakeRenderer(300);
  }

  // 7. Touch & Mouse Orbital Rotation + Precision Eye/Mouth Tap Raycaster
  const controller = createTouchController({
    canvas,
    camera,
    interactiveTargets: character.interactiveTargets,
    onTapPart: (part) => {
      if (part === 'leftEye') {
        const closed = character.toggleLeftEye();
        showFeedback(closed ? '左目を閉じました' : '左目を開けました');
      } else if (part === 'rightEye') {
        const closed = character.toggleRightEye();
        showFeedback(closed ? '右目を閉じました' : '右目を開けました');
      } else if (part === 'mouth') {
        const open = character.toggleMouth();
        showFeedback(open ? '口を開けました' : '口を閉じました');
      }
      if (isLowPower) {
        for (let i = 0; i < 18; i++) character.update(0.04, 0.0);
        syncExpressionUI();
        renderOnce(0.016, 0.0);
      } else {
        syncExpressionUI();
        wakeRenderer(800);
      }
    },
    onInertiaChange: (ix, iy, iz) => {
      character.setFurInertia(ix, iy, iz);
    },
  });

  // Wake renderer only when actively dragging or scrolling (so pointerdown -> pointerup tap never stalls!)
  window.addEventListener('pointermove', () => {
    if (controller.isDragging()) wakeRenderer(650);
  }, { passive: true });
  canvas.addEventListener('wheel', () => wakeRenderer(650), { passive: true });

  // Dock button events
  btnEyes?.addEventListener('click', () => {
    const closed = character.toggleBothEyes();
    if (isLowPower) {
      for (let i = 0; i < 16; i++) character.update(0.04, 0.0);
    }
    showFeedback(closed ? '両目を閉じました' : '両目を開けました');
    syncExpressionUI();
    wakeRenderer(isLowPower ? 120 : 800);
  });

  btnMouth?.addEventListener('click', () => {
    const open = character.toggleMouth();
    if (isLowPower) {
      for (let i = 0; i < 16; i++) character.update(0.04, 0.0);
    }
    showFeedback(open ? '口を開けました' : '口を閉じました');
    syncExpressionUI();
    wakeRenderer(isLowPower ? 120 : 800);
  });

  btnReset?.addEventListener('click', () => {
    controller.resetView();
    if (isLowPower) {
      controller.setView(0, 3.4, 4.05, true);
    }
    showFeedback('正面にリセット');
    syncDomState();
    wakeRenderer(isLowPower ? 120 : 800);
  });

  moodButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setMood(btn.dataset.mood);
    });
  });

  // Support optional URL query/hash presets (e.g. #yaw=35&pitch=8&dist=3.8&targetY=0.85&eyes=closed&mouth=open&mood=golden)
  function applyParamsFromURL() {
    const raw = (window.location.hash || '').replace(/^#/, '') || (window.location.search || '').replace(/^\?/, '');
    if (!raw) return;
    const params = new URLSearchParams(raw);
    if (params.has('mood')) {
      setMood(params.get('mood'));
    }
    if (params.has('yaw') || params.has('pitch') || params.has('dist') || params.has('targetY')) {
      const cur = controller.getView();
      const yaw = params.has('yaw') ? parseFloat(params.get('yaw')) : cur.yawDeg;
      const pitch = params.has('pitch') ? parseFloat(params.get('pitch')) : cur.pitchDeg;
      const dist = params.has('dist') ? parseFloat(params.get('dist')) : cur.dist;
      const targetY = params.has('targetY') ? parseFloat(params.get('targetY')) : 0.85;
      controller.setView(yaw, pitch, dist, true, targetY);
    }
    const expr = {};
    if (params.has('eyes')) {
      const e = params.get('eyes');
      if (e === 'closed') {
        expr.leftEyeClosed = true;
        expr.rightEyeClosed = true;
      } else if (e === 'wink') {
        expr.leftEyeClosed = true;
        expr.rightEyeClosed = false;
      } else if (e === 'open') {
        expr.leftEyeClosed = false;
        expr.rightEyeClosed = false;
      }
    }
    if (params.has('mouth')) {
      expr.mouthOpen = params.get('mouth') === 'open';
    }
    if (Object.keys(expr).length > 0) {
      character.setExpressions(expr);
      for (let i = 0; i < 18; i++) character.update(0.05, 0.0);
      syncExpressionUI();
    } else {
      syncDomState();
    }
    renderOnce(0.016, 0.0);
  }
  window.addEventListener('hashchange', applyParamsFromURL);

  // Responsive Resize
  function handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = isLowPower ? 1 : Math.min(window.devicePixelRatio || 1, 2);

    camera.aspect = w / h;
    camera.fov = w / h < 0.78 ? 41 : 34;
    camera.updateProjectionMatrix();

    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h);
    if (composer) {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
    }
    if (bloomPass) {
      bloomPass.resolution.set(w, h);
    }
    wakeRenderer(200);
  }
  handleResize();
  window.addEventListener('resize', handleResize);

  function renderOnce(dt, elapsed) {
    controller.update(dt);
    character.update(dt, elapsed);
    if (composer) {
      if (finishPass) finishPass.uniforms.uTime.value = elapsed;
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
    syncDomState();
  }

  let slowFrameCount = 0;
  function renderFrame(now) {
    rafId = null;
    const frameStart = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
    const elapsed = (now - startTime) * 0.001;
    lastTime = now;

    renderOnce(dt, elapsed);

    const renderMs = performance.now() - frameStart;
    // Runtime fallback: if any environment takes > 90ms/frame consistently, engage low-power idle pacing!
    if (!isLowPower && renderMs > 90) {
      slowFrameCount++;
      if (slowFrameCount >= 2) {
        isLowPower = true;
      }
    }

    if (!isLowPower) {
      // Smooth continuous 60fps living loop on hardware GPUs
      rafId = requestAnimationFrame(renderFrame);
    } else if (controller.isDragging() || performance.now() < activeUntil) {
      // Yield generously to browser compositor between frames on software GPUs
      setTimeout(() => {
        if (rafId === null) {
          rafId = requestAnimationFrame(renderFrame);
        }
      }, 45);
    }
  }

  // Apply initial URL hash params if any, then render initial frame cleanly
  applyParamsFromURL();
  renderOnce(0.016, 0.0);
  if (!isLowPower) {
    rafId = requestAnimationFrame(renderFrame);
  }

  // Expose deterministic inspection API
  window.__APP__ = {
    setView: (yawDeg, pitchDeg, dist, instant = true) => {
      controller.setView(yawDeg, pitchDeg, dist, instant);
      renderOnce(0.016, 0.0);
    },
    resetView: () => {
      controller.resetView();
      wakeRenderer(600);
    },
    setMood: (m) => setMood(m),
    toggleLeftEye: () => {
      const v = character.toggleLeftEye();
      syncExpressionUI();
      wakeRenderer(400);
      return v;
    },
    toggleRightEye: () => {
      const v = character.toggleRightEye();
      syncExpressionUI();
      wakeRenderer(400);
      return v;
    },
    toggleBothEyes: () => {
      const v = character.toggleBothEyes();
      syncExpressionUI();
      wakeRenderer(400);
      return v;
    },
    toggleMouth: () => {
      const v = character.toggleMouth();
      syncExpressionUI();
      wakeRenderer(400);
      return v;
    },
    setExpressions: (opts) => {
      character.setExpressions(opts);
      for (let i = 0; i < 18; i++) character.update(0.05, 0.0);
      syncExpressionUI();
      renderOnce(0.016, 0.0);
    },
    getState: () => ({
      ...character.getState(),
      mood: studio.getCurrentMood(),
      view: controller.getView(),
      isLowPower,
    }),
  };
}

init();
