# Caliper Herdr UI

**Native GPUI visualization cockpit for [Caliper](https://github.com/kovarit/caliper) & Herdr (`herdr-app` + `hc`).**  
面向 **Caliper 多模型工程协作套件** 与 **Herdr** 的原生 GPU 可视化工作台（零 WebView、热重载、中英双语切换、跟随全局字号）。

---

## 核心特性 (Features)

- **竖向信号流协作时间轴 (`caliper-deck` · Pipeline)**：
  - 5 阶段不断裂竖向信号流总线（运行中双光束流动 + 旋转环 + 左侧 3px 呼吸微光边）；
  - 实时挂载子代理卡片（原生 Antigravity / Codex / Claude / Grok 图标、耗时、白名单），支持一键 `窥屏` / `分屏` / `简报` / `中断` / `清理` 与 `Arena 双窗对比`；
  - 每个阶段模板按钮可直接点击浮窗预览真实 `.md` 模板文件；
  - 底部**图形化执行时间线**：12 格 Statuspage 脉冲状态条 + 微型泳道耗时条（自动持久化至 `localStorage`）。
- **客观门禁 & 风险隔离护栏 (`caliper-deck` · Gates)**：
  - 自动解析当前仓库 `AGENTS.md` 中的客观验收命令，一键 `全部实跑` 并展示三色**门禁健康进度条**、原始 `EXIT 0 / EXIT N`、耗时与报错摘录；
  - 纯 Caliper 风险护栏：仅高亮命中 `AGENTS.md` 高危路径（`高危`）、超出白名单（`越界`）及需 `git add -N` 的未跟踪新文件（不重复 Herdr 原生 `Changes`）。
- **图形化交接工作台 (`caliper-deck` · Handoff)**：
  - 2×2 图标现场概览卡 + 门禁健康条 + 可折叠 15 行双语原始快照 + `.git/caliper-briefs/` 近期落盘简报点击预览 + 一键复制快照 & 开新 Tab 接棒。
- **底部 32px 原生对齐状态条 (`caliper-status`) & 终端 `file:line` 浮窗预览 (`caliper-links`)**。
- **中英文实时一键切换** + **全局 `ui_font_size` 等比同步** + **按项目自定义流水线**（`.caliper/pipeline.json`）。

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

## 按项目自定义流水线 (Per-Project Custom Pipeline)

默认所有仓库开箱即用 Caliper 5 阶段通用流水线（`调研 → 挑刺 → 施工 → 审查 → 门禁`）。  
如需为特定仓库（例如嵌入式 Keil/J-Link 或前后端 Web 仓库）定制专属阶段，只需在项目根目录创建 `.caliper/pipeline.json`，在 Herdr 左侧切换 Space 时会自动热切换：

- 嵌入式示例：[examples/pipeline.embedded.json](examples/pipeline.embedded.json)
- Web / 后端示例：[examples/pipeline.webapp.json](examples/pipeline.webapp.json)

---

## 目录结构 (Repository Layout)

```text
caliper-herdr-ui/
├── layouts/
│   └── caliper.json             # 专属工作台布局（Settings > Look 支持宽度/状态栏/信号流动效开关）
├── mods/
│   ├── caliper-deck/            # 核心右侧战情面板（流水线 / 门禁 / 交接）
│   ├── caliper-status/          # 底部 32px 原生对齐状态条
│   └── caliper-links/           # 终端 file:line 与简报浮窗预览
├── examples/
│   ├── pipeline.embedded.json   # 嵌入式项目自定义流水线示例
│   └── pipeline.webapp.json     # Web/后端项目自定义流水线示例
├── install.ps1                  # Windows 安装/卸载脚本
├── install.sh                   # macOS/Linux 安装/卸载脚本
└── LICENSE                      # MIT
```

## License

MIT
