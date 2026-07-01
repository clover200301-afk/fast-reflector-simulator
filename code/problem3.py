"""
问题 3：计算调节后馈源舱有效区域接收比 η，与基准球面接收比对比.

模型:
  - 平行光沿 -s_hat 方向入射.
  - 300 m 口径 = 以 CS 为轴、半径 150 m 的柱面.
  - 反射面板为 4300 块三角面片: 顶点由问题 2 的 new_positions 给出.
  - 只计入所有节点均在口径内的面板 (三角面完整位于口径内).
  - 每片面板的法向量 = 新三角形法向量 (指向凹面一侧, 即朝 +z' 或"朝向 S").
  - 反射: d_r = d_in - 2 (n·d_in) n,  d_in = -s_hat.
  - 焦点 P (原系) = -(R-F)*s_hat.
  - 有效区域: 以 P 为中心、法向为 s_hat 的圆盘, 半径 = 0.5 m.
  - 每条反射光线从面板上一采样点出发, 沿 d_r 前进, 与该圆盘所在平面相交,
    再检查交点到 P 的距离是否 <= 0.5 m.
  - 接收比 = (进入圆盘的入射通量) / (进入 300m 口径的入射通量).
    入射通量 ∝ |n·s_hat| * A_panel  (对每个入射光线亦然).

对比基准球面: 相同流程, 但用节点原始坐标 (nodes)  ——
基准球面本无焦点, 反射光线并不完全汇聚, 接收比会显著低于工作抛物面.
"""

import sys
sys.path.insert(0, '/Users/wu/Desktop/mathhackathon/cumcm2021/cumcm2021a/code')
import numpy as np
from fast_utils import (load_nodes, load_actuators, load_panels,
                        R_BASE, F_FOCAL, D_APER, CABIN_RADIUS)

nodes = load_nodes()
panels_tri = load_panels()

data = np.load('/Users/wu/Desktop/mathhackathon/cumcm2021/cumcm2021a/results/problem2_state.npz', allow_pickle=True)
names = list(data['names'])
name_index = {n: i for i, n in enumerate(names)}
new_positions = data['new_positions']
P0 = data['P0']  # baseline positions
inside = data['inside']
s_hat = data['s_hat']
focus_orig = data['focus_orig']

# ---- 找出完全位于 300 m 口径内的面板 (以 CS 为轴, |ρ|≤150) ----
# 使用节点的"是否在口径内"判定:
inside_set = set(names[i] for i in range(len(names)) if inside[i])

panels_in_aperture = []
for a, b, c in panels_tri:
    if a in inside_set and b in inside_set and c in inside_set:
        panels_in_aperture.append((a, b, c))

print(f'口径内完整面板数 = {len(panels_in_aperture)} / {len(panels_tri)}')

def build_tri_arrays(positions):
    """给定节点坐标数组, 返回:
        centroids (M,3), normals (M,3), areas (M,)
       法向朝"上"侧 (n·s_hat > 0), 即朝向天体 S.
    """
    idx = np.array([[name_index[a], name_index[b], name_index[c]]
                    for a, b, c in panels_in_aperture])
    V1 = positions[idx[:, 0]]
    V2 = positions[idx[:, 1]]
    V3 = positions[idx[:, 2]]
    e1 = V2 - V1
    e2 = V3 - V1
    cross = np.cross(e1, e2)
    areas = 0.5 * np.linalg.norm(cross, axis=1)
    normals = cross / (2 * areas[:, None])
    # 朝向 S 侧
    flip = (normals @ s_hat) < 0
    normals[flip] *= -1
    centroids = (V1 + V2 + V3) / 3.0
    return centroids, normals, areas


def compute_reception(positions, label, n_samples_per_tri=32):
    """
    对每片三角面板做面积分：
      - 在三角形内均匀采样 n 个点
      - 每个点沿 -s_hat 方向被平行光击中, 按同一法向量反射
      - 反射光交焦点平面, 若落入圆盘 (半径 CABIN_RADIUS) 则计入
      - 该面板受入面积 = |cos θ| · area, 每采样点贡献比例 1/n
    """
    centroids, normals, areas = build_tri_arrays(positions)
    d_in = -s_hat
    cos_theta = normals @ (-d_in)          # 与 s_hat 内积, > 0
    proj_area = cos_theta * areas
    total_flux_incoming = proj_area.sum()

    # 反射方向
    ndotdi = (normals * d_in).sum(axis=1)  # <=0
    d_r = d_in[None, :] - 2 * ndotdi[:, None] * normals

    # 三角面板顶点数组
    idx = np.array([[name_index[a], name_index[b], name_index[c]]
                    for a, b, c in panels_in_aperture])
    V1 = positions[idx[:, 0]]
    V2 = positions[idx[:, 1]]
    V3 = positions[idx[:, 2]]

    # 蒙特卡洛在三角形内均匀采样
    rng = np.random.default_rng(2024)
    hits_frac = np.zeros(len(panels_in_aperture))
    for _ in range(n_samples_per_tri):
        u = rng.random(len(panels_in_aperture))
        v = rng.random(len(panels_in_aperture))
        over = u + v > 1
        u[over] = 1 - u[over]; v[over] = 1 - v[over]
        pts = V1 + u[:, None] * (V2 - V1) + v[:, None] * (V3 - V1)
        denom = d_r @ s_hat
        numer = (focus_orig - pts) @ s_hat
        valid = np.abs(denom) > 1e-8
        t = np.zeros_like(denom)
        t[valid] = numer[valid] / denom[valid]
        hit_pts = pts + t[:, None] * d_r
        d_to_P = np.linalg.norm(hit_pts - focus_orig, axis=1)
        hit_this = (d_to_P <= CABIN_RADIUS) & valid & (t > 0)
        hits_frac += hit_this.astype(float)
    hits_frac /= n_samples_per_tri

    flux_received = (hits_frac * proj_area).sum()
    eta = flux_received / total_flux_incoming

    print(f'\n=== {label} ===')
    print(f'  参与面板数 = {len(panels_in_aperture)}')
    print(f'  入射总有效面积 (∝入射通量) = {total_flux_incoming:.2f} m²')
    print(f'  被馈源舱接收有效面积       = {flux_received:.4f} m²')
    print(f'  接收比 η = {eta*100:.3f} %')
    return eta, total_flux_incoming, flux_received, hits_frac


# 基准球面接收比
eta_base, tf_b, fr_b, _ = compute_reception(P0, '基准球面 (工作前)', n_samples_per_tri=64)

# 工作抛物面接收比
eta_work, tf_w, fr_w, frac = compute_reception(new_positions, '工作抛物面 (调节后)', n_samples_per_tri=64)

print(f'\n=== 对比 ===')
print(f'基准球面 η_base = {eta_base*100:.3f} %')
print(f'工作抛物面 η_work = {eta_work*100:.3f} %')
print(f'提升倍数       = {eta_work/max(eta_base,1e-9):.2f}×')

import json
sol3 = {
    'n_panels_in_aperture': len(panels_in_aperture),
    'total_projected_area_m2': float(tf_w),
    'received_area_baseline_m2': float(fr_b),
    'received_area_working_m2': float(fr_w),
    'eta_baseline': float(eta_base),
    'eta_working': float(eta_work),
    'ratio_improvement': float(eta_work / max(eta_base, 1e-9)),
}
with open('/Users/wu/Desktop/mathhackathon/cumcm2021/cumcm2021a/results/problem3_solution.json', 'w') as f:
    json.dump(sol3, f, indent=2, ensure_ascii=False)
print('\n已保存 results/problem3_solution.json')
