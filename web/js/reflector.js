// reflector.js —— 主索网、反射面板、口径圆、馈源舱、光线、促动器
import * as THREE from 'three';

const COLOR_DELTA_NEG = new THREE.Color(0x1e40af);  // 蓝
const COLOR_DELTA_ZERO = new THREE.Color(0xf8fafc); // 白
const COLOR_DELTA_POS = new THREE.Color(0xdc2626);  // 红
const COLOR_APERTURE = 0xfbbf24;
const COLOR_CABIN = 0x10b981;
const COLOR_PANEL = 0x93c5fd;
const COLOR_PANEL_HIT = 0x22c55e;
const COLOR_RAY_IN = 0x22d3ee;
const COLOR_RAY_OUT = 0xfacc15;
const COLOR_RAY_HIT = 0xffffff;
const COLOR_SPHERE = 0x334155;

function lerpDelta(d, actLimit) {
  const c = new THREE.Color();
  const t = Math.max(-1, Math.min(1, d / actLimit));
  if (t >= 0) c.copy(COLOR_DELTA_ZERO).lerp(COLOR_DELTA_POS, t);
  else c.copy(COLOR_DELTA_ZERO).lerp(COLOR_DELTA_NEG, -t);
  return c;
}

export function createReflector(scene, data) {
  const { R_BASE, D_APER, CABIN_RADIUS, ACT_LIMIT } = data.constants;
  const N = data.nodes.length;
  const nodes = data.nodes;

  const group = new THREE.Group();
  scene.add(group);

  // --- 基准球面 (下半 spherical cap) ---
  const sphereGeo = new THREE.SphereGeometry(R_BASE, 96, 64, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const sphereMat = new THREE.MeshBasicMaterial({
    color: COLOR_SPHERE, transparent: true, opacity: 0.08, side: THREE.DoubleSide, wireframe: false,
  });
  const sphereMesh = new THREE.Mesh(sphereGeo, sphereMat);
  sphereMesh.rotation.x = Math.PI;  // 让开口朝上, 底部指向 -z
  sphereMesh.visible = false;
  group.add(sphereMesh);

  // --- 反射面板 (buffer geometry) ---
  const panels = data.panels;
  const panelPositions = new Float32Array(panels.length * 9);
  const panelColors = new Float32Array(panels.length * 9);
  const panelIndex = new Uint32Array(panels.length * 3);
  for (let p = 0; p < panels.length; p++) {
    panelIndex[p*3] = p*3;
    panelIndex[p*3+1] = p*3+1;
    panelIndex[p*3+2] = p*3+2;
  }
  const panelGeo = new THREE.BufferGeometry();
  panelGeo.setAttribute('position', new THREE.BufferAttribute(panelPositions, 3));
  panelGeo.setAttribute('color', new THREE.BufferAttribute(panelColors, 3));
  panelGeo.setIndex(new THREE.BufferAttribute(panelIndex, 1));
  const panelMat = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.55,
    side: THREE.DoubleSide,
  });
  const panelMesh = new THREE.Mesh(panelGeo, panelMat);
  group.add(panelMesh);

  // --- 主索边 (LineSegments) ---
  const edges = data.edges;
  const edgePositions = new Float32Array(edges.length * 6);
  const edgeColors = new Float32Array(edges.length * 6);
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.BufferAttribute(edgePositions, 3));
  edgeGeo.setAttribute('color', new THREE.BufferAttribute(edgeColors, 3));
  const edgeMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 });
  const edgeMesh = new THREE.LineSegments(edgeGeo, edgeMat);
  group.add(edgeMesh);

  // --- 300 m 口径金环 ---
  const apertureGeo = new THREE.TorusGeometry(D_APER / 2, 1.2, 8, 200);
  const apertureMat = new THREE.MeshBasicMaterial({ color: COLOR_APERTURE, transparent: true, opacity: 0.85 });
  const apertureMesh = new THREE.Mesh(apertureGeo, apertureMat);
  group.add(apertureMesh);

  // --- 馈源舱 (球体) ---
  const cabinGeo = new THREE.SphereGeometry(CABIN_RADIUS, 24, 16);
  const cabinMat = new THREE.MeshBasicMaterial({ color: COLOR_CABIN, transparent: true, opacity: 0.55 });
  const cabinMesh = new THREE.Mesh(cabinGeo, cabinMat);
  group.add(cabinMesh);

  // 焦点 → 天体 S 的虚线
  const cabinLineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const cabinLineMat = new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 5, gapSize: 3, transparent: true, opacity: 0.5 });
  const cabinLine = new THREE.Line(cabinLineGeo, cabinLineMat);
  group.add(cabinLine);

  // --- 促动器杆 ---
  const actGeo = new THREE.BufferGeometry();
  const actPos = new Float32Array(N * 6);
  const actCol = new Float32Array(N * 6);
  for (let i = 0; i < N; i++) {
    const b = data.actuator_base[i];
    const t = data.actuator_top0[i];
    actPos[i*6] = b[0]; actPos[i*6+1] = b[1]; actPos[i*6+2] = b[2];
    actPos[i*6+3] = t[0]; actPos[i*6+4] = t[1]; actPos[i*6+5] = t[2];
  }
  actGeo.setAttribute('position', new THREE.BufferAttribute(actPos, 3));
  actGeo.setAttribute('color', new THREE.BufferAttribute(actCol, 3));
  const actMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5 });
  const actMesh = new THREE.LineSegments(actGeo, actMat);
  actMesh.visible = false;
  group.add(actMesh);

  // --- 光线组 ---
  const rayIn = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: COLOR_RAY_IN, transparent: true, opacity: 0.35 })
  );
  const rayOut = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: COLOR_RAY_OUT, transparent: true, opacity: 0.35 })
  );
  const rayHit = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: COLOR_RAY_HIT, transparent: true, opacity: 0.9 })
  );
  group.add(rayIn); group.add(rayOut); group.add(rayHit);

  // 命中点云 (在焦盘上)
  const hitCloudGeo = new THREE.BufferGeometry();
  const hitCloudMat = new THREE.PointsMaterial({ color: 0xffff88, size: 2, sizeAttenuation: true, transparent: true, opacity: 0.9 });
  const hitCloud = new THREE.Points(hitCloudGeo, hitCloudMat);
  group.add(hitCloud);

  const parts = {
    group, sphereMesh, panelMesh, edgeMesh, apertureMesh, cabinMesh, cabinLine, actMesh,
    rayIn, rayOut, rayHit, hitCloud,
    panelGeo, panelPositions, panelColors,
    edgeGeo, edgePositions, edgeColors,
  };
  return parts;
}

// 根据物理状态 & 光线追踪结果, 刷新所有可视对象
export function updateReflector(parts, data, state, trace) {
  const { R_BASE, D_APER, CABIN_RADIUS, ACT_LIMIT } = data.constants;
  const { sHat, delta, newPositions, focus, inside } = state;

  // 主索边颜色 + 位置
  const edges = data.edges;
  const ep = parts.edgePositions, ec = parts.edgeColors;
  for (let e = 0; e < edges.length; e++) {
    const [i, j] = edges[e];
    const Pi = newPositions[i], Pj = newPositions[j];
    ep[e*6] = Pi[0]; ep[e*6+1] = Pi[1]; ep[e*6+2] = Pi[2];
    ep[e*6+3] = Pj[0]; ep[e*6+4] = Pj[1]; ep[e*6+5] = Pj[2];
    const ci = lerpDelta(delta[i] || 0, ACT_LIMIT);
    const cj = lerpDelta(delta[j] || 0, ACT_LIMIT);
    ec[e*6] = ci.r; ec[e*6+1] = ci.g; ec[e*6+2] = ci.b;
    ec[e*6+3] = cj.r; ec[e*6+4] = cj.g; ec[e*6+5] = cj.b;
  }
  parts.edgeGeo.attributes.position.needsUpdate = true;
  parts.edgeGeo.attributes.color.needsUpdate = true;

  // 反射面板: 只显示口径内的
  const panels = data.panels;
  const pp = parts.panelPositions, pc = parts.panelColors;
  // 记录哪些面板被光线命中
  const hitPanelSet = new Set();
  if (trace) {
    for (let idx = 0; idx < trace.receivedByPanel.length; idx++) {
      if (trace.receivedByPanel[idx] > 0) hitPanelSet.add(trace.activeIdx[idx]);
    }
  }
  for (let p = 0; p < panels.length; p++) {
    const [i, j, k] = panels[p];
    const V1 = newPositions[i], V2 = newPositions[j], V3 = newPositions[k];
    pp[p*9] = V1[0]; pp[p*9+1] = V1[1]; pp[p*9+2] = V1[2];
    pp[p*9+3] = V2[0]; pp[p*9+4] = V2[1]; pp[p*9+5] = V2[2];
    pp[p*9+6] = V3[0]; pp[p*9+7] = V3[1]; pp[p*9+8] = V3[2];
    // 三顶点都在口径内 → 亮色, 否则灰色
    const isIn = inside[i] && inside[j] && inside[k];
    let col;
    if (!isIn) col = new THREE.Color(0x1e293b);
    else if (hitPanelSet.has(p)) col = new THREE.Color(COLOR_PANEL_HIT);
    else col = new THREE.Color(COLOR_PANEL);
    for (let v = 0; v < 3; v++) {
      pc[p*9 + v*3] = col.r;
      pc[p*9 + v*3+1] = col.g;
      pc[p*9 + v*3+2] = col.b;
    }
  }
  parts.panelGeo.attributes.position.needsUpdate = true;
  parts.panelGeo.attributes.color.needsUpdate = true;
  parts.panelGeo.computeVertexNormals();

  // 300 m 口径圆: 位于半径 = D_APER/2 的圆环, 中心在 -R_BASE * sHat, 法向 sHat
  const rEdgeCenter = -Math.sqrt(R_BASE*R_BASE - (D_APER/2)**2);  // 球面上口径圆的 z 深度 (S 系)
  const apertureCenter = [sHat[0]*rEdgeCenter, sHat[1]*rEdgeCenter, sHat[2]*rEdgeCenter];
  parts.apertureMesh.position.set(...apertureCenter);
  // 让 Torus 平面 = 与 sHat 垂直: 让 Torus 的 z 轴 (法向) 对齐 sHat
  parts.apertureMesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(...sHat)
  );

  // 馈源舱球位置 = focus
  parts.cabinMesh.position.set(...focus);
  // 馈源舱虚线: 从 focus → S 方向大约 400 m
  const sTop = [focus[0] + sHat[0]*400, focus[1] + sHat[1]*400, focus[2] + sHat[2]*400];
  const lp = parts.cabinLine.geometry.attributes.position?.array;
  parts.cabinLine.geometry.setFromPoints([
    new THREE.Vector3(...focus), new THREE.Vector3(...sTop)
  ]);
  parts.cabinLine.computeLineDistances();

  // 光线
  if (trace) {
    const rays = trace.rays;
    const inPos = new Float32Array(rays.length * 6);
    const outPos = new Float32Array(rays.length * 6);
    const hitLinePos = [];
    const hitPtsPos = [];
    for (let r = 0; r < rays.length; r++) {
      const ry = rays[r];
      inPos[r*6] = ry.origin[0]; inPos[r*6+1] = ry.origin[1]; inPos[r*6+2] = ry.origin[2];
      inPos[r*6+3] = ry.hitP[0]; inPos[r*6+4] = ry.hitP[1]; inPos[r*6+5] = ry.hitP[2];
      outPos[r*6] = ry.hitP[0]; outPos[r*6+1] = ry.hitP[1]; outPos[r*6+2] = ry.hitP[2];
      outPos[r*6+3] = ry.hitF[0]; outPos[r*6+4] = ry.hitF[1]; outPos[r*6+5] = ry.hitF[2];
      if (ry.isHit) {
        hitLinePos.push(ry.hitP[0], ry.hitP[1], ry.hitP[2], ry.hitF[0], ry.hitF[1], ry.hitF[2]);
        hitPtsPos.push(ry.hitF[0], ry.hitF[1], ry.hitF[2]);
      }
    }
    parts.rayIn.geometry.dispose();
    parts.rayOut.geometry.dispose();
    parts.rayHit.geometry.dispose();
    parts.rayIn.geometry = new THREE.BufferGeometry();
    parts.rayIn.geometry.setAttribute('position', new THREE.BufferAttribute(inPos, 3));
    parts.rayOut.geometry = new THREE.BufferGeometry();
    parts.rayOut.geometry.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
    parts.rayHit.geometry = new THREE.BufferGeometry();
    parts.rayHit.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(hitLinePos), 3));
    parts.hitCloud.geometry.dispose();
    parts.hitCloud.geometry = new THREE.BufferGeometry();
    parts.hitCloud.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(hitPtsPos), 3));
  } else {
    parts.rayIn.geometry = new THREE.BufferGeometry();
    parts.rayOut.geometry = new THREE.BufferGeometry();
    parts.rayHit.geometry = new THREE.BufferGeometry();
    parts.hitCloud.geometry = new THREE.BufferGeometry();
  }
}
