import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createAvatarAppearance } from './avatarAppearance';

let signingCredential = '';

export function setSigningCredential(value) {
  signingCredential = value;
}

function signingFetch(path, options = {}) {
  const headers = new Headers(options.headers);
  if (signingCredential) headers.set('Authorization', 'Bearer ' + signingCredential);
  return fetch('/v1/signing/' + path, { ...options, headers });
}

export async function signingRequest(path, options = {}) {
  const response = await signingFetch(path, options);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail || 'The signing service could not load. Try again.');
  }
  return response.json();
}

export async function createCuteSigner(holder, signal, report) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e8eeec');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.domElement.setAttribute('aria-label', 'Cute upper-body signing avatar');
  holder.appendChild(renderer.domElement);
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
  scene.add(new THREE.HemisphereLight(0xfff9f1, 0x7b91a6, 1.7));
  const light = new THREE.DirectionalLight(0xffe8d3, 2.8);
  light.position.set(2, 4, 5);
  scene.add(light);
  const fill = new THREE.DirectionalLight(0xd3e3ff, 1.2);
  fill.position.set(-3, 2, 3);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 2.4);
  rim.position.set(1, 3, -3);
  scene.add(rim);
  const bones = new Map();
  const segments = [];
  const points = [];
  const appearance = createAvatarAppearance();
  const { sphere, limb, cuffGeometry, shirt, cuff, skin, head, torso } = appearance;
  const palms = [];
  const sleeveCuffs = [];
  const up = new THREE.Vector3(0, 1, 0);
  const startPoint = new THREE.Vector3();
  const endPoint = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const across = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const handBasis = new THREE.Matrix4();
  const firstQuaternion = new THREE.Quaternion();
  const nextQuaternion = new THREE.Quaternion();
  let frames = [];
  let items = [];
  let fps = 30;
  let current = 0;
  let playing = false;
  let lastTime = 0;
  let lastReported = -1;
  let animation;
  let disposed = false;
  let source;
  let centerX = 0;
  let viewCenterY = 1.23;
  let viewHeight = 1.22;
  let viewWidth = 1.25;

  function mesh(geometry, appearance) {
    const object = new THREE.Mesh(geometry, appearance);
    scene.add(object);
    return object;
  }
  function segment(first, last, radius, appearance, endpoint = null) {
    const object = mesh(limb, appearance);
    segments.push({ object, first, last, radius, endpoint });
  }
  function joint(name, radius, appearance) {
    const object = mesh(sphere, appearance);
    object.scale.setScalar(radius);
    points.push({ object, name });
  }

  function resize() {
    const { width, height } = holder.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    // Fit all animated hands and the enlarged head in both portrait and landscape views.
    const vertical = THREE.MathUtils.degToRad(camera.fov / 2);
    const distance = Math.max(viewHeight / 2 / Math.tan(vertical),
      viewWidth / 2 / (Math.tan(vertical) * camera.aspect)) + 0.28;
    camera.position.set(centerX, viewCenterY, distance);
    camera.lookAt(centerX, viewCenterY, 0);
    camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(holder);

  function updateAvatar() {
    source.updateMatrixWorld(true);
    for (const part of segments) {
      bones.get(part.first).getWorldPosition(startPoint);
      if (part.endpoint) {
        endPoint.copy(part.endpoint);
        bones.get(part.first).localToWorld(endPoint);
      } else bones.get(part.last).getWorldPosition(endPoint);
      direction.subVectors(endPoint, startPoint);
      part.object.position.copy(startPoint).add(endPoint).multiplyScalar(0.5);
      part.object.scale.set(part.radius, Math.max(direction.length(), 0.001), part.radius);
      part.object.quaternion.setFromUnitVectors(up, direction.normalize());
    }
    for (const part of points) bones.get(part.name).getWorldPosition(part.object.position);
    for (const sleeve of sleeveCuffs) {
      bones.get(sleeve.side + '_Wrist').getWorldPosition(startPoint);
      bones.get(sleeve.side + '_Elbow').getWorldPosition(endPoint);
      sleeve.object.position.copy(startPoint).lerp(endPoint, 0.025);
      direction.subVectors(endPoint, startPoint).normalize();
      sleeve.object.quaternion.setFromUnitVectors(up, direction);
    }
    for (const palm of palms) {
      bones.get(palm.side + '_Wrist').getWorldPosition(startPoint);
      bones.get(palm.side + '_Middle1').getWorldPosition(endPoint);
      direction.subVectors(endPoint, startPoint);
      palm.object.position.copy(startPoint).lerp(endPoint, 0.6);
      palm.object.scale.set(0.034, direction.length() * 0.68, 0.014);
      direction.normalize();
      bones.get(palm.side + '_Index1').getWorldPosition(across);
      bones.get(palm.side + '_Pinky1').getWorldPosition(normal);
      across.sub(normal).normalize();
      normal.crossVectors(across, direction).normalize();
      across.crossVectors(direction, normal).normalize();
      handBasis.makeBasis(across, direction, normal);
      palm.object.quaternion.setFromRotationMatrix(handBasis);
    }
    const headBone = bones.get('Head');
    headBone.getWorldPosition(head.position);
    headBone.getWorldQuaternion(head.quaternion);
    bones.get('Spine2').getWorldPosition(torso.position);
    torso.position.y += 0.025;
    bones.get('Spine2').getWorldQuaternion(torso.quaternion);
  }

  function applyFrame(position) {
    const first = frames[Math.floor(position)];
    const next = frames[Math.min(Math.floor(position) + 1, frames.length - 1)];
    if (!first) return;
    for (const [name, rotation] of Object.entries(first)) {
      const bone = bones.get(name);
      if (!bone) continue;
      firstQuaternion.fromArray(rotation).normalize();
      nextQuaternion.fromArray(next[name] || rotation).normalize();
      bone.quaternion.copy(firstQuaternion).slerp(nextQuaternion, position % 1);
    }
    updateAvatar();
  }

  function frameSequence() {
    const bounds = new THREE.Box3();
    for (let index = 0; index < frames.length; index += 1) {
      applyFrame(index);
      for (const part of points) bounds.expandByPoint(part.object.position);
      bounds.expandByPoint(head.position.clone().add(new THREE.Vector3(0, 0.33, 0)));
    }
    const center = bounds.getCenter(new THREE.Vector3());
    centerX = center.x;
    viewCenterY = Math.max(1.16, center.y + 0.025);
    viewHeight = Math.max(1.1, bounds.max.y - bounds.min.y + 0.15);
    viewWidth = Math.max(1.15, bounds.max.x - bounds.min.x + 0.24);
    resize();
    applyFrame(current);
  }

  function render(time) {
    if (disposed) return;
    const elapsed = lastTime ? Math.min((time - lastTime) / 1000, 0.1) : 0;
    lastTime = time;
    if (playing) {
      current = Math.min(current + elapsed * fps, frames.length - 1);
      applyFrame(current);
      if (current === frames.length - 1) playing = false;
    }
    if (Math.floor(current) !== lastReported) {
      lastReported = Math.floor(current);
      report({ frame: lastReported, total: frames.length, playing,
        gloss: items.find(item => current >= item.start && current <= item.end)?.gloss || '' });
    }
    renderer.render(scene, camera);
    animation = requestAnimationFrame(render);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(animation);
    observer.disconnect();
    appearance.dispose();
    source?.traverse(object => {
      object.geometry?.dispose();
      const list = Array.isArray(object.material) ? object.material : [object.material];
      list.forEach(value => {
        if (!value) return;
        for (const item of Object.values(value)) if (item?.isTexture) item.dispose();
        value.dispose();
      });
    });
    renderer.dispose();
    renderer.domElement.remove();
  }
  signal.addEventListener('abort', dispose, { once: true });
  try {
    const response = await signingFetch('avatar', { signal });
    if (!response.ok) throw new Error('The avatar rig could not load. Try again.');
    const asset = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
    source = asset.scene;
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    scene.add(source);
    source.updateMatrixWorld(true);
    let bounds = new THREE.Box3().setFromObject(source);
    source.scale.setScalar(1.75 / (bounds.max.y - bounds.min.y));
    source.updateMatrixWorld(true);
    bounds = new THREE.Box3().setFromObject(source);
    source.position.y -= bounds.min.y;
    source.traverse(object => {
      if (object.isBone) bones.set(object.name, object);
      if (object.isMesh) object.visible = false;
    });
    scene.add(head, torso);
    segment('Neck', 'Head', 0.033, skin);
    joint('Neck', 0.033, skin);
    for (const side of ['L', 'R']) {
      segment(side + '_Collar', side + '_Shoulder', 0.038, shirt);
      segment(side + '_Shoulder', side + '_Elbow', 0.046, shirt);
      segment(side + '_Elbow', side + '_Wrist', 0.033, shirt);
      joint(side + '_Shoulder', 0.046, shirt);
      joint(side + '_Elbow', 0.034, shirt);
      joint(side + '_Wrist', 0.017, skin);
      const sleeve = mesh(cuffGeometry, cuff);
      sleeve.scale.set(0.026, 0.027, 0.026);
      sleeveCuffs.push({ object: sleeve, side });
      palms.push({ object: mesh(sphere, skin), side });
      for (const finger of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
        const base = side + '_' + finger;
        segment(base + '1', base + '2', 0.0085, skin);
        segment(base + '2', base + '3', 0.0075, skin);
        segment(base + '3', null, 0.0065, skin,
          new THREE.Vector3(side === 'L' ? 0.020 : -0.020, 0, 0));
        for (const index of [1, 2, 3]) joint(base + index, 0.0085, skin);
      }
    }
    const rest = await signingRequest('rest', { signal });
    frames = rest.frames;
    applyFrame(0);
    resize();
    animation = requestAnimationFrame(render);
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    play(sequence) {
      frames = sequence.frames;
      items = sequence.items;
      fps = sequence.fps;
      current = 0;
      lastReported = -1;
      frameSequence();
      playing = true;
    },
    pause() { playing = !playing; lastReported = -1; },
    hold() { playing = false; lastReported = -1; },
    replay() { current = 0; applyFrame(0); playing = true; lastReported = -1; },
    dispose,
  };
}
