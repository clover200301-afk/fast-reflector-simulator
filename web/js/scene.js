// scene.js —— Three.js 场景初始化 (相机、控件、坐标系、灯光)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(45, 1, 1, 5000);
  // FAST 反射面位于 z ≈ -300, 我们把相机放在斜上方看下去
  camera.position.set(280, -420, 180);
  camera.up.set(0, 0, 1);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0, -160);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxDistance = 1500;
  controls.minDistance = 80;

  // 星空背景
  const starsGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(600 * 3);
  for (let i = 0; i < 600; i++) {
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    const r = 2000 + Math.random() * 300;
    starPos[i*3] = r * Math.sin(ph) * Math.cos(th);
    starPos[i*3+1] = r * Math.sin(ph) * Math.sin(th);
    starPos[i*3+2] = r * Math.cos(ph);
  }
  starsGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starsMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0.6 });
  scene.add(new THREE.Points(starsGeo, starsMat));

  // 灯光
  scene.add(new THREE.AmbientLight(0xffffff, 0.5));
  const dl1 = new THREE.DirectionalLight(0x88bbff, 0.8);
  dl1.position.set(200, 300, 400);
  scene.add(dl1);
  const dl2 = new THREE.DirectionalLight(0xff9966, 0.3);
  dl2.position.set(-300, -200, -100);
  scene.add(dl2);

  // 坐标轴 (可切换)
  const axes = new THREE.Group();
  const axLen = 200;
  const axMats = { x: 0xff5555, y: 0x55ff55, z: 0x5588ff };
  ['x','y','z'].forEach((ax) => {
    const dir = new THREE.Vector3(ax==='x'?1:0, ax==='y'?1:0, ax==='z'?1:0);
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), dir.clone().multiplyScalar(axLen)]);
    const m = new THREE.LineBasicMaterial({ color: axMats[ax] });
    axes.add(new THREE.Line(g, m));
  });
  axes.visible = false;
  scene.add(axes);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== w || canvas.height !== h) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }
  window.addEventListener('resize', resize);

  return { renderer, scene, camera, controls, axes, resize };
}
