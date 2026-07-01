"""
问题 1：待观测天体位于天顶 (α=0°, β=90°)，确定理想抛物面。
坐标系: 以基准球面球心 C 为原点，z 轴指向天顶 S。
理想抛物面轴为 z 轴，焦点固定在 P = (0,0,-(R-F))。
未知量：抛物面焦距 f = z_focus - z_v = -(R-F) - z_v，
即 顶点 z_v 是唯一未知参数。

约束：
    1) 只考虑 300 m 口径内的节点 (x^2+y^2 <= 150^2).
    2) 每个节点沿径向移动 δ_i，|δ_i| <= 0.6 m.
    3) 主索边长相对变化 <= 0.07 % (软约束，事后验证).

目标：使 300 m 口径内每个节点到理想抛物面的径向偏差平方和最小。
"""
import sys, math
sys.path.insert(0, '/Users/wu/Desktop/mathhackathon/cumcm2021/cumcm2021a/code')
import numpy as np
from scipy.optimize import minimize_scalar, brentq
from fast_utils import (load_nodes, load_actuators, load_panels, build_edges,
                        R_BASE, F_OVER_R, F_FOCAL, D_APER, ACT_LIMIT, CABLE_TOL)

nodes = load_nodes()
acts = load_actuators()
panels = load_panels()
edges = build_edges(panels)

# 节点转 numpy
names = list(nodes.keys())
P = np.array([nodes[n] for n in names])      # (N,3)
r_i = np.linalg.norm(P, axis=1)              # 均≈300.4
n_hat = P / r_i[:, None]                     # 单位径向

Z_FOCUS = -(R_BASE - F_FOCAL)   # ≈ -160.4136
print(f'焦点 P 位于 z = {Z_FOCUS:.4f}  (R-F = {R_BASE-F_FOCAL:.4f})')

# 300 m 口径：以 z 轴为轴的圆柱, x^2+y^2 <= 150^2
rho2 = P[:, 0]**2 + P[:, 1]**2
inside = rho2 <= (D_APER/2)**2
print(f'口径内节点数 = {inside.sum()} / {len(names)}')

def t_new(zv):
    """给定顶点 z_v，返回每个节点的新径向距离 t 及位移 δ = R_BASE - t.
    抛物面: x^2+y^2 = 4f (z - zv), f = Z_FOCUS - zv.
    新点 = t * n_hat, 令其在抛物面上:
        t^2 (a^2+b^2) - 4f * t * c + 4f * zv = 0
    """
    f = Z_FOCUS - zv           # 焦距 (正数)
    A = n_hat[:, 0]**2 + n_hat[:, 1]**2
    Bc = -4.0 * f * n_hat[:, 2]
    C0 = 4.0 * f * zv
    # 求 t，取靠近 R_BASE 的根
    disc = Bc**2 - 4.0 * A * C0
    disc = np.maximum(disc, 0.0)
    sq = np.sqrt(disc)
    # 两根
    t1 = (-Bc + sq) / (2.0 * A + 1e-30)
    t2 = (-Bc - sq) / (2.0 * A + 1e-30)
    # 处理 A ≈ 0 (节点几乎在 z 轴 -> A0)
    axial = A < 1e-8
    # 对于轴上节点 (a=b=0, c=-1): t*(-1) = z_target = zv (自由项), => t = -zv
    t_axial = -zv
    # 选靠近 R_BASE 的根
    d1 = np.abs(t1 - R_BASE)
    d2 = np.abs(t2 - R_BASE)
    t = np.where(d1 < d2, t1, t2)
    t[axial] = t_axial
    return t


def objective(zv, use='sq'):
    t = t_new(zv)
    delta = R_BASE - t       # 正=向球心移动
    # 只统计口径内节点
    dsel = delta[inside]
    if use == 'sq':
        return float(np.sum(dsel**2))
    elif use == 'max':
        return float(np.max(np.abs(dsel)))
    elif use == 'l2mean':
        return float(np.sqrt(np.mean(dsel**2)))
    else:
        raise ValueError(use)


# 一维搜索：z_v 在 [-301, -300] 附近, 抛物面顶点应接近球面底部
# 理论最佳：抛物面焦距 f ≈ 0.466 * D_a 使抛物面在半径 150 处贴近球面
res = minimize_scalar(objective, bounds=(-301.5, -299.5),
                      method='bounded', options={'xatol': 1e-8})
zv_opt = float(res.x)
print(f'最优顶点 z_v = {zv_opt:.6f}   目标 (Σδ²) = {res.fun:.6f}')

f_opt = Z_FOCUS - zv_opt
print(f'抛物面焦距 f = {f_opt:.6f}  m')
print(f'焦径比 f/D_aper = {f_opt/D_APER:.6f}   (题目焦径比 F/R = 0.466)')

# 计算所有节点的位移
t_all = t_new(zv_opt)
delta_all = R_BASE - t_all
print(f'口径内节点位移: min={delta_all[inside].min():.4f}  max={delta_all[inside].max():.4f}  '
      f'|max|={np.max(np.abs(delta_all[inside])):.4f}  '
      f'均方根={np.sqrt(np.mean(delta_all[inside]**2)):.4f}')
print(f'口径内节点位移超 0.6 m 的个数 = {(np.abs(delta_all[inside]) > ACT_LIMIT).sum()}')

# ---- 若边界节点位移超限，加一个 penalty (最大位移正好约束到 0.6) ----
def penalized(zv, lam=1e6):
    t = t_new(zv)
    d = R_BASE - t
    dsel = d[inside]
    over = np.maximum(np.abs(dsel) - ACT_LIMIT, 0.0)
    return float(np.sum(dsel**2) + lam * np.sum(over**2))

res2 = minimize_scalar(penalized, bounds=(-301.5, -299.5),
                       method='bounded', options={'xatol': 1e-8})
zv2 = float(res2.x)
t2 = t_new(zv2)
d2 = R_BASE - t2
print()
print('=== 带位移约束的优化结果 ===')
print(f'  顶点 z_v = {zv2:.6f}')
print(f'  抛物面焦距 f = {Z_FOCUS - zv2:.6f} m,  焦径比 = {(Z_FOCUS - zv2)/D_APER:.4f}')
print(f'  口径内 δ 最大绝对值 = {np.max(np.abs(d2[inside])):.4f} m')
print(f'  口径内 δ 均方根      = {np.sqrt(np.mean(d2[inside]**2)):.4f} m')
print(f'  超限节点 = {(np.abs(d2[inside]) > ACT_LIMIT).sum()}')

# ---- 主索边长变化验证 ----
name_to_new = {}
for i, n in enumerate(names):
    name_to_new[n] = t2[i] * n_hat[i]
def edge_change():
    rel = []
    for a, b in edges:
        if a not in name_to_new or b not in name_to_new: continue
        # 只考虑至少有一端在口径内?  这里全部主索都算.
        L0 = np.linalg.norm(nodes[a] - nodes[b])
        L1 = np.linalg.norm(name_to_new[a] - name_to_new[b])
        rel.append(abs(L1 - L0) / L0)
    return np.array(rel)

rel_all, rel_in = [], []
inside_set = set(names[i] for i in range(len(names)) if inside[i])
for a, b in edges:
    if a not in name_to_new or b not in name_to_new:
        continue
    L0 = np.linalg.norm(nodes[a] - nodes[b])
    L1 = np.linalg.norm(name_to_new[a] - name_to_new[b])
    r = abs(L1 - L0) / L0
    rel_all.append(r)
    if a in inside_set and b in inside_set:
        rel_in.append(r)
rel_all = np.array(rel_all)
rel_in = np.array(rel_in)
print(f'\n主索边长相对变化 (全部):  mean={rel_all.mean()*1e2:.4f}%  max={rel_all.max()*1e2:.4f}%')
print(f'主索边长相对变化 (口径内两端): mean={rel_in.mean()*1e2:.4f}%  max={rel_in.max()*1e2:.4f}%   '
      f'(允许 0.07%)  超限边数={(rel_in > CABLE_TOL).sum()} / {len(rel_in)}')
rel = rel_in  # 后续用

# ---- 保存问题 1 结果 ----
import json
sol1 = {
    'zv': zv2, 'f': Z_FOCUS - zv2, 'F': F_FOCAL,
    'vertex': [0.0, 0.0, zv2],
    'focus':  [0.0, 0.0, Z_FOCUS],
    'max_delta': float(np.max(np.abs(d2[inside]))),
    'rms_delta': float(np.sqrt(np.mean(d2[inside]**2))),
    'edge_rel_max': float(rel.max()),
    'edge_rel_mean': float(rel.mean()),
    'n_inside': int(inside.sum()),
}
with open('/Users/wu/Desktop/mathhackathon/cumcm2021/cumcm2021a/results/problem1_solution.json','w') as f:
    json.dump(sol1, f, indent=2, ensure_ascii=False)
print('\n已保存 results/problem1_solution.json')
