// main.js —— 入口: 加载数据, 初始化场景, 绑定 UI
import * as THREE from 'three';
import { createScene } from './scene.js';
import { createReflector, updateReflector } from './reflector.js';
import { computeState, traceRays } from './physics.js';
import { bindUI, updateMetrics } from './ui.js';

let data, scene, camera, renderer, controls, axes;
let parts;
let state = null, trace = null;
let mode = 'working';
let numRays = 300;

async function loadData() {
  const res = await fetch('data/fast_data.json');
  if (!res.ok) throw new Error('数据加载失败');
  return res.json();
}

function recompute(alpha, beta) {
  state = computeState(data, alpha, beta, mode);
  state._const = data.constants;
  // 同时算基准球面 η, 用于对比
  if (numRays > 0) {
    trace = traceRays(data, state, numRays);
    if (mode === 'working') {
      const baseState = computeState(data, alpha, beta, 'baseline');
      baseState._const = data.constants;
      const baseTrace = traceRays(data, baseState, Math.min(numRays, 200));
      state._etaBaseline = baseTrace.eta;
    } else {
      state._etaBaseline = trace.eta;
    }
  } else {
    trace = null;
    state._etaBaseline = undefined;
  }
  updateReflector(parts, data, state, trace);
  updateMetrics(state, trace, data.solution_p2);
}

function exportCSV() {
  if (!state) return;
  const rows = ['节点编号,新X,新Y,新Z,δ(m)'];
  for (let i = 0; i < data.names.length; i++) {
    if (!state.inside[i]) continue;
    const [x, y, z] = state.newPositions[i];
    rows.push(`${data.names[i]},${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)},${state.delta[i].toFixed(4)}`);
  }
  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `result_a${state.alphaDeg.toFixed(3)}_b${state.betaDeg.toFixed(3)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

async function main() {
  const loading = document.getElementById('loading');
  try {
    data = await loadData();
    loading.textContent = '构建 3D 场景…';

    const canvas = document.getElementById('canvas');
    const s = createScene(canvas);
    scene = s.scene; camera = s.camera; renderer = s.renderer; controls = s.controls; axes = s.axes;

    parts = createReflector(scene, data);

    // 初始化状态
    recompute(0, 90);

    loading.style.display = 'none';

    // UI 回调
    bindUI(state, {
      onParamsChange: (a, b) => recompute(a, b),
      onModeChange: (m) => { mode = m; recompute(state.alphaDeg, state.betaDeg); },
      onRaysChange: (n) => { numRays = n; recompute(state.alphaDeg, state.betaDeg); },
      onVisChange: (key, v) => {
        switch (key) {
          case 'sphere': parts.sphereMesh.visible = v; break;
          case 'cables': parts.edgeMesh.visible = v; break;
          case 'panels': parts.panelMesh.visible = v; break;
          case 'rays':
            parts.rayIn.visible = v; parts.rayOut.visible = v;
            parts.rayHit.visible = v; parts.hitCloud.visible = v;
            break;
          case 'aperture': parts.apertureMesh.visible = v; break;
          case 'cabin': parts.cabinMesh.visible = v; parts.cabinLine.visible = v; break;
          case 'actuators': parts.actMesh.visible = v; break;
          case 'axes': axes.visible = v; break;
        }
      },
      onExport: exportCSV,
    });

    // 动画循环
    function loop() {
      requestAnimationFrame(loop);
      s.resize();
      controls.update();
      renderer.render(scene, camera);
    }
    loop();
  } catch (e) {
    loading.textContent = '❌ 加载失败: ' + e.message;
    console.error(e);
  }
}

main();
