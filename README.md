# Youniverse

> **Your mind. Your universe.**  
> 你的每一个念头，都有自己的引力。

**Youniverse** 是一款基于 **React + TypeScript + Three.js** 构建的沉浸式三维粒子空间任务与联想辅助 Web 应用。  
不同于传统以时间线和清单组织的待办工具，Youniverse 以「宇宙情境」唤起记忆，以三维粒子天体表达注意力的转移，围绕 **Recall（回忆）· Associate（联想）· Capture（捕获）· Connect（关联）** 构建个人思维空间。

- **在线体验（GitHub Pages）**：<https://luzhile.github.io/Youniverse/>
- **仓库地址**：<https://github.com/Luzhile/Youniverse>

---

## 核心特性

### 1. 宇宙世界观与天体实体
- **行星（Planet）**：代表具体或抽象的生活/工作情境（如宿舍、学习、项目、关系等），支持自定义配色、粒子数量、密度、自转、轴倾角与光环参数（内置天体工坊实时预览）。
- **四类卫星（Satellite）**：
  - **普通卫星**：单一待办事项，飞船接近着陆后可查看并完成归档。
  - **周期卫星**：重复任务（固定周期或完成后重新计时），支持休眠、跳过与下一周期自动激活。
  - **复合卫星**：包含有序子步骤的多环天体，支持逐环推进与进度保存。
  - **潜在卫星**：低密度粒子云形态的联想线索，确认后凝聚为正式任务，拒绝则消散。
- **彗星（Comet）**：随时随地快速记录未归属念头，拖入目标行星引力捕获区即可转化为卫星。
- **空间站（Space Station）**：提供全局扫描（到期周期、长期未访问、待关注事项）与临时注意力调度视图。
- **黑洞（Black Hole）**：用于搁置暂不处理的任务，支持随时查看、恢复归属或彻底移除。
- **航线（Route）**：串联多个行星或卫星的有序访问路径，按需引导专注切换。

### 2. 粒子物理与沉浸式交互
- 基于 `Three.js` 自定义着色器（`ShaderMaterial`）与 `Points` 点云渲染，贯彻 **Physics-driven Particle Minimalism**（深空负空间、低饱和星光与克制辉光）。
- 内置自动导航飞船与阻尼平滑相机系统，支持行星伴飞、卫星着陆、空间站对接等状态过渡，并可随时跳过动画或使用搜索面板直达目标。
- 集成程序化空间音效（`fuiAudio`）与上下文引导系统。

### 3. 纯本地持久化与数据安全
- 使用 **IndexedDB（Dexie）** 作为本地持久化主库，配合 **Zustand** 管理内存状态，无需注册账号或连接后端即可使用。
- 支持完整的 **JSON 备份导出与校验导入**，便于本地迁移与存档。

---

## 技术栈

| 领域 | 技术选型 |
| --- | --- |
| 前端框架 | React 19, TypeScript 5.7 |
| 3D 渲染与物理 | Three.js 0.172, 自定义 GLSL Shader |
| 状态管理 | Zustand 5 |
| 本地数据库 | Dexie 4 (IndexedDB) |
| 图标与样式 | Lucide React, CSS |
| 构建与测试 | Vite 6, Vitest 5 |

---

## 快速开始

### 环境要求
- Node.js 20+（推荐 22）
- npm

### 本地运行

```bash
# 1. 克隆仓库
git clone https://github.com/Luzhile/Youniverse.git
cd Youniverse

# 2. 安装依赖
npm install

# 3. 启动开发服务器
npm run dev
```

启动后访问终端输出的地址（默认 `http://localhost:5173`）。

### 实验室调试入口
开发或预览时，可通过 URL 查询参数进入独立组件实验室：
- `?lab=1` — 粒子天体实验室（`ParticleLab`）
- `?shiplab=1` — 飞船实验室（`ShipLab`）
- `?stationlab=1` — 空间站实验室（`StationLab`）
- `?uilab=1` — HUD 与界面组件实验室（`UILab`）

---

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动 Vite 本地开发服务器 |
| `npm run build` | 执行 TypeScript 校验并构建生产产物至 `dist/` |
| `npm run build:single` | 打包为可离线双击打开的单文件 `Youniverse.html` |
| `npm run preview` | 本地预览 `dist/` 生产构建结果 |
| `npm run typecheck` | 运行 `tsc --noEmit` 类型检查 |
| `npm test` | 运行 Vitest 单元测试 |

---

## 项目结构

```text
Youniverse/
├── .github/workflows/
│   └── deploy.yml              # GitHub Actions 自动测试、构建与 Pages 部署
├── docs/                       # 产品文档与参考资料
│   ├── references/             # UI / Tutorial 设计参考文件
│   ├── Youniverse_PRD_V1.0.md  # 产品需求文档 V1.0
│   └── Youniverse_文案审校表.md # 界面文案审校记录
├── public/
│   └── youniverse-c2b.svg      # 品牌 Logo
├── scripts/
│   └── build-singlefile.mjs    # 离线单文件 HTML 构建脚本
├── src/
│   ├── ai/                     # AI 提供者接口与启发式联想实现
│   ├── core/                   # 核心引擎（Three.js 场景、相机、导航、粒子、物理、音效）
│   ├── data/                   # Dexie 数据库模型、仓储、预设与备份导入导出
│   ├── features/               # 业务规则（周期计算、空间站扫描）与单元测试
│   ├── lab/                    # 粒子 / 飞船 / 空间站实验室
│   ├── store/                  # Zustand 全局状态管理
│   ├── ui/                     # HUD、重力罗盘、任务编辑器、备份与引导弹窗
│   ├── uilab/                  # UI 组件实验室
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 部署与后续更新

本项目已内置 GitHub Actions 工作流（[.github/workflows/deploy.yml](.github/workflows/deploy.yml)）：

1. 在 GitHub 仓库的 **Settings → Pages** 中，将 **Source** 设置为 **GitHub Actions**。
2. 本地修改完成后，只需推送到 `main` 分支：
   ```bash
   git add .
   git commit -m "你的更新说明"
   git push
   ```
3. GitHub Actions 会自动运行 `npm run typecheck`、`npm test`、`npm run build`，并将 `dist/` 部署至 GitHub Pages。
