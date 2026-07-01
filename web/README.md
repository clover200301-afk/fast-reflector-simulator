# FAST 主动反射面 · 交互仿真前端

论文 2021 CUMCM A 题的浏览器实时演示。让普通用户在浏览器里调整方位角 α、仰角 β，实时观察反射面调节、光线追踪与馈源舱接收比。

![Demo](screenshots/demo.png)

## 快速启动

```bash
# 首次: 生成数据包 (只需一次, 除非 附件*.csv 有更新)
python3 code/build_web_data.py

# 启动 Web 服务器
cd web
python3 -m http.server 8123

# 浏览器访问 http://localhost:8123
```

## 功能亮点

- **实时抛物面求解**: JavaScript 里现场做黄金分割一维搜索, 结果与论文离线 Python 结果精度 <5×10⁻⁷ m
- **3D 反射面网**: 6525 根主索按 δ 大小上色 (蓝=向球心收缩, 红=远离), 4300 块反射面板按是否命中焦盘上色
- **光线追踪**: 从 300 m 口径均匀采样入射平行光, Möller-Trumbore 求交面板, 反射到焦盘, 实时统计接收比 η
- **一键对比**: 「基准球面」vs「工作抛物面」的接收比实时对照
- **导出**: 下载当前 α, β 对应的 result.csv (692 个受控节点的 δ + 新坐标)

## 目录

```
web/
├── index.html            # 单页布局
├── style.css             # 深色宇宙主题
├── data/
│   └── fast_data.json    # 由 build_web_data.py 生成 (~340 KB)
└── js/
    ├── main.js           # 入口
    ├── scene.js          # Three.js 场景 (相机、灯光、星空)
    ├── reflector.js      # 反射面 / 主索 / 口径 / 馈源舱 / 光线渲染
    ├── physics.js        # 抛物面求解 + 光线追踪
    └── ui.js             # 控件与指标
```

## 与论文的对应关系

| 论文  | 代码 |
|---   |---   |
| 问题 1 一维搜索 z_v | `physics.js` 里 `computeState` + `goldSearch` |
| 问题 2 罗德里格斯旋转 | `physics.js` 里 `rotationAxisToZ` |
| 问题 3 蒙特卡罗光线追踪 | `physics.js` 里 `traceRays` |
| 附件 4 result.xlsx | 「下载 result.csv」按钮 |

## 回归精度

前端一次点击「问题 2」预设后, 顶部指标应显示:

- 顶点 `(-49.392, -36.943, -294.447)` m
- 焦距 `140.424` m
- 参与节点 `692`
- |δ|max = `0.4501` m
- η_working ≈ 1.2%, η_baseline ≈ 0.9%

以上均与 `results/problem2_solution.json` 完全一致。
