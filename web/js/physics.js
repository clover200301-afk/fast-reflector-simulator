// physics.js —— 浏览器端的抛物面拟合、径向 δ 求解、光线追踪
// 与 Python code/problem2.py, problem3.py 对应, 直接翻译成 JS.

export const CONST = {};  // 由 main.js 填充

// ---- 基础向量工具 ----
export function vec(x, y, z) { return [x, y, z]; }
export function add(a, b) { return [a[0]+b[0], a[1]+b[1], a[2]+b[2]]; }
export function sub(a, b) { return [a[0]-b[0], a[1]-b[1], a[2]-b[2]]; }
export function scale(a, k) { return [a[0]*k, a[1]*k, a[2]*k]; }
export function dot(a, b) { return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]; }
export function cross(a, b) {
  return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
}
export function norm(a) { return Math.hypot(a[0], a[1], a[2]); }
export function unit(a) { const n = norm(a); return [a[0]/n, a[1]/n, a[2]/n]; }

// ---- α, β → s_hat (原 Python: sph_direction) ----
export function sphDirection(alphaDeg, betaDeg) {
  const a = alphaDeg * Math.PI / 180;
  const b = betaDeg * Math.PI / 180;
  return [Math.cos(b)*Math.cos(a), Math.cos(b)*Math.sin(a), Math.sin(b)];
}

// ---- 罗德里格斯: 把 axis 旋到 +z ----
export function rotationAxisToZ(axis) {
  const u = unit(axis);
  const z = [0, 0, 1];
  const v = cross(u, z);
  const s = norm(v);
  const c = dot(u, z);
  if (s < 1e-12) {
    return c > 0
      ? [[1,0,0],[0,1,0],[0,0,1]]
      : [[1,0,0],[0,-1,0],[0,0,-1]];
  }
  const K = [
    [0, -v[2], v[1]],
    [v[2], 0, -v[0]],
    [-v[1], v[0], 0],
  ];
  const KK = matMul(K, K);
  const f = (1 - c) / (s * s);
  const R = [
    [1 + K[0][0] + KK[0][0]*f, K[0][1] + KK[0][1]*f, K[0][2] + KK[0][2]*f],
    [K[1][0] + KK[1][0]*f, 1 + K[1][1] + KK[1][1]*f, K[1][2] + KK[1][2]*f],
    [K[2][0] + KK[2][0]*f, K[2][1] + KK[2][1]*f, 1 + K[2][2] + KK[2][2]*f],
  ];
  return R;
}
function matMul(A, B) {
  const C = [[0,0,0],[0,0,0],[0,0,0]];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3; k++)
        C[i][j] += A[i][k] * B[k][j];
  return C;
}
export function matVec(A, v) {
  return [
    A[0][0]*v[0] + A[0][1]*v[1] + A[0][2]*v[2],
    A[1][0]*v[0] + A[1][1]*v[1] + A[1][2]*v[2],
    A[2][0]*v[0] + A[2][1]*v[1] + A[2][2]*v[2],
  ];
}
export function matT(A) {
  return [[A[0][0],A[1][0],A[2][0]],[A[0][1],A[1][1],A[2][1]],[A[0][2],A[1][2],A[2][2]]];
}

// ---- 抛物面径向解: 给定 zv, 求节点新径向距离 t ----
// 对应 Python problem2.py::t_new
function tNewOne(nx, ny, nz, zv, f, R_BASE) {
  const A = nx*nx + ny*ny;
  const B = -4 * f * nz;
  const C = 4 * f * zv;
  if (A < 1e-8) return -zv;  // 轴上节点
  const disc = Math.max(0, B*B - 4*A*C);
  const sq = Math.sqrt(disc);
  const t1 = (-B + sq) / (2*A);
  const t2 = (-B - sq) / (2*A);
  return (Math.abs(t1 - R_BASE) < Math.abs(t2 - R_BASE)) ? t1 : t2;
}

// ---- 主入口: 给 α, β, mode → 完整状态 ----
export function computeState(data, alphaDeg, betaDeg, mode) {
  const { R_BASE, F_FOCAL, D_APER, ACT_LIMIT, CABLE_TOL } = data.constants;
  const Z_FOCUS = -(R_BASE - F_FOCAL);
  const N = data.nodes.length;
  const nodes = data.nodes;

  const sHat = sphDirection(alphaDeg, betaDeg);
  const R = rotationAxisToZ(sHat);
  const Rt = matT(R);

  // 旋转所有节点 → S 系
  const nHatRot = new Array(N);
  const inside = new Uint8Array(N);
  const rho2Aper = (D_APER / 2) ** 2;
  for (let i = 0; i < N; i++) {
    const p = nodes[i];
    const pr = matVec(R, p);
    const r = Math.hypot(pr[0], pr[1], pr[2]);
    nHatRot[i] = [pr[0]/r, pr[1]/r, pr[2]/r];
    inside[i] = ((pr[0]*pr[0] + pr[1]*pr[1] <= rho2Aper) && pr[2] < 0) ? 1 : 0;
  }

  // 一维搜索 z_v (黄金分割)
  const goldSearch = (fn, lo, hi, iters = 60) => {
    const phi = (Math.sqrt(5) - 1) / 2;
    let a = lo, b = hi;
    let c = b - (b - a) * phi;
    let d = a + (b - a) * phi;
    let fc = fn(c), fd = fn(d);
    for (let k = 0; k < iters; k++) {
      if (fc < fd) { b = d; d = c; fd = fc; c = b - (b - a) * phi; fc = fn(c); }
      else { a = c; c = d; fc = fd; d = a + (b - a) * phi; fd = fn(d); }
    }
    return (a + b) / 2;
  };

  const evalCost = (zv) => {
    const f = Z_FOCUS - zv;
    let s = 0, penalty = 0;
    for (let i = 0; i < N; i++) {
      if (!inside[i]) continue;
      const t = tNewOne(nHatRot[i][0], nHatRot[i][1], nHatRot[i][2], zv, f, R_BASE);
      const d = R_BASE - t;
      s += d * d;
      const over = Math.max(Math.abs(d) - ACT_LIMIT, 0);
      penalty += over * over;
    }
    return s + 1e6 * penalty;
  };

  let zv, f;
  if (mode === 'baseline') {
    zv = -R_BASE;  // 顶点即球面
    f = Z_FOCUS - zv;  // ≈ 140 但对基准态无意义
  } else {
    zv = goldSearch(evalCost, -301.5, -299.5, 60);
    f = Z_FOCUS - zv;
  }

  // 计算 δ 与新位置
  const delta = new Float64Array(N);
  const newPositions = new Array(N);
  let maxAbsDelta = 0, sumSqDelta = 0, nOver = 0;
  for (let i = 0; i < N; i++) {
    if (mode === 'baseline' || !inside[i]) {
      delta[i] = 0;
      newPositions[i] = nodes[i].slice();
    } else {
      const t = tNewOne(nHatRot[i][0], nHatRot[i][1], nHatRot[i][2], zv, f, R_BASE);
      const d = R_BASE - t;
      delta[i] = d;
      const p = nodes[i];
      const r = Math.hypot(p[0], p[1], p[2]);
      const k = (r - d) / r;
      newPositions[i] = [p[0]*k, p[1]*k, p[2]*k];
      const ad = Math.abs(d);
      if (ad > maxAbsDelta) maxAbsDelta = ad;
      sumSqDelta += d * d;
      if (ad > ACT_LIMIT) nOver++;
    }
  }
  let nAct = 0;
  for (let i = 0; i < N; i++) if (inside[i]) nAct++;
  const rmsDelta = nAct > 0 ? Math.sqrt(sumSqDelta / nAct) : 0;

  // 抛物面顶点、焦点 (原系)
  const vertex = matVec(Rt, [0, 0, zv]);
  const focus = scale(sHat, -(R_BASE - F_FOCAL));

  // 边长最大相对变化 (口径内)
  let edgeMaxRel = 0;
  const edges = data.edges;
  for (let e = 0; e < edges.length; e++) {
    const [a, b] = edges[e];
    if (!inside[a] || !inside[b]) continue;
    const L0 = Math.hypot(
      nodes[a][0]-nodes[b][0], nodes[a][1]-nodes[b][1], nodes[a][2]-nodes[b][2]);
    const L1 = Math.hypot(
      newPositions[a][0]-newPositions[b][0],
      newPositions[a][1]-newPositions[b][1],
      newPositions[a][2]-newPositions[b][2]);
    const rel = Math.abs(L1 - L0) / L0;
    if (rel > edgeMaxRel) edgeMaxRel = rel;
  }

  return {
    alphaDeg, betaDeg, mode,
    sHat, R, Rt,
    zv, f, vertex, focus,
    delta, newPositions,
    inside, nAct,
    maxAbsDelta, rmsDelta, nOver, edgeMaxRel,
  };
}

// ---- 光线追踪：受控采样版 ----
// 从 300 m 口径内均匀采样 numRays 条平行光, 与面板求交, 反射, 求焦盘命中
export function traceRays(data, state, numRays) {
  const { R_BASE, D_APER, CABIN_RADIUS } = data.constants;
  const { sHat, focus, newPositions, inside } = state;
  const panels = data.panels;

  // 只考虑三顶点均在口径内的面板
  const activePanels = [];
  for (let p = 0; p < panels.length; p++) {
    const [i, j, k] = panels[p];
    if (inside[i] && inside[j] && inside[k]) activePanels.push(p);
  }

  // 面板法向 + 有效面积
  const triData = new Array(activePanels.length);
  let totalProjArea = 0;
  for (let idx = 0; idx < activePanels.length; idx++) {
    const p = activePanels[idx];
    const [i, j, k] = panels[p];
    const V1 = newPositions[i], V2 = newPositions[j], V3 = newPositions[k];
    const e1 = sub(V2, V1), e2 = sub(V3, V1);
    const cr = cross(e1, e2);
    let area = norm(cr) / 2;
    let n = scale(cr, 1 / (2*area));
    if (dot(n, sHat) < 0) n = scale(n, -1);
    const cosT = dot(n, sHat);
    const proj = cosT * area;
    triData[idx] = { p, V1, V2, V3, n, area, cosT, proj };
    totalProjArea += proj;
  }

  // 构造口径平面基向量: 与 sHat 垂直
  const u0 = Math.abs(sHat[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const eU = unit(cross(sHat, u0));
  const eV = unit(cross(sHat, eU));

  // 光线起点: 口径中心 = -R_BASE * sHat (球面处), 顺着 sHat 方向拉到高空
  const rayStartCenter = scale(sHat, R_BASE * 1.05);  // 从球面外侧

  const rays = [];
  const hitStats = { hit: 0, tried: 0 };
  const receivedByPanel = new Float64Array(activePanels.length);

  // 生成采样点 (斐波那契圆盘)
  const goldAngle = Math.PI * (3 - Math.sqrt(5));
  const rAper = D_APER / 2;

  for (let r = 0; r < numRays; r++) {
    const t = (r + 0.5) / numRays;
    const rr = Math.sqrt(t) * rAper;
    const th = r * goldAngle;
    const dx = rr * Math.cos(th);
    const dy = rr * Math.sin(th);
    const origin = add(rayStartCenter, add(scale(eU, dx), scale(eV, dy)));
    const dir = scale(sHat, -1);

    // 与哪块面板相交? 用平面 Möller-Trumbore
    let bestT = Infinity, bestIdx = -1;
    for (let idx = 0; idx < triData.length; idx++) {
      const td = triData[idx];
      const edge1 = sub(td.V2, td.V1);
      const edge2 = sub(td.V3, td.V1);
      const h = cross(dir, edge2);
      const a = dot(edge1, h);
      if (Math.abs(a) < 1e-8) continue;
      const invA = 1 / a;
      const s = sub(origin, td.V1);
      const u = invA * dot(s, h);
      if (u < 0 || u > 1) continue;
      const q = cross(s, edge1);
      const v = invA * dot(dir, q);
      if (v < 0 || u + v > 1) continue;
      const tHit = invA * dot(edge2, q);
      if (tHit > 1e-4 && tHit < bestT) { bestT = tHit; bestIdx = idx; }
    }

    if (bestIdx < 0) continue;
    hitStats.tried++;
    const hitP = add(origin, scale(dir, bestT));
    const n = triData[bestIdx].n;
    const ndotdi = dot(n, dir);
    const refl = sub(dir, scale(n, 2 * ndotdi));
    // 焦盘平面: 法向 sHat, 中心 focus, 求交
    const denom = dot(refl, sHat);
    if (Math.abs(denom) < 1e-8) continue;
    const tf = dot(sub(focus, hitP), sHat) / denom;
    if (tf <= 0) continue;
    const hitF = add(hitP, scale(refl, tf));
    const d2F = norm(sub(hitF, focus));
    const isHit = d2F <= CABIN_RADIUS;
    if (isHit) { hitStats.hit++; receivedByPanel[bestIdx] += 1; }
    rays.push({ origin, hitP, hitF, isHit });
  }

  // 接收比 η: 以「命中面板的入射通量」/「口径入射通量」
  // 用采样比例作为面板接收比例
  let receivedFlux = 0;
  const raysPerPanel = new Float64Array(activePanels.length);
  for (const ray of rays) { /* 已用 receivedByPanel */ }
  // 每块面板的采样次数 (被击中即算)
  const tryByPanel = new Float64Array(activePanels.length);
  // 重扫: 快速统计尝试次数
  // (为省时: 直接用面板贡献 = receivedByPanel * cosT * A / (raysPerPanel or 1))
  //  改为简单版: η = hit / tried 若假设采样均匀
  const etaByCount = hitStats.tried > 0 ? hitStats.hit / hitStats.tried : 0;

  return {
    activePanels: activePanels.map(p => panels[p]),
    activeIdx: activePanels,
    triData,
    rays,
    hitStats,
    eta: etaByCount,
    receivedByPanel,
  };
}
