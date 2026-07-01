"""
问题 2：待观测天体位于 α=36.795°, β=78.169°。
建立"旋转坐标系"S: 令 z' 轴沿 CS 方向 (从球心 C 指向天体 S 的单位向量)。
理想抛物面以 z' 为轴，焦点 P' = (0,0, R-F) (在旋转坐标系中).
在原坐标系里, P = (R-F) * s_hat, s_hat 为指向 S 的单位向量.
反射面板需在 300 m 圆盘 (以 CS 为轴) 内成为该抛物面.

模型：
  - 将节点用旋转矩阵 R 转到 S 系, 使 CS→z'.
  - 在 S 系中做与问题 1 完全相同的一维搜索, 求最优顶点 z_v'.
  - 计算每个节点的径向位移 δ (径向 = 节点原始位置到球心的方向).
  - |δ|≤0.6 的约束 & 主索长度变化 ≤0.07% (软验证).
  - 输出 result.xlsx: 抛物面顶点(原系), 300m 口径内节点新坐标, 各促动器伸缩量.
"""
import sys
sys.path.insert(0, '/Users/wu/Desktop/mathhackathon/cumcm2021/cumcm2021a/code')
import numpy as np
from scipy.optimize import minimize_scalar
from fast_utils import (load_nodes, load_actuators, load_panels, build_edges,
                        R_BASE, F_OVER_R, F_FOCAL, D_APER, ACT_LIMIT, CABLE_TOL,
                        rotation_axis_to_z, sph_direction)

ALPHA = 36.795
BETA  = 78.169
Z_FOCUS = -(R_BASE - F_FOCAL)   # 在 S 系中焦点 z 坐标 (还是 -160.4136)

nodes = load_nodes()
acts = load_actuators()
panels = load_panels()
edges = build_edges(panels)

names = list(nodes.keys())
P = np.array([nodes[n] for n in names])
r_i = np.linalg.norm(P, axis=1)
n_hat = P / r_i[:, None]

# --- 建立旋转: 把 CS 方向 (s_hat) 转到 +z ---
# 注意: 反射面在下 (-z 方向), 天体在上 (+z). 与问题 1 同理:
# 我们让"天顶"变为 s_hat 方向; 令 S 系的 z 轴 = s_hat.
s_hat = sph_direction(ALPHA, BETA)
# 但在计算中我们让 抛物面轴 = 从球心指向 S 的方向, 即 +z' = s_hat.
# 旋转 R 满足 R * s_hat = e_z, 那么 P_rot = R @ P.
R = rotation_axis_to_z(s_hat)
print('S 单位向量 (原系):', s_hat)
print('R @ s_hat (应=+z):', R @ s_hat)

P_rot = P @ R.T
r_rot = np.linalg.norm(P_rot, axis=1)  # 应仍≈300.4
print('旋转后 r: min={:.4f}, max={:.4f}'.format(r_rot.min(), r_rot.max()))

# 在 S 系中, 300 m 口径 = x_rot^2 + y_rot^2 <= 150^2  且 z_rot <= 0 (在反射面一侧)
rho2_rot = P_rot[:, 0]**2 + P_rot[:, 1]**2
inside = (rho2_rot <= (D_APER/2)**2) & (P_rot[:, 2] < 0)
print(f'S 系口径内节点数 = {inside.sum()} / {len(names)}')

n_hat_rot = P_rot / r_rot[:, None]

def t_new(zv):
    """求节点沿径向移动后与抛物面交点的距离 t (即新 |r_i|)."""
    f = Z_FOCUS - zv
    A = n_hat_rot[:, 0]**2 + n_hat_rot[:, 1]**2
    Bc = -4.0 * f * n_hat_rot[:, 2]
    C0 = 4.0 * f * zv
    disc = Bc**2 - 4.0 * A * C0
    disc = np.maximum(disc, 0.0)
    sq = np.sqrt(disc)
    t1 = (-Bc + sq) / (2.0 * A + 1e-30)
    t2 = (-Bc - sq) / (2.0 * A + 1e-30)
    axial = A < 1e-8
    t_axial = -zv
    d1 = np.abs(t1 - R_BASE)
    d2 = np.abs(t2 - R_BASE)
    t = np.where(d1 < d2, t1, t2)
    t[axial] = t_axial
    return t

def penalized(zv, lam=1e6):
    t = t_new(zv)
    d = R_BASE - t
    dsel = d[inside]
    over = np.maximum(np.abs(dsel) - ACT_LIMIT, 0.0)
    return float(np.sum(dsel**2) + lam * np.sum(over**2))

res = minimize_scalar(penalized, bounds=(-301.5, -299.5),
                      method='bounded', options={'xatol': 1e-9})
zv_opt = float(res.x)
f_opt = Z_FOCUS - zv_opt
print(f'\n最优顶点 z_v (S 系) = {zv_opt:.6f}')
print(f'抛物面焦距 f = {f_opt:.6f} m,  焦径比 = {f_opt/D_APER:.4f}')

t_all = t_new(zv_opt)
delta_all = R_BASE - t_all

print(f'口径内 δ: 最大绝对值 = {np.max(np.abs(delta_all[inside])):.4f}')
print(f'         均方根       = {np.sqrt(np.mean(delta_all[inside]**2)):.4f}')

# ---- 抛物面顶点 (原系) ----
vertex_rot = np.array([0.0, 0.0, zv_opt])
vertex_orig = R.T @ vertex_rot
print(f'\n抛物面顶点 (原坐标系) = ({vertex_orig[0]:.4f}, {vertex_orig[1]:.4f}, {vertex_orig[2]:.4f})')
# 焦点 (原系)
focus_orig = R.T @ np.array([0.0, 0.0, Z_FOCUS])
# 也可以 (R-F)*s_hat
focus_orig_alt = (R_BASE - F_FOCAL) * s_hat
# 注意 s_hat 指向 S (上); 焦点应在 -s_hat 方向 (在球心一侧)
# 我们的定义: 在 S 系里焦点 z=Z_FOCUS = -160.4 (即在球心与反射面之间, -z 方向)
# 原系: R.T @ (0,0,-160.4) = -160.4 * (R.T @ e_z) = -160.4 * (?)
# 由 R @ s_hat = e_z  =>  s_hat = R.T @ e_z
# 所以 focus_orig = -160.4 * s_hat  ← 这是从球心指向"下"方向 (远离 S)? 但 s_hat 指向 S (上).
# 修正: 我们让 z'=+e_z 对应 s_hat 方向 (指向天体), 那么焦点应在 -s_hat 方向, 即 z'<0. ✓
print(f'焦点 (原坐标系) = ({focus_orig[0]:.4f}, {focus_orig[1]:.4f}, {focus_orig[2]:.4f})')
print(f'焦点 (=-s_hat * 160.4) = ({-160.4136*s_hat[0]:.4f}, {-160.4136*s_hat[1]:.4f}, {-160.4136*s_hat[2]:.4f})  [验证]')

# ---- 新节点位置 (原系) ----
new_positions_rot = (r_i - delta_all)[:, None] * n_hat_rot  # 与 P_rot 同尺度
new_positions_orig = new_positions_rot @ R  # 反向旋转
# 但更直接: new_orig = (r_i - delta) * (P/|P|)
new_positions_direct = (r_i - delta_all)[:, None] * n_hat
# 二者应等价 (径向缩放)
diff = np.linalg.norm(new_positions_orig - new_positions_direct)
print(f'两种新位置计算方式差 (应≈0): {diff:.3e}')

# 用直接法
new_positions = new_positions_direct

# ---- 边长变化 ----
name_to_new = {names[i]: new_positions[i] for i in range(len(names))}
inside_set = set(names[i] for i in range(len(names)) if inside[i])
rel_in = []
for a, b in edges:
    if a in inside_set and b in inside_set:
        L0 = np.linalg.norm(nodes[a] - nodes[b])
        L1 = np.linalg.norm(name_to_new[a] - name_to_new[b])
        rel_in.append(abs(L1 - L0) / L0)
rel_in = np.array(rel_in)
print(f'\n主索边长变化 (口径内): mean={rel_in.mean()*100:.4f}%  max={rel_in.max()*100:.4f}%')
print(f'超 0.07% 边数 = {(rel_in > CABLE_TOL).sum()} / {len(rel_in)}')

# ---- 促动器伸缩量 = δ (正=向球心方向) ----
# 假设"节点沿径向移动 δ, 促动器顶端亦沿径向 (=节点径向方向) 移动 δ"
delta_act = delta_all  # 与问题定义一致

# ---- 保存 result.xlsx ----
import openpyxl
from openpyxl.utils import get_column_letter
wb = openpyxl.load_workbook('/Users/wu/Desktop/mathhackathon/cumcm2021/cumcm2021a/附件4.xlsx')

ws1 = wb['理想抛物面顶点坐标']
ws1.cell(row=2, column=1, value=round(float(vertex_orig[0]), 4))
ws1.cell(row=2, column=2, value=round(float(vertex_orig[1]), 4))
ws1.cell(row=2, column=3, value=round(float(vertex_orig[2]), 4))

ws2 = wb['调整后主索节点编号及坐标']
row = 2
for i, n in enumerate(names):
    if inside[i]:
        ws2.cell(row=row, column=1, value=n)
        ws2.cell(row=row, column=2, value=round(float(new_positions[i][0]), 4))
        ws2.cell(row=row, column=3, value=round(float(new_positions[i][1]), 4))
        ws2.cell(row=row, column=4, value=round(float(new_positions[i][2]), 4))
        row += 1

ws3 = wb['促动器顶端伸缩量']
row = 2
for i, n in enumerate(names):
    if inside[i]:
        ws3.cell(row=row, column=1, value=n)
        ws3.cell(row=row, column=2, value=round(float(delta_act[i]), 4))
        row += 1

out_path = '/Users/wu/Desktop/mathhackathon/cumcm2021/cumcm2021a/results/result.xlsx'
wb.save(out_path)
print(f'\n已保存 {out_path}')

# ---- JSON summary ----
import json
sol2 = {
    'alpha_deg': ALPHA, 'beta_deg': BETA,
    's_hat': s_hat.tolist(),
    'zv_in_S_frame': zv_opt,
    'vertex_orig': vertex_orig.tolist(),
    'focus_orig': focus_orig.tolist(),
    'f_paraboloid': f_opt,
    'n_actuated': int(inside.sum()),
    'max_abs_delta': float(np.max(np.abs(delta_all[inside]))),
    'rms_delta': float(np.sqrt(np.mean(delta_all[inside]**2))),
    'edge_rel_max': float(rel_in.max()),
    'edge_rel_mean': float(rel_in.mean()),
    'edge_over_frac': float((rel_in > CABLE_TOL).mean()),
}
with open('/Users/wu/Desktop/mathhackathon/cumcm2021/cumcm2021a/results/problem2_solution.json', 'w') as f:
    json.dump(sol2, f, indent=2, ensure_ascii=False)
print('已保存 results/problem2_solution.json')

# ---- 存储 new_positions & delta for problem 3 ----
np.savez('/Users/wu/Desktop/mathhackathon/cumcm2021/cumcm2021a/results/problem2_state.npz',
         names=np.array(names),
         P0=P, new_positions=new_positions,
         delta=delta_all, inside=inside,
         s_hat=s_hat, vertex_orig=vertex_orig, focus_orig=focus_orig,
         f_paraboloid=f_opt, R_matrix=R)
print('已保存 problem2_state.npz')
