"""
把 附件1/2/3 CSV + 三份 solution JSON 打包成 web/data/fast_data.json,
供前端 fetch 后在浏览器里做实时几何计算与光线追踪。
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from fast_utils import (load_nodes, load_actuators, load_panels, build_edges,
                        R_BASE, F_FOCAL, D_APER, ACT_LIMIT, CABLE_TOL, CABIN_RADIUS)

ROOT = Path(__file__).parent.parent
RESULTS = ROOT / 'results'
OUT = ROOT / 'web' / 'data' / 'fast_data.json'
OUT.parent.mkdir(parents=True, exist_ok=True)

nodes = load_nodes()
acts = load_actuators()
panels_tri = load_panels()
edges = build_edges(panels_tri)

names = list(nodes.keys())
idx = {n: i for i, n in enumerate(names)}

nodes_arr = [nodes[n].tolist() for n in names]
act_base = [acts[n]['base'].tolist() for n in names]
act_top0 = [acts[n]['top0'].tolist() for n in names]
panels_idx = [[idx[a], idx[b], idx[c]] for a, b, c in panels_tri]
edges_idx = sorted({(idx[a], idx[b]) for a, b in edges})
edges_list = [[a, b] for a, b in edges_idx]

def load_json(name):
    p = RESULTS / name
    return json.loads(p.read_text(encoding='utf-8')) if p.exists() else {}

data = {
    'constants': {
        'R_BASE': R_BASE,
        'F_FOCAL': F_FOCAL,
        'D_APER': D_APER,
        'ACT_LIMIT': ACT_LIMIT,
        'CABLE_TOL': CABLE_TOL,
        'CABIN_RADIUS': CABIN_RADIUS,
    },
    'names': names,
    'nodes': nodes_arr,
    'actuator_base': act_base,
    'actuator_top0': act_top0,
    'panels': panels_idx,
    'edges': edges_list,
    'solution_p1': load_json('problem1_solution.json'),
    'solution_p2': load_json('problem2_solution.json'),
    'solution_p3': load_json('problem3_solution.json'),
}

with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(data, f, separators=(',', ':'), ensure_ascii=False)

size_kb = OUT.stat().st_size / 1024
print(f'✅ 已生成 {OUT}')
print(f'   节点 {len(names)} 个, 面板 {len(panels_idx)} 块, 主索 {len(edges_list)} 条')
print(f'   文件大小 {size_kb:.1f} KB')
