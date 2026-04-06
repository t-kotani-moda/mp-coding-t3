import * as THREE from "three";

// SP detection as a function (re-evaluated on resize)
const isMobile = () => window.innerWidth <= 768;

const PARAM = {
  speedBase: 72,
  turnX: 0,
  turnRadius: 352,
  maxAngle: 85 * (Math.PI / 180),
  zDepth: -250,
  fakeScaleMax: 3.5,
  widthShrinkMax: 0.95,
  cameraX: -60,
  cameraZ: 170
};

const UNIFORM_HEIGHT = 132;
const IMAGE_ASPECT = 1 / 1.414;
const VIDEO_ASPECT = 1.5;
const MIN_REQUIRED_COUNT = 35;

const layoutRaw = [
  { type: 'image', src: 'images/hero/sample-1.jpg', link: '', blank: false },
  { type: 'video', src: 'assets/video/sintel.mp4', seekStart: 0, seekEnd: 9999 },
  { type: 'video', src: 'assets/video/mp_forWebTop-2.mp4', seekStart: 0, seekEnd: 9999 },
  { type: 'image', src: 'images/hero/sample-2.jpg' },
  { type: 'image', src: 'images/hero/sample-3.jpg' },
  { type: 'video', src: 'assets/video/mp_forWebTop-1.mp4', seekStart: 0, seekEnd: 9999 },
  { type: 'image', src: 'images/hero/sample-4.jpg' },
  { type: 'image', src: 'images/hero/sample-5.jpg' },
];

const container = document.querySelector('.hero__slider');
const canvas = document.getElementById("hero-canvas");

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setClearColor(0xf4f4ef, 1.0);
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(container.clientWidth, container.clientHeight);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(80, container.clientWidth / container.clientHeight, 10, 5000);
camera.position.set(PARAM.cameraX, 0, PARAM.cameraZ);
camera.lookAt(PARAM.cameraX, 0, PARAM.zDepth);

const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

// Global state
let isGalleryReady = false;
let isIntro = false;
let introVelocity = 0;
let imageLoadCount = 0;
let dynamicLeftEdge = -1000;
let dynamicRightEdge = 1000;
let totalLength = 0;
let curveLen = 0;
let endCurveX = 0;
let endCurveZ = 0;
let globalProgress = 0;
let clock;
let currentCenter = 0;

const spacingMargin = 11;
const meshes = [];

// Loading manager: start gallery after all images loaded
const manager = new THREE.LoadingManager();
manager.onLoad = () => {
  isGalleryReady = true;

  const dist = Math.abs(camera.position.z - PARAM.zDepth);
  const vHeight = 2 * Math.tan((camera.fov * Math.PI) / 360) * dist;
  const vWidth = vHeight * camera.aspect;

  dynamicLeftEdge = PARAM.cameraX - (vWidth / 2) - 200;
  dynamicRightEdge = PARAM.cameraX + (vWidth / 2) + 200;

  meshes.forEach(mesh => {
    let p = (globalProgress + mesh.userData.center) % totalLength;
    if (p < 0) p += totalLength;
    const currentP = p - (totalLength / 2);
    mesh.userData.hasEntered = currentP < dynamicLeftEdge;
  });

  // Lift the loading curtain, then start intro animation after curtain is gone
  const curtain = document.getElementById('loading-curtain');
  if (curtain) {
    setTimeout(() => {
      curtain.classList.add('is-loaded');
      curtain.addEventListener('transitionend', () => {
        curtain.remove();
        document.body.classList.remove('is-loading');
        // Start intro slide-in after curtain is fully lifted
        isIntro = true;
        introVelocity = 5000;
      }, { once: true });
    }, 1800);
  } else {
    // No curtain (already removed), start intro immediately
    isIntro = true;
    introVelocity = 5000;
  }
};

const textureLoader = new THREE.TextureLoader(manager);

// Shader definitions
const cornerLogic = `float radius = 0.02; vec2 q = abs(vUv - 0.5) - (0.5 - radius); float dist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius; float mask = 1.0 - smoothstep(0.0, 0.003, dist);`;
const commonRoundedBlendering = { transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
const commonVertexShader = `varying vec2 vUv; varying float vSepiaMix; void main() { vUv = uv; vSepiaMix = color.r; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const imageSepiaShader = {
  uniforms: { uTexture: { value: null }, uOpacity: { value: 1.0 } },
  vertexShader: commonVertexShader,
  fragmentShader: `
    uniform sampler2D uTexture; uniform float uOpacity; varying vec2 vUv; varying float vSepiaMix;
    void main() {
      ${cornerLogic}
      vec2 texelSize = vec2(0.0006);
      vec4 center = texture2D(uTexture, vUv);
      vec4 up     = texture2D(uTexture, vUv + vec2(0.0,  texelSize.y));
      vec4 down   = texture2D(uTexture, vUv + vec2(0.0, -texelSize.y));
      vec4 left   = texture2D(uTexture, vUv + vec2(-texelSize.x, 0.0));
      vec4 right  = texture2D(uTexture, vUv + vec2( texelSize.x, 0.0));
      vec4 sharpColor = center * 5.0 - (up + down + left + right);
      vec4 texColor = mix(center, sharpColor, 0.75);
      float gray = dot(texColor.rgb, vec3(0.299, 0.587, 0.114));
      vec3 coolSepia = vec3(gray * 1.15, gray * 0.95, gray * 0.90);
      vec3 finalRGB = mix(texColor.rgb, coolSepia, vSepiaMix);
      float alpha = uOpacity * mask;
      gl_FragColor = vec4(finalRGB * alpha, alpha);
    }`
};

const videoSepiaShader = {
  uniforms: { uTexture: { value: null }, uOpacity: { value: 1.0 } },
  vertexShader: commonVertexShader,
  fragmentShader: `
    uniform sampler2D uTexture; uniform float uOpacity; varying vec2 vUv; varying float vSepiaMix;
    void main() {
      ${cornerLogic}
      vec4 texColor = texture2D(uTexture, vUv);
      float gray = dot(texColor.rgb, vec3(0.299, 0.587, 0.114));
      vec3 coolSepia = vec3(gray * 1.15, gray * 0.95, gray * 0.90);
      vec3 finalRGB = mix(texColor.rgb, coolSepia, vSepiaMix);
      float alpha = uOpacity * mask;
      gl_FragColor = vec4(finalRGB * alpha, alpha);
    }`
};

const cardShader = {
  uniforms: { uOpacity: { value: 1.0 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform float uOpacity; varying vec2 vUv; void main() { ${cornerLogic} vec3 color = vec3(0.13); float alpha = uOpacity * mask; gl_FragColor = vec4(color * alpha, alpha); }`
};

function getRandomTime(video, range) {
  if (!video || isNaN(video.duration) || video.duration === 0) return 0;
  const start = range ? Math.min(range[0], video.duration - 0.5) : 0;
  const end = range ? Math.min(range[1], video.duration) : video.duration;
  if (start >= end) return 0;
  return start + Math.random() * (Math.max(start, end - 1.0) - start);
}

// object-fit: cover for textures
function applyObjectFitCover(texture, mediaW, mediaH, planeAspect) {
  const mediaAspect = mediaW / mediaH;
  if (planeAspect > mediaAspect) {
    texture.repeat.set(1, mediaAspect / planeAspect);
    texture.offset.y = (1 - (mediaAspect / planeAspect)) / 2;
  } else {
    texture.repeat.set(planeAspect / mediaAspect, 1);
    texture.offset.x = (1 - (planeAspect / mediaAspect)) / 2;
  }
}

// ==========================================
// Gallery initialization
// ==========================================
function initGallery() {
  if (layoutRaw.length === 0) return;

  // Repeat data to fill at least MIN_REQUIRED_COUNT items
  const repeatTimes = Math.ceil(MIN_REQUIRED_COUNT / layoutRaw.length);
  const mediaData = [];
  for (let i = 0; i < repeatTimes; i++) {
    mediaData.push(...layoutRaw);
  }
  const totalCount = mediaData.length;
  currentCenter = 0;

  for (let i = 0; i < totalCount; i++) {
    const data = mediaData[i];
    const itemH = UNIFORM_HEIGHT;
    const planeAspect = data.type === 'video' ? VIDEO_ASPECT : IMAGE_ASPECT;
    const itemW = Math.round(itemH * planeAspect);

    const geometry = new THREE.PlaneGeometry(itemW, itemH, 64, 1);
    const basePositions = [];
    for (let j = 0; j < geometry.attributes.position.count; j++) {
      basePositions.push({ x: geometry.attributes.position.getX(j), y: geometry.attributes.position.getY(j) });
    }
    const colorAttr = new Float32Array(geometry.attributes.position.count * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colorAttr, 3));

    let tex = null;
    let videoElement = null;
    let targetShader = null;

    let safeSeekRange;
    if (data.type === 'video' && typeof data.seekStart === 'number' && typeof data.seekEnd === 'number') {
      safeSeekRange = [data.seekStart, data.seekEnd];
    }

    if (data.type === 'image') {
      imageLoadCount++;
      tex = textureLoader.load(data.src, (loadedTex) => {
        if (loadedTex.image) applyObjectFitCover(loadedTex, loadedTex.image.width, loadedTex.image.height, planeAspect);
      });
      tex.anisotropy = maxAnisotropy;
      targetShader = imageSepiaShader;
    } else if (data.type === 'video') {
      const video = document.createElement('video');
      video.src = data.src;
      video.crossOrigin = 'anonymous';
      video.playsInline = true;
      video.autoplay = true;
      video.muted = true;
      video.loop = true;

      const jumpToRandom = () => {
        video.currentTime = getRandomTime(video, safeSeekRange);
        video.play().catch(() => {});
      };

      video.addEventListener('loadedmetadata', () => {
        if (!video.dataset.init) { jumpToRandom(); video.dataset.init = 'true'; }
        applyObjectFitCover(tex, video.videoWidth, video.videoHeight, planeAspect);
      }, { once: true });

      video.addEventListener('loadeddata', () => {
        video.dataset.isLoaded = "true";
      }, { once: true });

      video.play().catch(() => {});
      tex = new THREE.VideoTexture(video);
      tex.minFilter = tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = maxAnisotropy;
      videoElement = video;
      targetShader = videoSepiaShader;
    }

    const matCard = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(cardShader.uniforms), vertexShader: cardShader.vertexShader, fragmentShader: cardShader.fragmentShader, side: THREE.DoubleSide, ...commonRoundedBlendering });
    const meshCard = new THREE.Mesh(geometry, matCard);
    meshCard.frustumCulled = false;
    scene.add(meshCard);

    const matShader = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(targetShader.uniforms),
      vertexShader: targetShader.vertexShader,
      fragmentShader: targetShader.fragmentShader,
      side: THREE.DoubleSide,
      vertexColors: true,
      ...commonRoundedBlendering
    });
    matShader.uniforms.uTexture.value = tex;

    const meshTex = new THREE.Mesh(geometry, matShader);
    meshTex.frustumCulled = false;

    meshTex.userData = {
      basePositions, center: currentCenter, w: itemW,
      cardMesh: meshCard, video: videoElement, seekRange: safeSeekRange, prevP: 0,
      link: data.link || '',
      blank: !!data.blank,
      hoverScale: 1.0,
      focusDim: 1.0,
      videoFade: 0.0,
      hasEntered: false
    };

    scene.add(meshTex);
    meshes.push(meshTex);

    const nextData = mediaData[(i + 1) % totalCount];
    const nextAspect = nextData.type === 'video' ? VIDEO_ASPECT : IMAGE_ASPECT;
    const nextW = Math.round(UNIFORM_HEIGHT * nextAspect);
    currentCenter += (itemW / 2) + spacingMargin + (nextW / 2);
  }

  if (imageLoadCount === 0) { manager.onLoad(); }

  totalLength = currentCenter;
  curveLen = PARAM.turnRadius * PARAM.maxAngle;
  endCurveX = PARAM.turnX + Math.sin(PARAM.maxAngle) * PARAM.turnRadius;
  endCurveZ = PARAM.zDepth + PARAM.turnRadius - Math.cos(PARAM.maxAngle) * PARAM.turnRadius;

  clock = new THREE.Clock();
  globalProgress = totalLength * 10;

  meshes.forEach(mesh => {
    let p = (globalProgress + mesh.userData.center) % totalLength;
    if (p < 0) p += totalLength;
    mesh.userData.prevP = p - (totalLength / 2);
    mesh.userData.hasEntered = false;
  });
}

// ==========================================
// Event listeners
// ==========================================

// Resume videos on tab re-focus
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    meshes.forEach(m => { if (m.userData.video) m.userData.video.play().catch(() => {}); });
  }
});

const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2(-1000, -1000);
let hoveredMesh = null;
let isHovered = false;
let manualVelocity = 0;
let isDraggingMouse = false;
let lastMouseX = 0;
let mouseDownX = 0;
let mouseDownY = 0;
let lastTouchX = 0;
let isDraggingCard = false;

// PC: mouse drag
container.addEventListener('mousedown', (event) => {
  if (isMobile()) return;
  isDraggingMouse = true;
  lastMouseX = event.clientX;
  mouseDownX = event.clientX;
  mouseDownY = event.clientY;
});

container.addEventListener('mousemove', (event) => {
  if (isMobile()) return;
  const rect = container.getBoundingClientRect();
  mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  if (isDraggingMouse) {
    const currentX = event.clientX;
    const deltaX = currentX - lastMouseX;
    manualVelocity += deltaX * 4.0;
    lastMouseX = currentX;
  }
});

container.addEventListener('mouseup', (event) => {
  if (isMobile()) return;
  isDraggingMouse = false;
  const diffX = Math.abs(event.clientX - mouseDownX);
  const diffY = Math.abs(event.clientY - mouseDownY);

  // Click (not drag) on a linked card
  if (diffX < 5 && diffY < 5 && hoveredMesh && hoveredMesh.userData.link) {
    if (hoveredMesh.userData.blank) {
      window.open(hoveredMesh.userData.link, '_blank', 'noopener,noreferrer');
    } else {
      window.location.href = hoveredMesh.userData.link;
    }
  }
});

container.addEventListener('mouseleave', () => {
  if (isMobile()) return;
  mouse.x = -1000;
  mouse.y = -1000;
  isDraggingMouse = false;
});

// SP: touch swipe
container.addEventListener('touchstart', (event) => {
  const touch = event.touches[0];
  const rect = container.getBoundingClientRect();
  const tx = ((touch.clientX - rect.left) / rect.width) * 2 - 1;
  const ty = -((touch.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera({ x: tx, y: ty }, camera);
  const visibleMeshes = meshes.filter(m => m.visible);
  const intersects = raycaster.intersectObjects(visibleMeshes);

  if (intersects.length > 0) {
    isDraggingCard = true;
    lastTouchX = touch.clientX;
  } else {
    isDraggingCard = false;
  }
}, { passive: true });

container.addEventListener('touchmove', (event) => {
  if (!isDraggingCard) return;
  event.preventDefault();
  const currentX = event.touches[0].clientX;
  const deltaX = currentX - lastTouchX;
  manualVelocity += deltaX * 8.0;
  lastTouchX = currentX;
}, { passive: false });

container.addEventListener('touchend', () => { isDraggingCard = false; }, { passive: true });

// ==========================================
// Animation loop
// ==========================================
let currentSpeed = PARAM.speedBase;

initGallery();

function animate() {
  requestAnimationFrame(animate);
  if (meshes.length === 0) return;

  const deltaTime = clock.getDelta();

  // Hover detection (PC only)
  raycaster.setFromCamera(mouse, camera);
  const visibleMeshes = meshes.filter(m => m.visible);
  const intersects = raycaster.intersectObjects(visibleMeshes);

  if (intersects.length > 0) {
    isHovered = true;
    hoveredMesh = intersects[0].object;
    container.style.cursor = hoveredMesh.userData.link ? 'pointer' : (isDraggingMouse ? 'grabbing' : 'grab');
  } else {
    isHovered = false;
    hoveredMesh = null;
    container.style.cursor = isDraggingMouse ? 'grabbing' : 'default';
  }

  // Speed: pause on hover (PC), smooth lerp
  const targetSpeed = isHovered ? 0 : PARAM.speedBase;
  const lerpFactor = isHovered ? 4.0 : 5.0;
  currentSpeed += (targetSpeed - currentSpeed) * (deltaTime * lerpFactor);
  manualVelocity -= manualVelocity * 5.0 * deltaTime;

  if (isGalleryReady) {
    // Intro animation: fast slide-in from left
    if (isIntro) {
      introVelocity = 5000;
      let screenFull = false;
      meshes.forEach(m => {
        let p = (globalProgress + m.userData.center) % totalLength;
        if (p < 0) p += totalLength;
        const cP = p - (totalLength / 2);
        if (m.userData.hasEntered && cP > dynamicRightEdge) screenFull = true;
      });
      if (screenFull) isIntro = false;
    } else {
      if (introVelocity > 0) {
        introVelocity -= introVelocity * 3.0 * deltaTime;
        if (introVelocity < 10) {
          introVelocity = 0;
          meshes.forEach(m => m.userData.hasEntered = true);
        }
      }
    }
    globalProgress += (currentSpeed + manualVelocity + introVelocity) * deltaTime;
  }

  meshes.forEach((mesh) => {
    const isThisHovered = (mesh === hoveredMesh);
    const targetScale = isThisHovered ? 1.03 : 1.0;
    mesh.userData.hoverScale += (targetScale - mesh.userData.hoverScale) * (deltaTime * 8.0);

    const targetDim = (isHovered && !isThisHovered) ? 0.9 : 1.0;
    mesh.userData.focusDim += (targetDim - mesh.userData.focusDim) * (deltaTime * 5.0);

    const posAttr = mesh.geometry.attributes.position;
    const basePositions = mesh.userData.basePositions;
    const cardMesh = mesh.userData.cardMesh;

    let p = (globalProgress + mesh.userData.center) % totalLength;
    if (p < 0) p += totalLength;
    let currentP = p - (totalLength / 2);

    if (currentP < mesh.userData.prevP - 100) mesh.userData.hasEntered = true;

    // Video: randomize on loop wrap
    if (mesh.userData.video) {
      const vid = mesh.userData.video;
      const range = mesh.userData.seekRange;
      if (currentP < mesh.userData.prevP - 100) { vid.currentTime = getRandomTime(vid, range); }
      else if (range && vid.currentTime >= range[1]) { vid.currentTime = range[0]; }
    }
    mesh.userData.prevP = currentP;

    // Fade at edges
    let opacity = 1.0;
    const fadeDist = 500;
    const halfL = totalLength / 2;
    if (currentP < -halfL + fadeDist) opacity = (currentP - (-halfL)) / fadeDist;
    else if (currentP > halfL - fadeDist) opacity = (halfL - currentP) / fadeDist;
    opacity = Math.max(0, Math.min(1, opacity));

    // Hidden until gallery ready & intro entered
    if (!isGalleryReady || !mesh.userData.hasEntered) opacity = 0.0;

    const finalOpacity = opacity * mesh.userData.focusDim;

    // Video loading: blink card background until loaded, then fade in texture
    let cardOpacityMult = 1.0;
    let texOpacityMult = 1.0;

    if (mesh.userData.video) {
      if (mesh.userData.video.dataset.isLoaded !== "true") {
        cardOpacityMult = ((Math.sin(Date.now() * 0.004) + 1.0) * 0.5) * 0.3 + 0.6;
        texOpacityMult = 0.0;
      } else {
        mesh.userData.videoFade += (1.0 - mesh.userData.videoFade) * (deltaTime * 3.0);
        texOpacityMult = mesh.userData.videoFade;
      }
    }

    mesh.material.uniforms.uOpacity.value = finalOpacity * texOpacityMult;
    cardMesh.material.uniforms.uOpacity.value = finalOpacity * cardOpacityMult;

    mesh.visible = (finalOpacity * texOpacityMult) > 0.01;
    cardMesh.visible = (finalOpacity * cardOpacityMult) > 0.01;

    // Pause/play videos based on visibility
    if (mesh.userData.video) {
      const vid = mesh.userData.video;
      if (mesh.visible) {
        if (vid.paused) vid.play().catch(() => {});
      } else {
        if (!vid.paused) vid.pause();
      }
    }

    if (mesh.visible || cardMesh.visible) {
      for (let i = 0; i < posAttr.count; i++) {
        const vx = basePositions[i].x * mesh.userData.hoverScale;
        const vy = basePositions[i].y * mesh.userData.hoverScale;
        let s = currentP + vx;
        const sepiaStart = PARAM.turnX - 200;
        const sepiaEnd = PARAM.turnX + curveLen;
        let colorT = Math.max(0, Math.min(1, (s - sepiaStart) / (sepiaEnd - sepiaStart)));
        mesh.geometry.attributes.color.setX(i, Math.pow(colorT, 0.6));

        let tx, tz, currentFakeScale = 1.0, widthShrink = 1.0;
        if (s < PARAM.turnX) {
          tx = s; tz = PARAM.zDepth;
        } else if (s < PARAM.turnX + curveLen) {
          const t = (s - PARAM.turnX) / curveLen;
          const easeShape = Math.pow(t, 2.8);
          currentFakeScale = 1.0 + (easeShape * PARAM.fakeScaleMax);
          widthShrink = 1.0 - (easeShape * (1.0 - PARAM.widthShrinkMax));
          const angle = (s - PARAM.turnX) / PARAM.turnRadius;
          tx = PARAM.turnX + Math.sin(angle) * PARAM.turnRadius * widthShrink;
          tz = PARAM.zDepth + (PARAM.turnRadius - Math.cos(angle) * PARAM.turnRadius);
        } else {
          currentFakeScale = 1.0 + PARAM.fakeScaleMax;
          widthShrink = PARAM.widthShrinkMax;
          const dist = s - (PARAM.turnX + curveLen);
          tx = endCurveX + (dist * Math.cos(PARAM.maxAngle) * widthShrink);
          tz = endCurveZ + (dist * Math.sin(PARAM.maxAngle));
        }
        posAttr.setXYZ(i, tx, vy * currentFakeScale, tz);
      }
      posAttr.needsUpdate = mesh.geometry.attributes.color.needsUpdate = true;
      mesh.geometry.computeBoundingSphere();
      cardMesh.renderOrder = currentP;
      mesh.renderOrder = currentP + 0.1;
    }
  });
  renderer.render(scene, camera);
}

animate();

window.addEventListener('resize', () => {
  const width = container.clientWidth;
  const height = container.clientHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
});
