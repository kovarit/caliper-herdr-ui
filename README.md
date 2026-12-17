# Caliper Herdr UI (Caliper Studio)

**Native GPUI precision instrument cockpit & Studio Grid layout for [Caliper](https://github.com/kovarit/caliper) & Herdr (`herdr-app` + `hc`).**  
面向 **Caliper 多模型工程协作套件** 与 **Herdr** 的原生 GPU 精密仪表工作台（顶部游标卡尺刻度条 + 交互式控制台 + 多终端平铺网格 + 跟随全局字号 + 中英双语切换）。

---

## 核心设计 (Design & Features)

### 1. 顶部精密游标卡尺栏 (`mods/caliper-bar/`)
- **精密游标刻度尺**：真实毫米刻度轨 + 平滑滑移的发光游标（`.transition("left")`），实时跟踪默认 5 步或当前项目的 `.caliper/pipeline.json` 自定义阶段；
- **硬件级门禁 LED 灯带**：一颗圆灯对应 `AGENTS.md` 里的一项客观门禁（绿=通过 / 红=失败 / 琥珀呼吸=运行中 / 暗=未验），点击即全量实跑；
- **三态 Studio 视角一键切换**：
  - **`专注 (Focus)`**：收起右侧控制台，全屏沉浸写代码，顶部保留卡尺刻度与门禁灯；
  - **`控制台 (Cockpit)`**：展开右侧精密任务控制台；
  - **`网格 (Grid)`**：一键将所有活跃子窗平铺到主控右侧分屏实时盯屏。

### 2. 右侧精密任务控制台 (`mods/caliper-deck/`)
- **任务契约仪 / 仓库装配 LED**：
  - 若当前仓库存在运行态契约 `<git-dir>/caliper-run.json`，实时呈现任务目标、Playbook 类型、**P0 / P1 大号仪表计数**与锁定白名单；
  - 空闲时展示 `AGENTS.md` 与 `.caliper/pipeline.json` 装配状态灯，支持一键 **`+ 生成 pipeline.json`**。
- **交互式快捷派单台**：内置原生 GPUI 输入框 + 4 个带模型图标的角色按钮（`调研 / 挑刺 / 施工 / 审查`），输入简述点击即可直接通过 `hc` 拉起子窗并自动打标（**右键点击角色按钮**可浮窗预览对应模板 `.md`）。
- **活子窗矩阵 & 平铺控制**：显示真实模型图标（Codex / Antigravity / Claude / Grok）、耗时、白名单及一键 `窥屏 / 分屏 / 简报 / 中断 / 清理`，支持一键 `平铺网格` / `收起分屏`。
- **门禁灯阵 & 智能风险护栏**：三色健康进度条 + 单项实跑与报错展开；护栏在干净时自动收折为单行绿盾，仅在命中 `高危` / `越界` / `未跟踪新文件`（支持一键 `git add -N`）时展开警示。
- **图形化交接页**：2×2 图标现场概览 + `.git/caliper-briefs/` 简报点击预览 + 一键复制 15 行双语快照 & 开新 Tab 接棒。

### 3. 终端 `file:line` 浮窗预览 (`mods/caliper-links/`)
在终端输出中按住 `Ctrl+Click`（macOS `Cmd+Click`）代码路径（支持 `:行号` / `#L12`）或落盘简报路径，直接弹出可拖拽浮窗高亮定位行。

---

## 一行安装 (Quick Install)

### Windows (PowerShell)
```powershell
irm https://raw.githubusercontent.com/kovarit/caliper-herdr-ui/main/install.ps1 | iex
herdr-app do layout.switch --name caliper
```

### macOS / Linux
```bash
curl -fsSL https://raw.githubusercontent.com/kovarit/caliper-herdr-ui/main/install.sh | bash
herdr-app do layout.switch --name caliper
```

### 干净卸载 (Uninstall)
```powershell
# Windows
.\install.ps1 -Uninstall
```
```bash
# macOS / Linux
./install.sh --uninstall
```

---

## 与 Caliper 套件双向联动 (Producer ↔ Consumer)

1. **按项目自定义流水线 (`.caliper/pipeline.json`)**：
   - 在项目根目录放置 `.caliper/pipeline.json`（或点击控制台 **`+ 生成 pipeline.json`**），在 Herdr 左侧切换不同 Space 时，顶部游标刻度会自动热切换为该项目的专属阶段。
   - 参考示例：[examples/pipeline.embedded.json](examples/pipeline.embedded.json) · [examples/pipeline.webapp.json](examples/pipeline.webapp.json)
2. **实时任务契约 (`<git-dir>/caliper-run.json`)**：
   - 主控开工后写入 `<git-dir>/caliper-run.json`（不污染 Git 工作区），控制台自动切出任务目标、P0/P1 计数与白名单芯片：
   ```json
   {
     "goal": "Implement timeout retry for module A",
     "playbook": "0->1 Feature",
     "stage": "impl",
     "p0": 0,
     "p1": 1,
     "whitelist": ["src/module_a.c", "tests/test_module_a.c"],
     "metric": { "name": "Latency", "value": "12ms -> 4ms" }
   }
   ```

## License

MIT
