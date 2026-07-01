// ui.js —— 控件绑定 + 指标刷新
export function bindUI(state, callbacks) {
  const { onParamsChange, onModeChange, onRaysChange, onVisChange, onExport } = callbacks;

  const sAlpha = document.getElementById('s-alpha');
  const sBeta = document.getElementById('s-beta');
  const sRays = document.getElementById('s-rays');
  const vAlpha = document.getElementById('v-alpha');
  const vBeta = document.getElementById('v-beta');
  const vRays = document.getElementById('v-rays');

  function pullParams() {
    const a = parseFloat(sAlpha.value);
    const b = parseFloat(sBeta.value);
    vAlpha.textContent = a.toFixed(1) + '°';
    vBeta.textContent = b.toFixed(1) + '°';
    onParamsChange(a, b);
  }
  sAlpha.addEventListener('input', pullParams);
  sBeta.addEventListener('input', pullParams);

  sRays.addEventListener('input', () => {
    const n = parseInt(sRays.value);
    vRays.textContent = n;
    onRaysChange(n);
  });

  document.querySelectorAll('input[name="mode"]').forEach(r => {
    r.addEventListener('change', (e) => onModeChange(e.target.value));
  });

  document.querySelectorAll('.preset-row button').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.preset;
      if (p === 'p1') { sAlpha.value = 0; sBeta.value = 90; }
      else if (p === 'p2') { sAlpha.value = 36.795; sBeta.value = 78.169; }
      else if (p === 'rnd') {
        sAlpha.value = (Math.random() * 360).toFixed(2);
        sBeta.value = (30 + Math.random() * 60).toFixed(2);
      }
      pullParams();
    });
  });

  const visMap = {
    'c-sphere': 'sphere',
    'c-cables': 'cables',
    'c-panels': 'panels',
    'c-rays': 'rays',
    'c-aperture': 'aperture',
    'c-cabin': 'cabin',
    'c-actuators': 'actuators',
    'c-axes': 'axes',
  };
  Object.entries(visMap).forEach(([id, key]) => {
    const el = document.getElementById(id);
    el.addEventListener('change', () => onVisChange(key, el.checked));
  });

  document.getElementById('btn-export').addEventListener('click', onExport);

  // 初始 pull
  pullParams();
  onModeChange('working');
  onRaysChange(parseInt(sRays.value));
  Object.entries(visMap).forEach(([id, key]) => {
    onVisChange(key, document.getElementById(id).checked);
  });
}

export function updateMetrics(state, trace, solutionRef) {
  const { ACT_LIMIT, CABLE_TOL } = state ? state._const : {};
  document.getElementById('m-alpha').textContent = state.alphaDeg.toFixed(2) + '°';
  document.getElementById('m-beta').textContent = state.betaDeg.toFixed(2) + '°';
  document.getElementById('m-f').textContent = state.mode === 'baseline' ? '— (球面)' : state.f.toFixed(3) + ' m';
  document.getElementById('m-nact').textContent = state.nAct;
  const dmax = document.getElementById('m-dmax');
  dmax.textContent = state.maxAbsDelta.toFixed(4) + ' m';
  dmax.className = (state.nOver > 0) ? 'warn' : '';
  document.getElementById('m-drms').textContent = state.rmsDelta.toFixed(4) + ' m';

  const eta = trace ? (trace.eta * 100).toFixed(3) + '%' : '–';
  document.getElementById('m-eta').textContent = eta;

  const gain = document.getElementById('m-gain');
  if (trace && state._etaBaseline !== undefined) {
    const g = trace.eta / state._etaBaseline;
    gain.textContent = (g > 1 ? '↑ ' : '↓ ') + g.toFixed(2) + '×';
    gain.style.color = g > 1 ? '#22c55e' : '#dc2626';
  } else {
    gain.textContent = '–';
  }

  const [vx, vy, vz] = state.vertex;
  document.getElementById('d-vertex').textContent =
    `(${vx.toFixed(3)}, ${vy.toFixed(3)}, ${vz.toFixed(3)})`;
  const [fx, fy, fz] = state.focus;
  document.getElementById('d-focus').textContent =
    `(${fx.toFixed(3)}, ${fy.toFixed(3)}, ${fz.toFixed(3)})`;
  const edgeEl = document.getElementById('d-edge');
  edgeEl.textContent = (state.edgeMaxRel * 100).toFixed(4) + '%';
  edgeEl.style.color = (state.edgeMaxRel > 0.0007) ? '#f59e0b' : '#22c55e';
  document.getElementById('d-over').textContent = state.nOver + ' / ' + state.nAct;
}
