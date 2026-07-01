"""
FAST 主动反射面项目 -- 数据加载与几何辅助工具
"""
import csv
import numpy as np
from pathlib import Path

BASE = Path(__file__).parent.parent   # 项目根目录 (cumcm2021a)

# ---- 物理常数 ----
R_BASE = 300.4          # 基准球面半径 (m)  (由 A0 = (0,0,-300.4) 可知)
D_APER = 300.0          # 工作口径 (m)
F_OVER_R = 0.466        # 焦径比
F_FOCAL = F_OVER_R * R_BASE   # C 到 P 焦面的距离 = 139.9864 m
ACT_LIMIT = 0.60        # 促动器伸缩范围 (m)
CABLE_TOL = 7e-4        # 主索长度相对变化上限 0.07 %
CABIN_RADIUS = 0.5      # 馈源舱有效接收区域半径 (m)


def load_nodes(path=BASE / '附件1.csv'):
    """节点编号 -> np.ndarray[3]"""
    nodes = {}
    with open(path, encoding='gbk') as f:
        reader = csv.reader(f)
        next(reader)  # header
        for name, x, y, z in reader:
            nodes[name] = np.array([float(x), float(y), float(z)])
    return nodes


def load_actuators(path=BASE / '附件2.csv'):
    """节点编号 -> {'base': [x,y,z], 'top0': [x,y,z]}
    'base'   —— 地锚点
    'top0'   —— 基准态时促动器顶端（下拉索下端点）
    """
    acts = {}
    with open(path, encoding='gbk') as f:
        reader = csv.reader(f)
        next(reader)
        for row in reader:
            name = row[0]
            base = np.array([float(x) for x in row[1:4]])
            top0 = np.array([float(x) for x in row[4:7]])
            acts[name] = {'base': base, 'top0': top0}
    return acts


def load_panels(path=BASE / '附件3.csv'):
    """[(n1, n2, n3), ...]"""
    triples = []
    with open(path, encoding='gbk') as f:
        reader = csv.reader(f)
        next(reader)
        for row in reader:
            triples.append(tuple(row[:3]))
    return triples


def build_edges(triples):
    """返回主索边集合 (无向, 用有序元组表示)."""
    edges = set()
    for a, b, c in triples:
        for u, v in ((a, b), (b, c), (a, c)):
            edges.add(tuple(sorted((u, v))))
    return edges


def rotation_axis_to_z(axis):
    """构造把单位向量 axis 旋到 +z 轴的旋转矩阵 (Rodrigues)."""
    axis = axis / np.linalg.norm(axis)
    z = np.array([0.0, 0.0, 1.0])
    v = np.cross(axis, z)
    s = np.linalg.norm(v)
    c = float(np.dot(axis, z))
    if s < 1e-12:
        return np.eye(3) if c > 0 else np.diag([1.0, -1.0, -1.0])
    K = np.array([[0, -v[2], v[1]],
                  [v[2], 0, -v[0]],
                  [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K * ((1 - c) / (s * s))


def sph_direction(alpha_deg, beta_deg):
    """方位角 α (自 +x 轴, 绕 +z), 仰角 β (与 xy 平面夹角), 得到指向 S 的单位向量."""
    a = np.deg2rad(alpha_deg)
    b = np.deg2rad(beta_deg)
    return np.array([np.cos(b) * np.cos(a),
                     np.cos(b) * np.sin(a),
                     np.sin(b)])


if __name__ == '__main__':
    nodes = load_nodes()
    acts = load_actuators()
    panels = load_panels()
    edges = build_edges(panels)
    print(f'节点数 = {len(nodes)}   促动器数 = {len(acts)}   反射面板数 = {len(panels)}   主索数 = {len(edges)}')

    # 验证基准球面: 所有节点到原点距离
    dists = np.array([np.linalg.norm(p) for p in nodes.values()])
    print(f'节点到球心距离: mean={dists.mean():.4f}  min={dists.min():.4f}  max={dists.max():.4f}')

    # 验证下拉索长度 = |top0 - base|
    ls = [np.linalg.norm(a['top0'] - a['base']) for a in acts.values()]
    print(f'基准态促动器顶端到底端距离: mean={np.mean(ls):.4f}  min={min(ls):.4f}  max={max(ls):.4f}')

    # 节点 - 促动器顶端 距离 (即下拉索长)
    diffs = []
    for n, act in acts.items():
        if n in nodes:
            diffs.append(np.linalg.norm(nodes[n] - act['top0']))
    print(f'节点 -- 顶端 距离 (下拉索长): mean={np.mean(diffs):.4f}  min={min(diffs):.4f}  max={max(diffs):.4f}')

    # 促动器径向: base 是否共线于原点-node? 用夹角检验
    ang = []
    for n, act in acts.items():
        d1 = act['base']  # 从原点看 base
        d2 = nodes[n]
        cos = float(np.dot(d1, d2) / (np.linalg.norm(d1) * np.linalg.norm(d2)))
        ang.append(np.rad2deg(np.arccos(np.clip(cos, -1, 1))))
    print(f'原点-base 与 原点-node 夹角: max={max(ang):.4g} deg (应≈0)')
