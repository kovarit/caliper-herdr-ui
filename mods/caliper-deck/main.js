// Caliper Mission Cockpit — Precision Instrument Panel for Herdr (Direction A + B).
// Modules: Task Contract (<git-dir>/caliper-run.json + repo readiness LEDs), Interactive Quick Dispatch (hc run),
// Live Worker Matrix + Studio Grid tiling, Hardware LED Gate Matrix & Smart Risk Guard, Graphical Handoff.

import { View, div, svg, image, PathBuilder, Background } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import {
  spaces, panes, terminals, focused, home, settings,
  theme, run, hc, exec, readTextFile, writeTextFile, watchFolder,
  shared, setShared, notify, playSound, openOverlay,
  window as appWindow, checking, nextCommand, layoutOptions,
} from "herdr";

const CHROME_ICON = (name) => `mods/workspace-chrome/${name}.svg`;
const SLIDE_MOTION = { duration: 240, easing: "ease-out" };

// Pre-built immutable GPU vector paths for Top-Down DAG S-curves, Hero Ring Gauge, and Blueprint connector
const PATH_RECT = PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
// Percentage-based exact 48-segment trigonometric ring arc (100% mathematically circular at ANY DPI/zoom!)
function buildRingArc(fraction) {
  const f = Math.max(0.02, Math.min(1, Number(fraction) || 0));
  const steps = Math.max(4, Math.round(48 * f));
  const r = 41; // 41% radius centered at (50%, 50%) -> leaves clean stroke margin inside 100% box
  const pb = PathBuilder.stroke(3.5);
  for (let i = 0; i <= steps; i++) {
    const theta = (i / 48) * Math.PI * 2;
    const x = `${(50 + r * Math.sin(theta)).toFixed(2)}%`;
    const y = `${(50 - r * Math.cos(theta)).toFixed(2)}%`;
    if (i === 0) pb.move_to(x, y);
    else pb.line_to(x, y);
  }
  return pb.build();
}
const PATH_RING_FULL = buildRingArc(1);
const DAG_PATHS = {
  // 1 -> 1 centered vertical conduit
  c11: PathBuilder.stroke(2).move_to("50%", "0%").line_to("50%", "100%").build(),
  g11: PathBuilder.stroke(7).move_to("50%", "0%").line_to("50%", "100%").build(),
  // 1 -> 2 symmetric cubic Bezier S-curve fan-out (50% -> 24.5% & 75.5%)
  c12L: PathBuilder.stroke(2).move_to("50%", "0%").cubic_bezier_to("24.5%", "100%", "50%", "58%", "24.5%", "42%").build(),
  g12L: PathBuilder.stroke(7).move_to("50%", "0%").cubic_bezier_to("24.5%", "100%", "50%", "58%", "24.5%", "42%").build(),
  c12R: PathBuilder.stroke(2).move_to("50%", "0%").cubic_bezier_to("75.5%", "100%", "50%", "58%", "75.5%", "42%").build(),
  g12R: PathBuilder.stroke(7).move_to("50%", "0%").cubic_bezier_to("75.5%", "100%", "50%", "58%", "75.5%", "42%").build(),
  // 2 -> 1 symmetric cubic Bezier S-curve fan-in (24.5% & 75.5% -> 50%)
  c21L: PathBuilder.stroke(2).move_to("24.5%", "0%").cubic_bezier_to("50%", "100%", "24.5%", "58%", "50%", "42%").build(),
  g21L: PathBuilder.stroke(7).move_to("24.5%", "0%").cubic_bezier_to("50%", "100%", "24.5%", "58%", "50%", "42%").build(),
  c21R: PathBuilder.stroke(2).move_to("75.5%", "0%").cubic_bezier_to("50%", "100%", "75.5%", "58%", "50%", "42%").build(),
  g21R: PathBuilder.stroke(7).move_to("75.5%", "0%").cubic_bezier_to("50%", "100%", "75.5%", "58%", "50%", "42%").build(),
  // 2 -> 2 dual parallel conduits
  c22L: PathBuilder.stroke(2).move_to("24.5%", "0%").line_to("24.5%", "100%").build(),
  g22L: PathBuilder.stroke(7).move_to("24.5%", "0%").line_to("24.5%", "100%").build(),
  c22R: PathBuilder.stroke(2).move_to("75.5%", "0%").line_to("75.5%", "100%").build(),
  g22R: PathBuilder.stroke(7).move_to("75.5%", "0%").line_to("75.5%", "100%").build(),
};

const pathLayer = (path, bg) => globalThis.window.paint_path(path, bg).absolute().top(0).left(0).size_full();
// Native rounded card atmospheric tint + centered top-edge specular light catch (100% clipped to rounded corners, zero square bleed!)
function cardTint(col, alphaHex = "10", radius = 12) {
  return div()
    .absolute()
    .inset_0()
    .rounded(radius)
    .bg(alpha(col, alphaHex))
    .child(div().absolute().top(0).left("15%").right("15%").h(1).bg(alpha(col, "55")));
}

// True chromatic palette from active Herdr theme (avoids dull monochrome slate-blue mud)
function pal(t) {
  return {
    green: t.ansi2 || t.done,
    amber: t.working || t.ansi3 || t.accent,
    cyan: t.ansi6 || t.accent,
    violet: t.ansi5 || t.accent,
    red: t.blocked || t.ansi1,
  };
}

function alpha(hex, aa) {
  if (typeof hex !== "string" || !hex.startsWith("#")) return hex;
  if (hex.length === 7) return `${hex}${aa}`;
  if (hex.length === 9) return `${hex.slice(0, 7)}${aa}`;
  return hex;
}

let _frameLang = "zh";

function refreshFrameCache() {
  _frameLang = shared("caliper.lang") === "en" ? "en" : "zh";
}

function uiIcon(name, size, color) {
  return svg(CHROME_ICON(name)).size(size).flex_none().text_color(color);
}

function renderProgramIcon(program, tplFallback, size, color) {
  if (program?.icon) {
    return program.tint
      ? svg(program.icon).size(size).flex_none().text_color(color)
      : image(program.icon).w(size).h(size).flex_none();
  }
  const src = String(tplFallback || "").toLowerCase();
  let path = "icons/agent.svg";
  let monochrome = true;
  if (src.includes("codex")) { path = "icons/codex.svg"; monochrome = false; }
  else if (src.includes("claude")) { path = "icons/claude.svg"; monochrome = false; }
  else if (src.includes("grok")) { path = "icons/grok.svg"; monochrome = false; }
  else if (src.includes("agy") || src.includes("antigravity")) { path = "icons/antigravity.svg"; monochrome = true; }
  else if (src.includes("gemini")) { path = "icons/gemini.svg"; monochrome = false; }
  return monochrome
    ? svg(path).size(size).flex_none().text_color(color)
    : image(path).w(size).h(size).flex_none();
}

const DEFAULT_STAGES = [
  { id: "search", icon: "search",       tpl: "codex-search", tier: "low",    title: { zh: "调研", en: "Recon" } },
  { id: "arch",   icon: "layers",       tpl: "codex-arch",   tier: "high",   title: { zh: "挑刺", en: "Arch" } },
  { id: "impl",   icon: "terminal",     tpl: "codex-impl",   tier: "medium", title: { zh: "施工", en: "Impl" } },
  { id: "review", icon: "git-compare",  tpl: "codex-review", tier: "medium", title: { zh: "审查", en: "Review" } },
  { id: "gate",   icon: "circle-check", tpl: null,           tier: "verify", title: { zh: "门禁", en: "Gate" } },
];

const LAUNCH_ROLES = [
  { id: "search", icon: "search",      tpl: "codex-search", tier: "low",    zh: "调研", en: "Search" },
  { id: "arch",   icon: "layers",      tpl: "codex-arch",   tier: "high",   zh: "挑刺", en: "Arch" },
  { id: "impl",   icon: "terminal",    tpl: "codex-impl",   tier: "medium", zh: "施工", en: "Impl" },
  { id: "review", icon: "git-compare", tpl: "codex-review", tier: "medium", zh: "审查", en: "Review" },
];

const I18N = {
  zh: {
    tabCockpit: "控制台",
    tabHandoff: "交接",
    contractTitle: "任务契约",
    readinessTitle: "仓库装配状态",
    agentsReady: "AGENTS.md",
    pipelineReady: "自定义流水线",
    defaultPipe: "默认 5 步",
    customPipe: "已加载",
    missing: "未配置",
    initPipeBtn: "生成 pipeline.json",
    whitelist: "白名单",
    dispatchTitle: "快捷派单",
    sendBtn: "派发",
    blueprintTitle: "待命协作流水线",
    blueprintHint: "点选阶段切换派发角色",
    guardTileTitle: "护栏状态",
    guardSafe: "安全无风险",
    pipeTileTitle: "流水线",
    starterTitle: "快捷开干",
    starter1: "深度调研当前仓库结构与入口",
    starter2: "净室审查当前未提交变更 (P0/P1)",
    starter3: "现场实跑全部客观门禁验收",
    modeLead: "→ 主控",
    modeDirect: "旁路",
    dispatchPlaceholderLead: "输入任务指令，按回车或点派发...",
    dispatchPlaceholderDirect: "旁路快查（完成后自动回传主控）...",
    dispatchEmptyHint: "请先输入任务简述再派发",
    noLeadHint: "当前标签页未检测到主控 Agent，请先启动主控或切到「旁路」模式",
    routedToLead: "已交主控编排",
    dispatchedTitle: "已旁路派发（含回传）",
    workersTitle: (n) => `活跃子窗 (${n})`,
    tileGrid: "平铺网格",
    parkAll: "收起分屏",
    idleWorkers: "当前无活跃子窗 · 可在上方直接派单",
    stuckWarn: "疑似卡在 idle (turn 0)，建议窥屏",
    nudge: "补回车",
    peek: "窥屏",
    split: "分屏",
    brief: "简报",
    stop: "中断",
    clean: "清理",
    gatesTitle: "门禁灯阵",
    runAll: "实跑门禁",
    running: "运行中...",
    unverified: "未验",
    run: "运行",
    noGates: "当前仓库 AGENTS.md 未配置客观门禁命令",
    riskClean: "护栏正常 · 无高危命中 / 无越界 / 无漏审新文件",
    untrackedWarn: (n) => `${n} 个未跟踪新文件需 git add -N 才能进入净室 diff`,
    highRisk: "高危",
    outScope: "越界",
    untrackedTag: "新建",
    riskSummary: (hr, oos, nt) => [hr > 0 ? `${hr} 高危` : "", oos > 0 ? `${oos} 越界` : "", nt > 0 ? `${nt} 新建` : ""].filter(Boolean).join(" · "),
    expand: "展开",
    collapse: "收起",
    coordinatorRoot: "主控调度",
    parallelCount: (n) => `${n} 并行`,
    stRunning: "运行中",
    stDone: "完成",
    stBlocked: "阻塞",
    liveSync: "实时同步",
    cleanDone: (n) => `清理 (${n})`,
    handoffSummaryTitle: "当前现场概览",
    handoffBranch: "分支",
    handoffDiff: "变更",
    handoffGate: "门禁",
    handoffChildren: "子窗",
    rawSnapshotShow: "展开原始交接文本",
    rawSnapshotHide: "收起原始交接文本",
    recentBriefsTitle: (n) => `近期落盘简报 (${n})`,
    noBriefs: "暂无落盘简报",
    refresh: "刷新",
    copy: "复制快照",
    copied: "已复制",
    openNewTab: "开新 Tab 接棒",
    updatedAt: (tm) => `更新于 ${tm}`,
    openedTab: "已打开新标签页",
    noCleanMsg: "当前没有可清理的已完工子窗。",
    cleanedTitle: "Caliper 已清理",
    cleanedBody: (n) => `已关闭并移除 ${n} 个已完工子窗。`,
    gatesAllPass: "Caliper 门禁全部通过",
    gatesSomeFail: (n) => `Caliper 门禁：${n} 项失败`,
    gatesSummary: (ok, total) => `${ok}/${total} 项门禁退出码为 0`,
    intentAddTitle: "已纳入意图跟踪",
    handoffReadyTitle: "交接标签页已就绪",
    handoffReadyBody: "已在当前仓库打开新标签页。",
    copiedTitle: "快照已复制",
    copiedBody: "可直接粘贴到新主控窗接续工作。",
    tplNotFound: (name) => `未找到模板文件：${name}.md`,
    pipeCreated: "已生成 .caliper/pipeline.json",
  },
  en: {
    tabCockpit: "Cockpit",
    tabHandoff: "Handoff",
    contractTitle: "TASK CONTRACT",
    readinessTitle: "REPO READINESS",
    agentsReady: "AGENTS.md",
    pipelineReady: "Custom Pipeline",
    defaultPipe: "Default 5-Step",
    customPipe: "Loaded",
    missing: "Missing",
    initPipeBtn: "Init pipeline.json",
    whitelist: "Whitelist",
    dispatchTitle: "QUICK DISPATCH",
    sendBtn: "Send",
    blueprintTitle: "STANDBY PIPELINE",
    blueprintHint: "Select stage for dispatch",
    guardTileTitle: "Guard",
    guardSafe: "All Clear",
    pipeTileTitle: "Pipeline",
    starterTitle: "QUICK STARTERS",
    starter1: "Inspect repository architecture & entrypoints",
    starter2: "Clean-room review uncommitted changes (P0/P1)",
    starter3: "Run all objective verification gates",
    modeLead: "-> Lead",
    modeDirect: "Bypass",
    dispatchPlaceholderLead: "Describe task, press Enter to send...",
    dispatchPlaceholderDirect: "Bypass task (auto-callbacks lead)...",
    dispatchEmptyHint: "Enter a task prompt first",
    noLeadHint: "No live coordinator agent in this tab; start one or switch to Bypass",
    routedToLead: "Routed to Coordinator",
    dispatchedTitle: "Bypass Spawned (with callback)",
    workersTitle: (n) => `LIVE WORKERS (${n})`,
    tileGrid: "Tile Grid",
    parkAll: "Park Splits",
    idleWorkers: "No active workers · dispatch from above",
    stuckWarn: "Possible [STUCK] at idle (turn 0) - peek",
    nudge: "Enter",
    peek: "Peek",
    split: "Split",
    brief: "Brief",
    stop: "Stop",
    clean: "Clean",
    gatesTitle: "GATE LED MATRIX",
    runAll: "Run Gates",
    running: "Running...",
    unverified: "Pending",
    run: "Run",
    noGates: "No objective gates parsed from AGENTS.md",
    riskClean: "Guard clear · no high-risk / out-of-scope / untracked hits",
    untrackedWarn: (n) => `${n} untracked file(s) need git add -N for clean-room diff`,
    highRisk: "HIGH-RISK",
    outScope: "OUT-SCOPE",
    untrackedTag: "NEW",
    riskSummary: (hr, oos, nt) => [hr > 0 ? `${hr} high-risk` : "", oos > 0 ? `${oos} out-scope` : "", nt > 0 ? `${nt} new` : ""].filter(Boolean).join(" · "),
    expand: "Show",
    collapse: "Hide",
    coordinatorRoot: "Coordinator",
    parallelCount: (n) => `${n} parallel`,
    stRunning: "RUN",
    stDone: "DONE",
    stBlocked: "BLOCKED",
    liveSync: "Live",
    cleanDone: (n) => `Clean (${n})`,
    handoffSummaryTitle: "LIVE CONTEXT",
    handoffBranch: "Branch",
    handoffDiff: "Dirty",
    handoffGate: "Gates",
    handoffChildren: "Workers",
    rawSnapshotShow: "Show Raw Snapshot Text",
    rawSnapshotHide: "Hide Raw Snapshot Text",
    recentBriefsTitle: (n) => `RECENT BRIEFS (${n})`,
    noBriefs: "No spilled briefs yet",
    refresh: "Refresh",
    copy: "Copy",
    copied: "Copied",
    openNewTab: "New Handoff Tab",
    updatedAt: (tm) => `Updated ${tm}`,
    openedTab: "Opened new tab",
    noCleanMsg: "No finished sub-agents to clean.",
    cleanedTitle: "Caliper Cleaned",
    cleanedBody: (n) => `Removed ${n} finished sub-agent(s).`,
    gatesAllPass: "All Caliper Gates PASSED",
    gatesSomeFail: (n) => `Caliper Gates: ${n} failed`,
    gatesSummary: (ok, total) => `${ok}/${total} gates exited 0`,
    intentAddTitle: "Intent-to-add applied",
    handoffReadyTitle: "Handoff Tab Ready",
    handoffReadyBody: "New tab opened in current repo.",
    copiedTitle: "Snapshot Copied",
    copiedBody: "Paste directly into a fresh coordinator tab.",
    tplNotFound: (name) => `Template not found: ${name}.md`,
    pipeCreated: "Created .caliper/pipeline.json",
  },
};

const GIT_READ = [
  "--no-optional-locks",
  "-c", "core.fsmonitor=false",
  "-c", "diff.autoRefreshIndex=false",
];

function currentLang() {
  return shared("caliper.lang") === "en" ? "en" : "zh";
}

function activeContext() {
  const space = spaces().find((s) => s.active) ?? null;
  const f = focused();
  const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
  const on = f?.pane === null
    ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null)
    : (space?.machine ?? null);
  const cwd = pane?.cwd || f?.cwd || space?.folder || "";
  return { space, focused: f, pane, cwd, on };
}

function inferRole(t, customStages = null) {
  const raw = String(t.labels?.["caliper.role"] || t.labels?.role || "").trim().toLowerCase();
  if (raw && Array.isArray(customStages)) {
    const customHit = customStages.find((st) => raw === st.id || raw.startsWith(`${st.id}-`) || raw.startsWith(`${st.id}_`));
    if (customHit) return customHit.id;
  }
  const src = raw || `${t.template || ""} ${t.name || ""}`.toLowerCase();
  if (/(^|[-_:\s])(search|recon|scan)\b/.test(src) || src.includes("search") || src.includes("recon")) return "search";
  if (/(^|[-_:\s])(arch|design|plan)\b/.test(src) || src.includes("arch")) return "arch";
  if (/(^|[-_:\s])(review|rev|audit)\b/.test(src) || src.includes("review") || src.includes("audit")) return "review";
  if (/(^|[-_:\s])(impl|build|fix|w\d[a-z]?)\b/.test(src) || src.includes("impl")) return "impl";
  if (/(^|[-_:\s])gate\b/.test(src)) return "gate";
  return raw ? (raw.split(/[-_:\s]/)[0] || raw) : "worker";
}

function formatWorkerStageChip(w, role, lang) {
  const zh = lang === "zh";
  const STAGE_NAMES = {
    search: zh ? "调研" : "Recon",
    arch: zh ? "挑刺" : "Arch",
    impl: zh ? "施工" : "Impl",
    review: zh ? "审查" : "Review",
    gate: zh ? "门禁" : "Gate",
    worker: zh ? "任务" : "Task",
  };
  const baseLabel = STAGE_NAMES[role] || role.toUpperCase();
  const rawLbl = String(w.labels?.["caliper.role"] || w.labels?.role || "").trim();
  const nameLower = String(w.name || "").trim().toLowerCase();
  // Avoid redundant duplication like `rev-drv [REV-DRV]`; only show wave suffix if it adds new info
  if (rawLbl && rawLbl.toLowerCase() !== nameLower && !nameLower.startsWith(rawLbl.toLowerCase())) {
    const suffix = rawLbl.replace(/^(impl|review|rev|search|recon|arch)[-_:\s]*/i, "").trim();
    if (suffix && !nameLower.includes(suffix.toLowerCase())) {
      return `${baseLabel} · ${suffix.toUpperCase()}`;
    }
  }
  return baseLabel;
}

function inferTier(t) {
  const lbl = t.labels?.["caliper.tier"];
  if (lbl) return String(lbl).toLowerCase();
  const src = `${t.template || ""} ${t.name || ""}`.toLowerCase();
  if (src.includes("high") || src.includes("arch")) return "high";
  if (src.includes("search") || src.includes("grok")) return "low";
  return "medium";
}

function parseWhitelist(t) {
  const raw = t.labels?.["caliper.whitelist"] || "";
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

function elapsedLabel(ms) {
  if (!ms || ms < 0) return "";
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  return `${Math.floor(min / 60)}h`;
}

function statusColor(status, t) {
  const p = pal(t);
  if (status === "working") return p.amber;
  if (status === "blocked" || status === "error") return p.red;
  if (status === "done") return p.green;
  return t.idle;
}

function roleColor(role, t) {
  const p = pal(t);
  if (role === "search") return p.cyan;
  if (role === "arch") return p.violet;
  if (role === "impl") return p.amber;
  if (role === "review") return p.green;
  return t.accent;
}

const PATTERN_REGEX_CACHE = new Map();

function matchPathPattern(filePath, pattern) {
  const norm = filePath.replace(/\\/g, "/").replace(/^\.\//, "");
  const pat = pattern.replace(/\\/g, "/").replace(/^\.\//, "").trim();
  if (!pat) return false;
  if (pat.endsWith("/*")) return norm.startsWith(pat.slice(0, -1));
  if (pat.endsWith("/")) return norm.startsWith(pat);
  if (pat.includes("*")) {
    let rx = PATTERN_REGEX_CACHE.get(pat);
    if (!rx) {
      const escaped = pat.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
      rx = new RegExp(`^${escaped}$`);
      PATTERN_REGEX_CACHE.set(pat, rx);
    }
    return rx.test(norm);
  }
  return norm === pat || norm.startsWith(`${pat}/`);
}

function parseAgentsMd(text) {
  const gates = [];
  const highRisk = [];
  if (!text) return { gates, highRisk };

  const NON_CMD_LABELS = /^(target\s*mcu|board|package|hardware\s*docs|docs\s*baseline|目标芯片|硬件文档|板卡)/i;
  const lines = text.split(/\r?\n/);
  let section = "";
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (/^#{1,3}\s+/.test(line)) {
      const lower = line.toLowerCase();
      if (lower.includes("gate") || lower.includes("verification") || lower.includes("门禁") || lower.includes("验收")) {
        section = "gates";
      } else if (lower.includes("high-risk") || lower.includes("高危")) {
        section = "highrisk";
      } else {
        section = "";
      }
      continue;
    }

    if (section === "gates" && line.startsWith("-")) {
      const m = line.match(/^-\s*([^:：`]+?)\s*[:：]\s*`([^`]+)`(.*)$/);
      if (m) {
        const label = m[1].replace(/\*\*/g, "").trim();
        const cmd = m[2].trim();
        const trailing = m[3] || "";
        // Skip multi-backtick prose descriptions (e.g. `powershell.exe -NoProfile` `Parser::ParseFile` on ...)
        // so we never execute a truncated command and falsely report EXIT 0.
        if (
          label &&
          cmd &&
          !NON_CMD_LABELS.test(label) &&
          !trailing.includes("`") &&
          !cmd.includes("Parser::ParseFile") &&
          !/^<[^>]+>$/.test(cmd)
        ) {
          gates.push({ id: `gate-${gates.length}`, label, cmd });
        }
      }
    } else if (section === "highrisk" && line.startsWith("-")) {
      const matches = [...line.matchAll(/`([^`]+)`/g)];
      for (const m of matches) {
        const p = m[1].trim();
        if (p && !p.includes(" ")) highRisk.push(p);
      }
    }
  }
  return { gates, highRisk };
}

function normalizeCustomStages(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || !item.id) continue;
    const titleObj = typeof item.title === "string" ? { zh: item.title, en: item.title } : { zh: item.title?.zh || item.id, en: item.title?.en || item.title?.zh || item.id };
    out.push({
      id: String(item.id).toLowerCase(),
      icon: item.icon || "terminal",
      tpl: item.tpl || null,
      tier: item.tier || "medium",
      title: titleObj,
    });
  }
  return out.length > 0 ? out : null;
}

const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function utf8ToBase64(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let cp = str.codePointAt(i);
    if (cp > 0xffff) i++;
    if (cp < 0x80) bytes.push(cp);
    else if (cp < 0x800) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64_CHARS[a >> 2] + B64_CHARS[((a & 3) << 4) | (b >> 4)];
    out += i + 1 < bytes.length ? B64_CHARS[((b & 15) << 2) | (c >> 6)] : "=";
    out += i + 2 < bytes.length ? B64_CHARS[c & 63] : "=";
  }
  return out;
}

function psPathPreamble(pathStr) {
  return `$p=[System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${utf8ToBase64(pathStr)}')); `;
}

async function ensureDir(dirPath, cwd) {
  const plat = appWindow()?.platform;
  if (plat === "windows") {
    await exec("powershell.exe", ["-NoProfile", "-Command", `${psPathPreamble(dirPath)}[System.IO.Directory]::CreateDirectory($p) | Out-Null`], { cwd });
  } else {
    await exec("mkdir", ["-p", "--", dirPath], { cwd });
  }
}

function splitCommand(cmdStr) {
  const parts = [];
  let cur = "";
  let quote = null;
  for (let i = 0; i < cmdStr.length; i++) {
    const ch = cmdStr[i];
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur) { parts.push(cur); cur = ""; }
    } else {
      cur += ch;
    }
  }
  if (cur) parts.push(cur);
  return parts;
}

export default class CaliperDeck extends View {
  init(_props, cx) {
    this.tab = "cockpit";
    this.handle = cx.focus_handle();
    this.dispatchMode = "lead"; // "lead" (default: route via coordinator) | "direct" (bypass + callback)
    this.selectedRole = "search";
    this.dispatchInput = InputState.new({ placeholder: I18N[currentLang()].dispatchPlaceholderLead });
    this.dispatchText = "";
    this.typing = false;
    this.dispatching = false;
    this.dispatchInput.on("change", (_e, cx) => {
      this.dispatchText = this.dispatchInput.value();
      cx.notify();
    });
    this.dispatchInput.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.dispatchInput.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
    this.dispatchInput.on("submit", (_e, cx) => {
      const roleSpec = LAUNCH_ROLES.find((r) => r.id === this.selectedRole) || LAUNCH_ROLES[0];
      this.quickSpawn(roleSpec, cx);
    });

    this.contextKey = "";
    this.repoGen = 0;
    this.gateGen = 0;
    this.gateRunSeq = 0;
    this.repoRoot = "";
    this.gitFiles = [];
    this.gitBranch = "";
    this.gitHead = "";
    this.gitDiffStat = "";
    this.hasAgentsMd = false;
    this.gates = [];
    this.highRiskPaths = [];
    this.customStages = null;
    this.runContract = null;
    this.gateResults = {};
    this.runningGates = false;
    this.expandedGate = null;
    this.riskExpanded = false;
    this.showRawSnapshot = false;
    this.handoffStatus = "";
    this.handoffFlash = "";
    this.recentBriefs = [];
    this.alerted = new Set();
    this.watch = null;
    this.barWidth = 330;
    this._lastSummaryJson = "";

    if (checking()) return;

    cx.spawn(async (cx) => {
      for (;;) {
        const cmd = await nextCommand();
        if (cmd === "focus") {
          this.handle.focus();
        } else if (cmd === "tab_pipeline") {
          this.tab = "cockpit";
          run("layout.select", { stack: "panel-body", child: "caliper" });
          run("layout.show", { id: "panel" });
        } else if (cmd === "run_gates") {
          this.tab = "cockpit";
          run("layout.select", { stack: "panel-body", child: "caliper" });
          run("layout.show", { id: "panel" });
          this.runAllGates(cx);
        } else if (cmd === "clean_done") {
          this.cleanDoneWorkers(cx);
        } else if (cmd === "handoff") {
          this.tab = "handoff";
          run("layout.select", { stack: "panel-body", child: "caliper" });
          run("layout.show", { id: "panel" });
          this.refreshHandoff(cx);
        } else if (cmd === "toggle_lang") {
          setShared("caliper.lang", currentLang() === "zh" ? "en" : "zh");
        }
        cx.notify();
      }
    });

    this.syncRepo(cx, true);
    let tickCount = 0;

    cx.timer.every(450, (cx) => {
      if (appWindow()?.visible === false) return;
      tickCount++;
      const { cwd, on } = activeContext();
      const nextKey = JSON.stringify([on ?? null, cwd]);
      if (cwd && nextKey !== this.contextKey) {
        this.syncRepo(cx, true);
        return;
      }
      if (tickCount % 7 === 0) {
        this.checkAlerts();
        this.publishSharedState();
        cx.notify();
      }
    });
  }

  async close() {
    this.stopWatch();
    try { this.dispatchInput?.release?.(); } catch {}
  }

  stopWatch() {
    this.watch?.pending?.cancel?.();
    this.watch = null;
  }

  startWatch(cwd, on, gen, cx) {
    if (on || !cwd) {
      this.stopWatch();
      return;
    }
    if (this.watch?.gen === gen) return;
    this.stopWatch();
    const state = { gen, cwd, pending: null };
    this.watch = state;
    cx.spawn(async (cx) => {
      while (this.watch === state) {
        const pending = watchFolder(cwd);
        state.pending = pending;
        const changed = await pending;
        if (this.watch !== state || this.repoGen !== gen || !changed?.length) break;
        if (appWindow()?.visible !== false) {
          const normChanged = changed.map((p) => String(p).replace(/\\/g, "/").toLowerCase());
          const normRoot = cwd.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
          const rootBatch = normChanged.some((p) => p.replace(/\/+$/, "") === normRoot);
          const touchedAgents = rootBatch || normChanged.some((p) => p.endsWith("/agents.md"));
          const touchedPipe = rootBatch || normChanged.some((p) => p.endsWith("/.caliper/pipeline.json") || p.endsWith("/.caliper"));
          await this.refreshGit(cwd, null, gen);
          if (touchedAgents) await this.refreshAgentsMd(cwd, null, gen);
          if (touchedPipe) await this.refreshCustomPipeline(cwd, null, gen);
          await this.refreshRunContract(cwd, null, gen);
          await this.refreshBriefs(cwd, null, gen);
          if (this.repoGen !== gen) break;
          this.publishSharedState();
          cx.notify();
          // Throttle watch loop during heavy compiler/build bursts (prevents CPU/render starvation)
          await cx.sleep(1200);
        }
      }
    });
  }

  syncRepo(cx, forceMeta) {
    const { cwd, on } = activeContext();
    if (!cwd) return;
    const runKey = JSON.stringify([on ?? null, cwd]);
    const changedRepo = runKey !== this.contextKey;
    this.contextKey = runKey;
    if (changedRepo) {
      this.repoGen++;
      this.gateGen++;
      this.repoRoot = "";
      this.gitFiles = [];
      this.gitBranch = "";
      this.gitHead = "";
      this.gitDiffStat = "";
      this.hasAgentsMd = false;
      this.gates = [];
      this.highRiskPaths = [];
      this.customStages = null;
      this.runContract = null;
      this.gateResults = {};
      this.runningGates = false;
      this.expandedGate = null;
      this.recentBriefs = [];
      this.startWatch(cwd, on, this.repoGen, cx);
    }
    const gen = this.repoGen;
    cx.spawn(async (cx) => {
      await this.refreshGit(cwd, on, gen);
      if (this.repoGen !== gen) return;
      if (forceMeta || changedRepo) {
        await this.refreshAgentsMd(cwd, on, gen);
        await this.refreshCustomPipeline(cwd, on, gen);
        await this.refreshRunContract(cwd, on, gen);
        await this.refreshBriefs(cwd, on, gen);
      }
      if (this.repoGen !== gen) return;
      this.publishSharedState();
      cx.notify();
    });
  }

  async resolveGitDir(cwd, on) {
    try {
      const gd = await exec("git", [...GIT_READ, "rev-parse", "--git-dir"], { cwd, on });
      if (gd.code !== 0) return null;
      const rawDir = gd.stdout.trim();
      const sep = cwd.includes("\\") ? "\\" : "/";
      return /^[A-Za-z]:[\\/]|^\//.test(rawDir) ? rawDir : `${cwd}${sep}${rawDir}`;
    } catch {
      return null;
    }
  }

  async refreshGit(cwd, on, gen) {
    try {
      const [st, br, hd, diff, top] = await Promise.all([
        exec("git", [...GIT_READ, "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"], { cwd, on }),
        exec("git", [...GIT_READ, "rev-parse", "--abbrev-ref", "HEAD"], { cwd, on }),
        exec("git", [...GIT_READ, "rev-parse", "--short", "HEAD"], { cwd, on }),
        exec("git", [...GIT_READ, "diff", "--shortstat"], { cwd, on }),
        exec("git", [...GIT_READ, "rev-parse", "--show-toplevel"], { cwd, on }),
      ]);
      if (this.repoGen !== gen) return;
      this.repoRoot = top.code === 0 ? top.stdout.trim() : cwd;
      if (st.code === 0) {
        this.gitFiles = st.stdout
          .split("\0")
          .filter((l) => l.length >= 4)
          .map((l) => ({
            xy: l.slice(0, 2),
            path: l.slice(3),
            untracked: l.startsWith("??"),
          }));
      } else {
        this.gitFiles = [];
      }
      this.gitBranch = br.code === 0 ? br.stdout.trim() : "";
      this.gitHead = hd.code === 0 ? hd.stdout.trim() : "";
      this.gitDiffStat = diff.code === 0 ? diff.stdout.trim() : "";
    } catch {
      if (this.repoGen === gen) this.gitFiles = [];
    }
  }

  async refreshAgentsMd(cwd, on, gen) {
    try {
      const base = this.repoRoot || cwd;
      const sep = base.includes("\\") ? "\\" : "/";
      const text = await readTextFile(`${base}${sep}AGENTS.md`, { on });
      if (this.repoGen !== gen) return;
      this.hasAgentsMd = text !== null;
      const parsed = parseAgentsMd(text);
      const prevSig = JSON.stringify(this.gates.map((g) => [g.label, g.cmd]));
      const nextSig = JSON.stringify(parsed.gates.map((g) => [g.label, g.cmd]));
      this.gates = parsed.gates;
      this.highRiskPaths = parsed.highRisk;
      if (prevSig !== nextSig) {
        this.gateGen++;
        this.gateResults = {};
        this.runningGates = false;
        this.expandedGate = null;
      }
    } catch {
      if (this.repoGen === gen) {
        this.hasAgentsMd = false;
        this.gates = [];
        this.highRiskPaths = [];
        this.gateGen++;
        this.gateResults = {};
        this.runningGates = false;
      }
    }
  }

  async refreshCustomPipeline(cwd, on, gen) {
    try {
      const base = this.repoRoot || cwd;
      const sep = base.includes("\\") ? "\\" : "/";
      const text = await readTextFile(`${base}${sep}.caliper${sep}pipeline.json`, { on });
      if (this.repoGen !== gen) return;
      if (!text) { this.customStages = null; return; }
      const parsed = JSON.parse(text);
      this.customStages = normalizeCustomStages(Array.isArray(parsed) ? parsed : parsed?.stages);
    } catch {
      if (this.repoGen === gen) this.customStages = null;
    }
  }

  async refreshRunContract(cwd, on, gen) {
    try {
      const gitDir = await this.resolveGitDir(cwd, on);
      if (this.repoGen !== gen) return;
      if (!gitDir) { this.runContract = null; return; }
      const sep = cwd.includes("\\") ? "\\" : "/";
      const text = await readTextFile(`${gitDir}${sep}caliper-run.json`, { on });
      if (this.repoGen !== gen) return;
      if (!text) { this.runContract = null; return; }
      const parsed = JSON.parse(text);
      this.runContract = parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      if (this.repoGen === gen) this.runContract = null;
    }
  }

  async refreshBriefs(cwd, on, gen) {
    try {
      const gitDir = await this.resolveGitDir(cwd, on);
      if (this.repoGen !== gen) return;
      if (!gitDir) { this.recentBriefs = []; return; }
      const sep = cwd.includes("\\") ? "\\" : "/";
      const briefDir = `${gitDir}${sep}caliper-briefs`;
      const plat = appWindow()?.platform;
      const res = plat === "windows" && !on
        ? await exec("powershell.exe", ["-NoProfile", "-Command", `${psPathPreamble(briefDir)}if (Test-Path -LiteralPath $p) { Get-ChildItem -LiteralPath $p -Filter '*.md' -File | Sort-Object LastWriteTime -Descending | Select-Object -First 6 -ExpandProperty FullName }`], { cwd, on })
        : await exec("sh", ["-c", 'ls -t -- "$1"/*.md 2>/dev/null | head -n 6', "_", briefDir], { cwd, on });
      if (this.repoGen !== gen) return;
      this.recentBriefs = res.code === 0 ? res.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : [];
    } catch {
      if (this.repoGen === gen) this.recentBriefs = [];
    }
  }

  getWorkspaceTerminals() {
    const all = terminals().filter((t) => t.state === "live");
    const byAddr = new Map(all.map((t) => [t.address, t]));
    const { space, focused: f } = activeContext();
    const spacePanes = panes().filter((p) => !space || space.tabs.some((tb) => tb.id === p.tab));
    const spaceTermIds = new Set(spacePanes.map((p) => p.terminal).filter(Boolean));

    const isSubWorker = (tm) => Boolean(tm && (tm.parent || tm.labels?.["caliper.role"] || tm.labels?.["caliper.lead"]));
    let lead = null;
    if (f?.terminal && byAddr.has(f.terminal)) {
      let cand = byAddr.get(f.terminal);
      if (isSubWorker(cand)) {
        const up = cand.parent || cand.labels?.["caliper.lead"];
        if (up && byAddr.has(up)) cand = byAddr.get(up);
      }
      if (cand && !isSubWorker(cand) && cand.program?.agent) lead = cand;
    }
    if (!lead) {
      const leadPane = spacePanes.find((p) => p.terminal && p.program?.agent && !isSubWorker(byAddr.get(p.terminal)));
      if (leadPane?.terminal) lead = byAddr.get(leadPane.terminal) || null;
    }
    const leadId = lead?.address || null;

    // Scope workers strictly to this space (children of space panes or tagged with this space's lead)
    const workers = all.filter((t) => {
      if (t.address === leadId) return false;
      if (t.parent && spaceTermIds.has(t.parent)) return true;
      if (t.labels?.["caliper.lead"] && spaceTermIds.has(t.labels["caliper.lead"])) return true;
      return false;
    });

    return { lead, workers, all, spacePanes };
  }

  computeStages(workers) {
    const defs = this.customStages || DEFAULT_STAGES;
    const working = workers.filter((w) => w.status === "working" || w.status === "blocked");
    let activeRole = "idle";
    if (working.length) {
      const roles = working.map((w) => inferRole(w, this.customStages));
      activeRole = defs.find((d) => roles.includes(d.id))?.id || roles[0];
    } else if (this.runningGates || Object.keys(this.gateResults).length > 0) {
      activeRole = "gate";
    } else if (this.runContract?.stage) {
      activeRole = String(this.runContract.stage).toLowerCase();
    }
    const curIdx = defs.findIndex((s) => s.id === activeRole);

    return defs.map((st, idx) => {
      if (st.id === "gate") {
        const currentResults = this.gates.map((g) => this.gateResults[g.id]).filter(Boolean);
        const fail = currentResults.some((r) => !r.running && r.code !== 0);
        const allPass = this.gates.length > 0 && this.gates.every((g) => {
          const r = this.gateResults[g.id];
          return r && !r.running && r.code === 0;
        });
        const anyRun = this.runningGates || currentResults.some((r) => r.running);
        const state = anyRun ? "working" : fail ? "blocked" : allPass ? "done" : "idle";
        return { ...st, state, count: this.gates.length };
      }
      const list = workers.filter((w) => inferRole(w, this.customStages) === st.id);
      const hasBlocked = list.some((w) => w.status === "blocked" || w.status === "error");
      const workingCnt = list.filter((w) => w.status === "working").length;
      const doneCnt = list.filter((w) => w.status === "done" || w.status === "idle").length;
      let state = "idle";
      if (hasBlocked) state = "blocked";
      else if (workingCnt > 0) state = "working";
      else if (list.length > 0 && doneCnt === list.length) state = "done";
      else if (curIdx > idx) state = "done";
      return { ...st, state, count: workingCnt > 0 ? workingCnt : list.length };
    });
  }

  publishSharedState() {
    const { workers } = this.getWorkspaceTerminals();
    const stages = this.computeStages(workers);
    const gateLeds = this.gates.map((g) => {
      const r = this.gateResults[g.id];
      if (!r) return "unver";
      if (r.running) return "run";
      return r.code === 0 ? "pass" : "fail";
    });
    const results = this.gates.map((g) => this.gateResults[g.id]).filter(Boolean);
    const nextSummary = {
      stages,
      custom: Boolean(this.customStages),
      gateLeds,
      gateTotal: this.gates.length,
      gatePassed: results.filter((r) => !r.running && r.code === 0).length,
      gateFailed: results.filter((r) => !r.running && r.code !== 0).length,
      working: workers.filter((w) => w.status === "working").length,
      blocked: workers.filter((w) => w.status === "blocked" || w.status === "error").length,
    };
    const sig = JSON.stringify(nextSummary);
    if (sig !== this._lastSummaryJson) {
      this._lastSummaryJson = sig;
      setShared("caliper.summary", nextSummary);
    }
  }

  checkAlerts() {
    const { workers } = this.getWorkspaceTerminals();
    const now = Date.now();
    for (const w of workers) {
      const role = inferRole(w).toUpperCase();
      const stuckIdle = w.status === "idle" && (w.turn === 0 || w.turn === undefined) && w.since && (now - w.since > 20000);
      if (w.status === "blocked" || w.status === "error" || stuckIdle) {
        const key = `blk:${w.address}:${w.status}`;
        if (!this.alerted.has(key)) {
          this.alerted.add(key);
          notify({
            title: `Caliper ${role} needs attention`,
            body: `${w.name || w.address} is ${stuckIdle ? "stuck at idle (turn 0)" : w.status}`,
            level: "warning",
            action: { name: "terminal.peek", args: { terminal: w.address } },
          });
          playSound("blocked");
        }
      }
    }
  }

  quickSpawn(roleSpec, cx, overridePrompt = null) {
    const lang = currentLang();
    const zh = lang === "zh";
    const s = I18N[lang];
    const prompt = (overridePrompt !== null ? String(overridePrompt) : (this.dispatchText || "")).trim();
    if (!prompt) {
      notify({ title: "Caliper", body: s.dispatchEmptyHint, level: "info" });
      return;
    }
    const { cwd, on } = activeContext();
    const { lead } = this.getWorkspaceTerminals();
    if (!cwd || this.dispatching) return;

    // Mode 1 (Default): Route structured Caliper directive into the active Coordinator conversation
    // Preserves full context, parent-child tree, whitelist contract, clean-room review & gates.
    if (this.dispatchMode === "lead") {
      if (!lead || lead.program?.shell) {
        notify({ title: "Caliper", body: s.noLeadHint, level: "warning" });
        return;
      }
      const DIRECTIVES = {
        search: zh ? `按 caliper 流程，用 codex-search 只读调研并回报：${prompt}` : `Using caliper, run read-only codex-search and report: ${prompt}`,
        arch:   zh ? `按 caliper 流程，用 codex-arch 对该方案做 3 问挑刺（先不改代码）：${prompt}` : `Using caliper, run codex-arch 3-question critique (no edits): ${prompt}`,
        impl:   zh ? `按 caliper 多模型流程（先定契约与白名单，再派 codex-impl 施工并走净室审查与门禁）：${prompt}` : `Using caliper workflow (freeze contract & whitelist, spawn codex-impl, clean-room review & gates): ${prompt}`,
        review: zh ? `按 caliper 净室审查流程（先核对 git status 与新文件 git add -N，再派审查窗仅报 P0/P1）：${prompt}` : `Using caliper clean-room review (check git status / git add -N, report P0/P1 only): ${prompt}`,
      };
      const directive = DIRECTIVES[roleSpec.id] || prompt;
      this.dispatching = true;
      cx.notify();
      cx.spawn(async (cx) => {
        try {
          const res = await hc(["send", lead.address, directive]);
          if (res.code === 0) {
            this.dispatchText = "";
            try { this.dispatchInput.set_value(""); } catch {}
            notify({ title: s.routedToLead, body: `${lead.program?.name || lead.address} · ${zh ? roleSpec.zh : roleSpec.en}`, level: "success" });
          } else {
            notify({ title: "hc send failed", body: (res.stderr || res.stdout || "").slice(0, 140), level: "error" });
          }
        } catch (err) {
          notify({ title: "Dispatch error", body: String(err), level: "error" });
        } finally {
          this.dispatching = false;
          cx.notify();
        }
      });
      return;
    }

    // Mode 2 (Bypass): Independent quick spawn with automatic callback to current coordinator
    this.dispatching = true;
    cx.notify();

    const parseJsonLine = (txt) => {
      const line = (txt || "").split(/\r?\n/).filter((l) => l.trim().startsWith("{")).pop();
      try { return line ? JSON.parse(line) : null; } catch { return null; }
    };
    const isIdleZero = (obj) => Boolean(obj && (obj.turn ?? 0) === 0 && obj.status?.state === "idle");
    const leadAddr = lead && !lead.program?.shell ? lead.address : null;

    cx.spawn(async (cx) => {
      try {
        const shortName = `${roleSpec.id}-${String(Date.now()).slice(-4)}`;
        const fullPrompt = leadAddr
          ? `${prompt}\n\nWhen finished, report concise findings back to coordinator ${leadAddr} using: hc send ${leadAddr} "<summary>"`
          : prompt;
        let effectivePrompt = fullPrompt;
        let spilledBrief = "";

        if (!on && (/[\r\n]/.test(fullPrompt) || fullPrompt.length > 300)) {
          try {
            const gitDir = await this.resolveGitDir(cwd, null);
            const sep = cwd.includes("\\") ? "\\" : "/";
            const bDir = gitDir ? `${gitDir}${sep}caliper-briefs` : `${cwd}${sep}.caliper`;
            await ensureDir(bDir, cwd);
            const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
            spilledBrief = `${bDir}${sep}brief-${shortName}-${stamp}.md`;
            await writeTextFile(spilledBrief, fullPrompt, null);
            effectivePrompt = `Read and strictly follow the full task brief at: ${spilledBrief}`;
          } catch {}
        }

        const runArgs = ["run", "--bg", "--name", shortName, "--cwd", cwd];
        if (on) runArgs.push("--on", on);
        runArgs.push(roleSpec.tpl, effectivePrompt);
        const res = await hc(runArgs);
        if (res.code !== 0) {
          notify({ title: "Spawn failed", body: (res.stderr || res.stdout || "").slice(0, 140), level: "error" });
          return;
        }

        const info = parseJsonLine(res.stdout);
        const addr = info?.address || shortName;
        const labelArgs = ["label", addr, `caliper.role=${roleSpec.id}`, `caliper.tier=${roleSpec.tier}`];
        if (leadAddr) labelArgs.push(`caliper.lead=${leadAddr}`);
        if (spilledBrief) labelArgs.push(`caliper.brief=${spilledBrief}`);
        await hc(labelArgs);

        this.dispatchText = "";
        try { this.dispatchInput.set_value(""); } catch {}
        this.publishSharedState();
        cx.notify();

        const isCodex = /^codex/i.test(roleSpec.tpl);
        let started = !(info?.first_message?.started === false || isIdleZero(info));
        if (isCodex) {
          started = false;
          for (const delay of [700, 1100, 1500]) {
            await cx.sleep(delay);
            const cur = parseJsonLine((await hc(["get", addr])).stdout);
            if (cur && !isIdleZero(cur) && cur.status?.state) { started = true; break; }
            if (cur?.status?.state === "idle") {
              await hc(["keys", addr, "enter"]);
              await cx.sleep(1200);
              const after = parseJsonLine((await hc(["get", addr])).stdout);
              if (after && !isIdleZero(after)) { started = true; break; }
            }
          }
        }

        notify({
          title: started ? s.dispatchedTitle : `Caliper [STUCK]: ${shortName}`,
          body: started ? `${shortName} (${roleSpec.tpl})` : `${shortName} remained idle (turn 0) - click to peek`,
          level: started ? "success" : "warning",
          action: { name: "terminal.peek", args: { terminal: addr } },
        });
      } catch (err) {
        notify({ title: "Spawn error", body: String(err), level: "error" });
      } finally {
        this.dispatching = false;
        this.publishSharedState();
        cx.notify();
      }
    });
  }

  initCustomPipelineFile(cx) {
    const { cwd, on } = activeContext();
    if (!cwd || on) return;
    const gen = this.repoGen;
    const base = this.repoRoot || cwd;
    const sep = base.includes("\\") ? "\\" : "/";
    const dir = `${base}${sep}.caliper`;
    const filePath = `${dir}${sep}pipeline.json`;
    const sample = JSON.stringify({
      stages: [
        { id: "search", icon: "search", tpl: "codex-search", tier: "low", title: { zh: "调研", en: "Recon" } },
        { id: "impl", icon: "terminal", tpl: "codex-impl", tier: "medium", title: { zh: "施工", en: "Impl" } },
        { id: "review", icon: "git-compare", tpl: "codex-review", tier: "medium", title: { zh: "审查", en: "Review" } },
        { id: "gate", icon: "circle-check", tpl: null, tier: "verify", title: { zh: "门禁", en: "Gate" } },
      ],
    }, null, 2) + "\n";

    cx.spawn(async (cx) => {
      try {
        await ensureDir(dir, base);
        await writeTextFile(filePath, sample, null);
        await this.refreshCustomPipeline(cwd, null, gen);
        if (this.repoGen !== gen) return;
        this.publishSharedState();
        notify({ title: "Caliper", body: I18N[currentLang()].pipeCreated, level: "success" });
        openOverlay({ kind: "window", mod: "caliper-links", props: { path: filePath, line: 1, cwd: base, machine: null }, key: "caliper-preview", width: 640, height: 460 });
      } catch (err) {
        notify({ title: "Init failed", body: String(err), level: "error" });
      }
      cx.notify();
    });
  }

  tileAllWorkers() {
    const { workers, spacePanes } = this.getWorkspaceTerminals();
    const docked = new Set(spacePanes.map((p) => p.terminal).filter(Boolean));
    const free = workers.filter((w) => !docked.has(w.address));
    free.slice(0, 3).forEach((w, idx) => {
      run("terminal.keep", { terminal: w.address, place: idx === 0 ? "right" : "down" });
    });
  }

  parkAllWorkers() {
    const { workers, spacePanes } = this.getWorkspaceTerminals();
    const docked = new Set(spacePanes.map((p) => p.terminal).filter(Boolean));
    for (const w of workers) {
      if (docked.has(w.address)) run("terminal.park", { terminal: w.address });
    }
  }

  openTemplatePreview(tplName, cx) {
    const { cwd } = activeContext();
    const plat = appWindow()?.platform;
    const h = home();
    const candidates = plat === "windows"
      ? [`${h}\\AppData\\Roaming\\herdr-core\\templates\\${tplName}.md`, cwd ? `${cwd}\\herdr-templates\\${tplName}.md` : null].filter(Boolean)
      : [`${h}/.config/herdr-core/templates/${tplName}.md`, cwd ? `${cwd}/herdr-templates/${tplName}.md` : null].filter(Boolean);

    cx.spawn(async () => {
      for (const path of candidates) {
        const text = await readTextFile(path, { on: null });
        if (text !== null) {
          openOverlay({ kind: "window", mod: "caliper-links", props: { path, line: 1, cwd, machine: null }, key: "caliper-preview", width: 680, height: 520 });
          return;
        }
      }
      notify({ title: "Caliper", body: I18N[currentLang()].tplNotFound(tplName), level: "warning" });
    });
  }

  runGate(gate, cx) {
    const { cwd, on } = activeContext();
    if (!cwd || this.runningGates || this.gateResults[gate.id]?.running) return;
    const gen = this.repoGen;
    const gGen = this.gateGen;
    const token = ++this.gateRunSeq;
    const base = this.repoRoot || cwd;
    this.gateResults[gate.id] = { running: true, token };
    this.publishSharedState();
    cx.notify();
    cx.spawn(async (cx) => {
      const started = Date.now();
      const parts = splitCommand(gate.cmd);
      let res = { code: -1, stdout: "", stderr: "Empty command" };
      if (parts.length > 0) {
        try { res = await exec(parts[0], parts.slice(1), { cwd: base, on, timeout: 120000 }); }
        catch (err) { res = { code: -1, stdout: "", stderr: String(err) }; }
      }
      if (this.repoGen !== gen || this.gateGen !== gGen || this.gateResults[gate.id]?.token !== token) return;
      const tail = `${res.stdout || ""}\n${res.stderr || ""}`.trim().split(/\r?\n/).slice(-12).join("\n");
      this.gateResults[gate.id] = { running: false, token, code: res.code, ms: Date.now() - started, output: tail || "(no output)" };
      if (res.code !== 0) { this.expandedGate = gate.id; playSound("blocked"); }
      this.publishSharedState();
      cx.notify();
    });
  }

  runAllGates(cx) {
    const { cwd, on } = activeContext();
    const anyRunning = this.runningGates || Object.values(this.gateResults).some((r) => r?.running);
    if (!cwd || anyRunning || !this.gates.length) return;
    const gen = this.repoGen;
    const gGen = ++this.gateGen;
    const batchToken = ++this.gateRunSeq;
    const base = this.repoRoot || cwd;
    const gatesSnapshot = [...this.gates];
    this.runningGates = true;
    this.gateResults = {};
    for (const g of gatesSnapshot) this.gateResults[g.id] = { running: true, token: batchToken };
    this.publishSharedState();
    cx.notify();

    cx.spawn(async (cx) => {
      let failed = 0;
      for (const gate of gatesSnapshot) {
        if (this.repoGen !== gen || this.gateGen !== gGen) return;
        const started = Date.now();
        const parts = splitCommand(gate.cmd);
        let res = { code: -1, stdout: "", stderr: "Empty command" };
        if (parts.length > 0) {
          try { res = await exec(parts[0], parts.slice(1), { cwd: base, on, timeout: 120000 }); }
          catch (err) { res = { code: -1, stdout: "", stderr: String(err) }; }
        }
        if (this.repoGen !== gen || this.gateGen !== gGen) return;
        const tail = `${res.stdout || ""}\n${res.stderr || ""}`.trim().split(/\r?\n/).slice(-12).join("\n");
        this.gateResults[gate.id] = { running: false, token: batchToken, code: res.code, ms: Date.now() - started, output: tail || "(no output)" };
        if (res.code !== 0) { failed++; this.expandedGate = gate.id; }
        this.publishSharedState();
        cx.notify();
      }
      if (this.repoGen !== gen || this.gateGen !== gGen) return;
      this.runningGates = false;
      this.publishSharedState();
      const s = I18N[currentLang()];
      notify({
        title: failed === 0 ? s.gatesAllPass : s.gatesSomeFail(failed),
        body: s.gatesSummary(gatesSnapshot.length - failed, gatesSnapshot.length),
        level: failed === 0 ? "success" : "error",
      });
      playSound(failed === 0 ? "done" : "blocked");
      cx.notify();
    });
  }

  stageIntentNewFiles(cx) {
    const { cwd, on } = activeContext();
    const gen = this.repoGen;
    const base = this.repoRoot || cwd;
    const untracked = this.gitFiles.filter((f) => f.untracked).map((f) => f.path);
    if (!base || !untracked.length) return;
    cx.spawn(async (cx) => {
      const res = await exec("git", ["add", "-N", "--", ...untracked], { cwd: base, on });
      if (res.code === 0) notify({ title: I18N[currentLang()].intentAddTitle, body: `git add -N (${untracked.length})`, level: "info" });
      await this.refreshGit(cwd, on, gen);
      if (this.repoGen !== gen) return;
      this.publishSharedState();
      cx.notify();
    });
  }

  cleanWorker(address, cx) {
    cx.spawn(async (cx) => {
      await hc(["kill", address]);
      await hc(["rm", address]);
      this.publishSharedState();
      cx.notify();
    });
  }

  isCleanableWorker(w) {
    return w.status === "done" || (w.status === "idle" && (w.turn ?? 0) > 0);
  }

  cleanDoneWorkers(cx) {
    const { workers } = this.getWorkspaceTerminals();
    const targets = workers.filter((w) => this.isCleanableWorker(w));
    const s = I18N[currentLang()];
    if (!targets.length) { notify({ title: "Caliper", body: s.noCleanMsg, level: "info" }); return; }
    cx.spawn(async (cx) => {
      for (const w of targets) { await hc(["kill", w.address]); await hc(["rm", w.address]); }
      notify({ title: s.cleanedTitle, body: s.cleanedBody(targets.length), level: "success" });
      this.publishSharedState();
      cx.notify();
    });
  }

  buildHandoffText() {
    const zh = currentLang() === "zh";
    const { cwd } = activeContext();
    const { workers } = this.getWorkspaceTerminals();
    const dirtySummary = this.gitFiles.length
      ? this.gitFiles.slice(0, 5).map((f) => `${f.xy.trim() || "M"} ${f.path}`).join(", ") + (this.gitFiles.length > 5 ? ` (+${this.gitFiles.length - 5})` : "")
      : (zh ? "干净" : "clean");
    const childSummary = workers.length ? workers.map((w) => `${w.address}:${inferRole(w)}(${w.status})`).join(", ") : (zh ? "无" : "none");
    const gateSummary = this.gates.length
      ? this.gates.map((g) => {
          const r = this.gateResults[g.id];
          return `${g.label}=${r ? (r.running ? "RUN" : `EXIT ${r.code}`) : (zh ? "未验" : "UNVERIFIED")}`;
        }).join(" | ")
      : (zh ? "未验" : "UNVERIFIED");

    if (zh) {
      return [
        `# Caliper 换窗交接快照`,
        `- 仓库：${cwd || "(未知)"}`,
        `- 分支：${this.gitBranch || "?"} @ ${this.gitHead || "?"}`,
        `- 变更统计：${this.gitDiffStat || "无未暂存 diff"}`,
        `- 脏文件 (${this.gitFiles.length})：${dirtySummary}`,
        `- 活跃子窗 (${workers.length})：${childSummary}`,
        `- 门禁状态：${gateSummary}`,
        `- 下一步：基于当前分支继续推进，提交前实跑全部门禁。`,
      ].join("\n");
    }
    return [
      `# Caliper Handoff Snapshot`,
      `- Repo: ${cwd || "(unknown)"}`,
      `- Branch: ${this.gitBranch || "?"} @ ${this.gitHead || "?"}`,
      `- Diff: ${this.gitDiffStat || "no unstaged diff"}`,
      `- Dirty (${this.gitFiles.length}): ${dirtySummary}`,
      `- Active hc children (${workers.length}): ${childSummary}`,
      `- Gates: ${gateSummary}`,
      `- Next: Continue from current branch & verify gates before commit.`,
    ].join("\n");
  }

  refreshHandoff(cx) {
    const { cwd, on } = activeContext();
    const gen = this.repoGen;
    cx.spawn(async (cx) => {
      if (cwd) {
        await this.refreshGit(cwd, on, gen);
        await this.refreshBriefs(cwd, on, gen);
      }
      if (this.repoGen !== gen) return;
      this.handoffStatus = I18N[currentLang()].updatedAt(new Date().toLocaleTimeString());
      cx.notify();
    });
  }

  copyHandoff(cx) {
    const text = this.buildHandoffText();
    const s = I18N[currentLang()];
    try {
      cx.write_to_clipboard(text);
      this.handoffFlash = s.copied;
      notify({ title: s.copiedTitle, body: s.copiedBody, level: "success" });
      cx.timer.after(3000, (cx) => { this.handoffFlash = ""; cx.notify(); });
    } catch {
      this.handoffFlash = "Copy failed";
    }
    cx.notify();
  }

  openHandoffTab(cx) {
    const { cwd, on } = activeContext();
    const { lead } = this.getWorkspaceTerminals();
    const s = I18N[currentLang()];
    const zh = currentLang() === "zh";
    const snapshot = this.buildHandoffText();
    const app = String(lead?.app || lead?.program?.key || "").toLowerCase();
    let argv = ["agy"];
    if (app.includes("codex")) argv = ["codex", "--no-daemon"];
    else if (app.includes("claude")) argv = ["claude"];
    else if (app.includes("antigravity") || app.includes("agy")) argv = ["agy"];
    else if (Array.isArray(lead?.argv) && lead.argv.length > 0 && !lead.program?.shell) argv = lead.argv;

    cx.spawn(async (cx) => {
      let taskPrompt = zh
        ? `请接手上一轮 Caliper 主控会话，先核对当前分支与 git status 并等待我确认后再改代码。`
        : `Continue from the previous Caliper coordinator session; inspect current branch & git status and wait for confirmation before editing.`;

      if (cwd && !on) {
        try {
          const gitDir = await this.resolveGitDir(cwd, null);
          const sep = cwd.includes("\\") ? "\\" : "/";
          const hDir = gitDir ? `${gitDir}${sep}caliper-handoffs` : `${cwd}${sep}.caliper`;
          await ensureDir(hDir, cwd);
          const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
          const hFile = `${hDir}${sep}handoff-${stamp}.md`;
          await writeTextFile(hFile, `${snapshot}\n`, null);
          taskPrompt = zh
            ? `请接手上一轮 Caliper 主控会话，先读取交接快照并汇报当前进度（未获确认前勿改代码）: ${hFile}`
            : `Continue from the previous Caliper coordinator session; read the handoff snapshot and report status first (do not edit yet): ${hFile}`;
        } catch {}
      }

      const isAgy = argv[0] === "agy" || argv[0] === "antigravity";
      if (isAgy) {
        run("tab.new", {
          name: "caliper-handoff",
          folder: cwd || undefined,
          argv: [argv[0], "-i", taskPrompt],
        });
      } else {
        run("tab.new", {
          name: "caliper-handoff",
          folder: cwd || undefined,
          argv,
          task: taskPrompt,
        });
      }
      this.handoffFlash = s.openedTab;
      notify({ title: s.handoffReadyTitle, body: `${argv[0]} · ${s.handoffReadyBody}`, level: "success" });
      cx.timer.after(3000, (cx) => { this.handoffFlash = ""; cx.notify(); });
      cx.notify();
    });
  }

  openBriefPreview(briefPath) {
    const { cwd, on } = activeContext();
    openOverlay({ kind: "window", mod: "caliper-links", props: { path: briefPath, line: 1, cwd, machine: on }, key: "caliper-preview", width: 680, height: 520 });
  }

  // --- Precision UI Primitives ---

  badge(text, color) {
    return div()
      .px(6)
      .py(2)
      .rounded(99)
      .bg(alpha(color, "22"))
      .text_size(11)
      .font_semibold()
      .text_color(color)
      .child(text);
  }

  segTab(id, text, active, t, onClick) {
    return div()
      .id(id)
      .flex_1()
      .py(5)
      .rounded(6)
      .cursor_pointer()
      .flex()
      .justify_center()
      .text_size(13)
      .font_medium()
      .when(active, (el) => el.bg(t.selected))
      .text_color(active ? t.foreground : t.muted)
      .hover((el) => el.bg(active ? t.selected : t.hover).text_color(t.foreground))
      .on_click(onClick)
      .child(text);
  }

  btn(id, text, t, onClick, primary = false, grow = false, iconName = null) {
    return h_flex()
      .id(id)
      .when(grow, (el) => el.flex_1())
      .px(9)
      .py(6)
      .gap(5)
      .rounded(6)
      .cursor_pointer()
      .items_center()
      .justify_center()
      .text_size(13)
      .font_medium()
      .bg(primary ? alpha(t.accent, "24") : t.raised)
      .text_color(primary ? t.foreground : t.muted)
      .border_1()
      .border_color(primary ? alpha(t.accent, "80") : t.border)
      .hover((el) => el.bg(primary ? alpha(t.accent, "36") : t.hover).text_color(t.foreground))
      .on_click(onClick)
      .when(Boolean(iconName), (el) => el.child(uiIcon(iconName, 12, primary ? t.accent : t.muted)))
      .child(text);
  }

  miniBtn(id, text, t, onClick, iconName = null) {
    return h_flex()
      .id(id)
      .px(7)
      .py(3)
      .gap(4)
      .rounded(5)
      .cursor_pointer()
      .items_center()
      .text_size(12)
      .font_medium()
      .bg(t.raised)
      .text_color(t.muted)
      .border_1()
      .border_color(t.border)
      .hover((el) => el.bg(t.hover).text_color(t.foreground))
      .on_click(onClick)
      .when(Boolean(iconName), (el) => el.child(uiIcon(iconName, 11, t.muted)))
      .child(text);
  }

  ghostBtn(id, text, t, onClick, iconName = null, accentColor = null) {
    return h_flex()
      .id(id)
      .px(text ? 6 : 5)
      .py(3)
      .gap(text ? 4 : 0)
      .rounded(5)
      .cursor_pointer()
      .items_center()
      .justify_center()
      .text_size(12)
      .font_medium()
      .text_color(accentColor ? alpha(accentColor, "CC") : t.muted)
      .hover((el) => el.bg(accentColor ? alpha(accentColor, "1C") : t.hover).text_color(accentColor || t.foreground))
      .on_click(onClick)
      .when(Boolean(iconName), (el) => el.child(uiIcon(iconName, 11, accentColor ? alpha(accentColor, "CC") : t.dim)))
      .when(Boolean(text), (el) => el.child(text));
  }

  healthBar(passed, failed, total, t) {
    const p = pal(t);
    const safeTotal = Math.max(1, total);
    const passW = Math.round((this.barWidth * passed) / safeTotal);
    const failW = Math.round((this.barWidth * failed) / safeTotal);
    return h_flex()
      .w_full()
      .h(5)
      .rounded(3)
      .overflow_hidden()
      .bg(t.background)
      .on_size_change((sz) => { if (sz?.width > 40) this.barWidth = Math.round(sz.width); })
      .child(div().id("hb-pass").h(5).w(passW).bg(p.green).transition("width", SLIDE_MOTION))
      .child(div().id("hb-fail").h(5).w(failW).bg(p.red).transition("width", SLIDE_MOTION));
  }

  metricCard(iconName, label, value, color, t) {
    return v_flex()
      .flex_1()
      .px(10)
      .py(8)
      .rounded(8)
      .bg(t.surface)
      .border_1()
      .border_color(t.border)
      .gap(4)
      .child(
        h_flex()
          .items_center()
          .gap(5)
          .child(uiIcon(iconName, 12, color))
          .child(div().text_size(12).text_color(t.dim).child(label))
      )
      .child(div().text_size(14).font_semibold().text_color(color).child(String(value)));
  }

  renderHeader(t, cx) {
    const s = I18N[_frameLang];
    return h_flex()
      .w_full()
      .px(12)
      .py(8)
      .gap(8)
      .items_center()
      .border_b(1)
      .border_color(t.border)
      .bg(t.chrome)
      .child(
        h_flex()
          .flex_1()
          .gap(3)
          .p(2)
          .rounded(8)
          .bg(t.background)
          .border_1()
          .border_color(t.border)
          .child(this.segTab("tab-cockpit", s.tabCockpit, this.tab === "cockpit", t, (_e, cx) => { this.tab = "cockpit"; cx.notify(); }))
          .child(this.segTab("tab-handoff", s.tabHandoff, this.tab === "handoff", t, (_e, cx) => { this.tab = "handoff"; this.refreshHandoff(cx); cx.notify(); }))
      )
      .child(
        div()
          .id("ck-refresh")
          .px(6)
          .py(4)
          .rounded(5)
          .cursor_pointer()
          .text_size(13)
          .text_color(t.muted)
          .hover((el) => el.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.syncRepo(cx, true))
          .child("↻")
      )
      .child(
        div()
          .id("ck-close")
          .p(4)
          .rounded(5)
          .cursor_pointer()
          .hover((el) => el.bg(t.hover))
          .on_click(() => run("layout.hide", { id: "panel" }))
          .child(uiIcon("x", 13, t.muted))
      );
  }

  segmentedMeter(passed, failed, total, t) {
    const p = pal(t);
    const segs = 12;
    const safeTotal = Math.max(1, total);
    const passN = total > 0 ? Math.round((passed / safeTotal) * segs) : 0;
    const failN = total > 0 ? Math.round((failed / safeTotal) * segs) : 0;
    return h_flex()
      .w_full()
      .p(3)
      .gap(3)
      .rounded(5)
      .bg(t.background)
      .border_1()
      .border_color(alpha(t.foreground, "0E"))
      .children(Array.from({ length: segs }, (_, i) => {
        const col = i < passN ? p.green : i < passN + failN ? p.red : alpha(t.foreground, "12");
        return div().flex_1().h(5).rounded(2).bg(col);
      }));
  }

  renderRingGauge(passed, failed, total, t, cx) {
    const p = pal(t);
    const zh = _frameLang === "zh";
    const hasRun = passed > 0 || failed > 0;
    const frac = total > 0 && hasRun ? (passed / total) : (total > 0 ? 1 : 0.25);
    const ringCol = failed > 0 ? p.red : passed > 0 && passed === total ? p.green : passed > 0 ? p.amber : p.cyan;
    const topText = total === 0 ? "OK" : hasRun ? `${passed}/${total}` : `${total}`;
    const subText = total === 0 ? "" : (zh ? "门禁" : "GATES");
    return div()
      .id("hero-ring")
      .size(52)
      .flex_none()
      .relative()
      .cursor_pointer()
      .on_click((_e, cx) => this.runAllGates(cx))
      // Perfect concentric background ring (100% percentage coordinates -> mathematically circular at every DPI!)
      .child(pathLayer(PATH_RING_FULL, alpha(t.foreground, "16")))
      // Active progress arc (glowing semantic color when run; soft standby accent ring when unverified)
      .child(pathLayer(hasRun ? buildRingArc(frac) : PATH_RING_FULL, hasRun ? ringCol : alpha(ringCol, "38")))
      .child(
        v_flex()
          .absolute()
          .inset_0()
          .items_center()
          .justify_center()
          .child(div().text_size(12).font_semibold().text_color(hasRun ? ringCol : t.foreground).child(topText))
          .when(Boolean(subText), (el) => el.child(div().text_size(11).text_color(t.dim).child(subText)))
      );
  }

  renderHeroBento(t, cx, { passed, failed, riskFiles, highRiskCount, outScopeCount, untracked }) {
    const s = I18N[_frameLang];
    const p = pal(t);
    const rc = this.runContract;
    const { cwd } = activeContext();
    const repoName = (this.repoRoot || cwd || "workspace").split(/[\\/]/).filter(Boolean).pop() || "workspace";

    if (rc) {
      const p0 = Number(rc.p0 || 0);
      const p1 = Number(rc.p1 || 0);
      const wl = Array.isArray(rc.whitelist) ? rc.whitelist : [];
      return v_flex()
        .relative()
        .overflow_hidden()
        .p(12)
        .rounded(12)
        .shadow_xs()
        .bg(t.surface)
        .border_1()
        .border_color(alpha(p.cyan, "45"))
        .gap(8)
        .child(cardTint(p.cyan, "12", 12))
        .child(
          h_flex()
            .items_center()
            .justify_between()
            .child(
              h_flex()
                .items_center()
                .gap(6)
                .child(div().size(6).rounded(3).bg(p.cyan))
                .child(div().text_size(11).font_semibold().text_color(p.cyan).child(s.contractTitle))
            )
            .when(Boolean(rc.playbook), (el) => el.child(this.badge(String(rc.playbook), p.cyan)))
        )
        .when(Boolean(rc.goal), (el) =>
          el.child(div().text_size(13).font_semibold().text_color(t.foreground).child(String(rc.goal)))
        )
        .child(
          h_flex()
            .gap(6)
            .child(this.metricCard("x", "P0", p0, p0 > 0 ? p.red : p.green, t))
            .child(this.metricCard("clock", "P1", p1, p1 > 0 ? p.amber : p.green, t))
            .when(Boolean(rc.metric), (el) => el.child(this.metricCard("layers", rc.metric.name || "Delta", rc.metric.value || "-", p.cyan, t)))
        )
        .when(wl.length > 0, (el) =>
          el.child(
            h_flex()
              .gap(4)
              .flex_wrap()
              .children(wl.slice(0, 4).map((f) => this.badge(f, t.muted)))
          )
        );
    }

    const guardCol = highRiskCount > 0 ? p.red : riskFiles.length > 0 ? p.amber : p.green;
    const pipeCol = this.customStages ? p.cyan : p.violet;
    const heroCol = failed > 0 ? p.red : passed > 0 && passed === this.gates.length ? p.green : p.cyan;

    // Asymmetric Luminous Bento Grid (Dribbble / Railway style: Hero Ring Tile + 2 Stacked Micro-Telemetry Tiles)
    return h_flex()
      .w_full()
      .gap(8)
      .items_stretch()
      // Left Large Bento Tile: Radial GPU Ring Gauge + Repo Identity + AGENTS.md shield
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .relative()
          .overflow_hidden()
          .p(11)
          .gap(10)
          .rounded(12)
          .shadow_xs()
          .bg(t.surface)
          .border_1()
          .border_color(alpha(t.foreground, "14"))
          .items_center()
          .child(cardTint(heroCol, "0E", 12))
          .child(this.renderRingGauge(passed, failed, this.gates.length, t, cx))
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .gap(4)
              .child(div().truncate().text_size(13).font_semibold().text_color(t.foreground).child(repoName))
              .child(
                h_flex()
                  .items_center()
                  .gap(5)
                  .when(Boolean(this.gitBranch), (el) =>
                    el.child(
                      h_flex()
                        .items_center()
                        .gap(3)
                        .child(uiIcon("git-branch", 11, t.dim))
                        .child(div().truncate().text_size(11).text_color(t.muted).child(this.gitBranch))
                    )
                  )
              )
              .child(
                h_flex()
                  .items_center()
                  .gap(4)
                  .child(div().size(6).rounded(3).bg(this.hasAgentsMd ? p.green : t.dim))
                  .child(div().text_size(11).font_medium().text_color(this.hasAgentsMd ? p.green : t.dim).child(this.hasAgentsMd ? s.agentsReady : `${s.agentsReady} ${s.missing}`))
              )
          )
      )
      // Right Stacked Bento Pair: Guard Status Tile + Pipeline Mode Tile
      .child(
        v_flex()
          .w(122)
          .flex_none()
          .gap(6)
          // Top Mini Tile: Guard Status (click to toggle risk list)
          .child(
            v_flex()
              .id("bento-guard")
              .flex_1()
              .relative()
              .overflow_hidden()
              .px(10)
              .py(7)
              .rounded(10)
              .cursor_pointer()
              .bg(t.surface)
              .border_1()
              .border_color(riskFiles.length > 0 ? alpha(guardCol, "48") : alpha(t.foreground, "12"))
              .hover((el) => el.border_color(alpha(guardCol, "80")))
              .on_click((_e, cx) => { if (riskFiles.length > 0) { this.riskExpanded = !this.riskExpanded; cx.notify(); } })
              .justify_between()
              .child(cardTint(guardCol, "0E", 10))
              .child(
                h_flex()
                  .items_center()
                  .justify_between()
                  .child(div().text_size(11).text_color(t.dim).child(s.guardTileTitle))
                  .child(div().size(6).rounded(3).bg(guardCol))
              )
              .child(
                div()
                  .truncate()
                  .text_size(12)
                  .font_semibold()
                  .text_color(guardCol)
                  .child(riskFiles.length === 0 ? s.guardSafe : s.riskSummary(highRiskCount, outScopeCount, untracked.length))
              )
          )
          // Bottom Mini Tile: Pipeline Mode (click to init pipeline.json if default)
          .child(
            v_flex()
              .id("bento-pipe")
              .flex_1()
              .relative()
              .overflow_hidden()
              .px(10)
              .py(7)
              .rounded(10)
              .cursor_pointer()
              .bg(t.surface)
              .border_1()
              .border_color(alpha(t.foreground, "12"))
              .hover((el) => el.border_color(alpha(pipeCol, "75")))
              .on_click((_e, cx) => { if (!this.customStages) this.initCustomPipelineFile(cx); })
              .justify_between()
              .child(cardTint(pipeCol, "0E", 10))
              .child(
                h_flex()
                  .items_center()
                  .justify_between()
                  .child(div().text_size(11).text_color(t.dim).child(s.pipeTileTitle))
                  .when(!this.customStages, (el) => el.child(uiIcon("plus", 11, pipeCol)))
                  .when(Boolean(this.customStages), (el) => el.child(div().size(6).rounded(3).bg(pipeCol)))
              )
              .child(
                div()
                  .truncate()
                  .text_size(12)
                  .font_semibold()
                  .text_color(this.customStages ? pipeCol : t.foreground)
                  .child(this.customStages ? s.customPipe : s.defaultPipe)
              )
          )
      );
  }

  renderStandbyBlueprint(t, cx) {
    const lang = _frameLang;
    const s = I18N[lang];
    const p = pal(t);
    const activeRoleObj = LAUNCH_ROLES.find((r) => r.id === this.selectedRole) || LAUNCH_ROLES[0];
    const activeCol = roleColor(activeRoleObj.id, t);
    const starters = [
      { id: "st-1", icon: "search", col: p.cyan, label: s.starter1, onClick: (_e, cx) => this.quickSpawn(LAUNCH_ROLES[0], cx, s.starter1) },
      { id: "st-2", icon: "git-compare", col: p.green, label: s.starter2, onClick: (_e, cx) => this.quickSpawn(LAUNCH_ROLES[3], cx, s.starter2) },
      { id: "st-3", icon: "circle-check", col: p.amber, label: s.starter3, onClick: (_e, cx) => this.runAllGates(cx) },
    ];

    return v_flex()
      .relative()
      .overflow_hidden()
      .p(11)
      .gap(10)
      .rounded(12)
      .shadow_xs()
      .bg(t.surface)
      .border_1()
      .border_color(alpha(t.foreground, "14"))
      .child(cardTint(activeCol, "0A", 12))
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .child(div().text_size(11).font_semibold().text_color(t.dim).child(s.blueprintTitle))
          .child(div().text_size(11).text_color(t.dim).child(s.blueprintHint))
      )
      // Connected 4-Node Luminous Pipeline Blueprint (clean arrow connectors between opaque tinted cards, zero bleed!)
      .child(
        h_flex()
          .w_full()
          .items_center()
          .gap(3)
          .children(LAUNCH_ROLES.flatMap((r, idx) => {
            const rc = roleColor(r.id, t);
            const selected = this.selectedRole === r.id;
            const node = v_flex()
              .id(`bp-${r.id}`)
              .flex_1()
              .relative()
              .overflow_hidden()
              .py(8)
              .px(3)
              .gap(5)
              .rounded(10)
              .cursor_pointer()
              .items_center()
              .bg(t.background)
              .border_1()
              .border_color(selected ? alpha(rc, "95") : alpha(t.foreground, "12"))
              .hover((el) => el.border_color(alpha(rc, "80")))
              .on_click((_e, cx) => { this.selectedRole = r.id; cx.notify(); })
              .on_mouse_down("right", (_e, cx) => this.openTemplatePreview(r.tpl, cx))
              .when(selected, (el) => el.child(cardTint(rc, "18", 10)))
              .child(
                div()
                  .size(26)
                  .rounded(13)
                  .bg(selected ? alpha(rc, "2E") : alpha(rc, "16"))
                  .border_1()
                  .border_color(selected ? rc : alpha(rc, "48"))
                  .flex()
                  .items_center()
                  .justify_center()
                  .child(uiIcon(r.icon, 12, rc))
              )
              .child(div().text_size(12).font_medium().text_color(selected ? t.foreground : t.muted).child(lang === "zh" ? r.zh : r.en));

            if (idx === LAUNCH_ROLES.length - 1) return [node];
            return [node, uiIcon("chevron-right", 11, alpha(rc, selected ? "CC" : "45"))];
          }))
      )
      // Contextual Quick-Starter Chips (eliminates sterile empty state & gives 1-click utility!)
      .child(
        v_flex()
          .pt(8)
          .border_t(1)
          .border_color(alpha(t.foreground, "0E"))
          .gap(4)
          .child(div().pb(2).text_size(11).font_semibold().text_color(t.dim).child(s.starterTitle))
          .children(starters.map((st) =>
            h_flex()
              .id(st.id)
              .px(8)
              .py(6)
              .gap(8)
              .rounded(8)
              .cursor_pointer()
              .items_center()
              .justify_between()
              .bg(alpha(t.background, "75"))
              .border_1()
              .border_color(alpha(t.foreground, "0D"))
              .hover((el) => el.bg(alpha(st.col, "16")).border_color(alpha(st.col, "45")))
              .on_click(st.onClick)
              .child(
                h_flex()
                  .min_w(0)
                  .items_center()
                  .gap(7)
                  .child(uiIcon(st.icon, 12, st.col))
                  .child(div().truncate().text_size(12).text_color(t.foreground).child(st.label))
              )
              .child(uiIcon("chevron-right", 11, t.dim))
          ))
      );
  }

  renderCommandIsland(t, cx, ws) {
    const lang = _frameLang;
    const s = I18N[lang];
    const p = pal(t);
    const isLead = this.dispatchMode === "lead";
    const activeRole = LAUNCH_ROLES.find((r) => r.id === this.selectedRole) || LAUNCH_ROLES[0];
    const activeCol = roleColor(activeRole.id, t);
    const { workers } = ws;
    const hasWorkers = workers.length > 0;
    const doneCount = workers.filter((w) => this.isCleanableWorker(w)).length;
    const cycleRole = (_e, cx) => {
      const idx = LAUNCH_ROLES.findIndex((r) => r.id === this.selectedRole);
      this.selectedRole = LAUNCH_ROLES[(idx + 1) % LAUNCH_ROLES.length].id;
      cx.notify();
    };

    return v_flex()
      .w_full()
      .px(12)
      .pt(8)
      .pb(10)
      .gap(8)
      .bg(t.chrome)
      .border_t(1)
      .border_color(alpha(t.foreground, "12"))
      // Floating Luminous Command Composer Island (cleanly de-duplicated: shows active role pill when Blueprint is visible, or 4 compact selectors when DAG is live)
      .child(
        v_flex()
          .relative()
          .overflow_hidden()
          .rounded(12)
          .shadow_sm()
          .bg(t.surface)
          .border_1()
          .border_color(this.typing ? alpha(activeCol, "95") : alpha(activeCol, "38"))
          .child(cardTint(activeCol, "0E", 12))
          // Top Mode & Active Role Header (spacious, never collides with mode toggle!)
          .child(
            h_flex()
              .px(9)
              .pt(7)
              .pb(5)
              .items_center()
              .justify_between()
              .gap(6)
              .when(!hasWorkers, (el) =>
                el.child(
                  h_flex()
                    .id("active-role-cycle")
                    .px(7)
                    .py(3)
                    .gap(5)
                    .rounded(6)
                    .cursor_pointer()
                    .items_center()
                    .bg(alpha(activeCol, "22"))
                    .border_1()
                    .border_color(alpha(activeCol, "55"))
                    .hover((b) => b.bg(alpha(activeCol, "32")))
                    .on_click(cycleRole)
                    .on_mouse_down("right", (_e, cx) => this.openTemplatePreview(activeRole.tpl, cx))
                    .child(uiIcon(activeRole.icon, 11, activeCol))
                    .child(div().text_size(11).font_semibold().text_color(activeCol).child(lang === "zh" ? activeRole.zh : activeRole.en))
                    .child(div().text_size(11).text_color(alpha(activeCol, "99")).child("· " + activeRole.tpl))
                )
              )
              .when(hasWorkers, (el) =>
                el.child(
                  h_flex()
                    .gap(2)
                    .children(LAUNCH_ROLES.map((r) => {
                      const rc = roleColor(r.id, t);
                      const on = this.selectedRole === r.id;
                      return h_flex()
                        .id(`launch-${r.id}`)
                        .px(5)
                        .py(3)
                        .gap(4)
                        .rounded(6)
                        .cursor_pointer()
                        .items_center()
                        .when(on, (b) => b.bg(alpha(rc, "26")))
                        .hover((b) => b.bg(alpha(rc, on ? "30" : "18")))
                        .on_click((_e, cx) => { this.selectedRole = r.id; cx.notify(); })
                        .on_mouse_down("right", (_e, cx) => this.openTemplatePreview(r.tpl, cx))
                        .child(div().size(5).rounded(3).bg(rc))
                        .child(div().text_size(11).font_medium().text_color(on ? t.foreground : t.muted).child(lang === "zh" ? r.zh : r.en));
                    }))
                )
              )
              .child(
                h_flex()
                  .flex_none()
                  .p(2)
                  .gap(1)
                  .rounded(6)
                  .bg(alpha(t.background, "B0"))
                  .child(
                    div()
                      .id("dm-lead")
                      .px(6)
                      .py(2)
                      .rounded(4)
                      .cursor_pointer()
                      .text_size(11)
                      .font_semibold()
                      .when(isLead, (el) => el.bg(alpha(t.accent, "2C")))
                      .text_color(isLead ? t.accent : t.dim)
                      .on_click((_e, cx) => { this.dispatchMode = "lead"; cx.notify(); })
                      .child(s.modeLead)
                  )
                  .child(
                    div()
                      .id("dm-direct")
                      .px(6)
                      .py(2)
                      .rounded(4)
                      .cursor_pointer()
                      .text_size(11)
                      .font_semibold()
                      .when(!isLead, (el) => el.bg(alpha(p.amber, "2C")))
                      .text_color(!isLead ? p.amber : t.dim)
                      .on_click((_e, cx) => { this.dispatchMode = "direct"; cx.notify(); })
                      .child(s.modeDirect)
                  )
              )
          )
          // Input + Luminous Primary Dispatch CTA
          .child(
            h_flex()
              .px(8)
              .pt(2)
              .pb(8)
              .gap(6)
              .items_center()
              .child(
                div()
                  .id("dispatch-input-box")
                  .flex_1()
                  .min_w(0)
                  .h(30)
                  .px(8)
                  .rounded(8)
                  .bg(alpha(t.background, "B0"))
                  .border_1()
                  .border_color(this.typing ? alpha(activeCol, "75") : alpha(t.foreground, "10"))
                  .flex()
                  .items_center()
                  .cursor_text()
                  .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                  .child(Input.new(this.dispatchInput).h_full().text_size(13).text_color(t.foreground))
              )
              .child(
                h_flex()
                  .id("dispatch-send")
                  .h(30)
                  .px(11)
                  .gap(4)
                  .rounded(8)
                  .cursor_pointer()
                  .items_center()
                  .justify_center()
                  .bg(alpha(activeCol, "32"))
                  .border_1()
                  .border_color(alpha(activeCol, "85"))
                  .hover((el) => el.bg(alpha(activeCol, "48")))
                  .on_click((_e, cx) => this.quickSpawn(activeRole, cx))
                  .child(div().text_size(12).font_semibold().text_color(t.foreground).child(s.sendBtn))
              )
          )
      )
      // Slim Bottom Action Bar (Run Gates + Clean Done)
      .child(
        h_flex()
          .w_full()
          .gap(6)
          .child(this.btn("ft-gates", this.runningGates ? s.running : s.runAll, t, (_e, cx) => this.runAllGates(cx), true, true, "circle-check"))
          .child(this.btn("ft-clean", s.cleanDone(doneCount), t, (_e, cx) => this.cleanDoneWorkers(cx), false, true))
      );
  }

  renderDagConnector(id, prev, next, t, effectsOn) {
    const fromSplit = prev.split;
    const toSplit = next.split;
    const edge = (corePath, glowPath, fromCol, toCol, live, key) => {
      const coreBg = Background.linear_gradient(180, alpha(fromCol, live ? "EE" : "75"), alpha(toCol, live ? "EE" : "75"));
      const glowBg = Background.linear_gradient(180, alpha(fromCol, "32"), alpha(toCol, "32"));
      return div()
        .absolute()
        .inset_0()
        .when(live, (el) =>
          el.child(
            div()
              .id(`dg-${id}-${key}`)
              .absolute()
              .inset_0()
              .child(pathLayer(glowPath, glowBg))
              .when(effectsOn, (g) => g.loop("opacity", { from: 0.45, to: 1, period: 1100 }))
          )
        )
        .child(pathLayer(corePath, coreBg));
    };

    const portDot = (xPct, isTop, col) =>
      div()
        .absolute()
        .left(xPct)
        .ml(-3.5)
        .when(isTop, (el) => el.top(-3.5))
        .when(!isTop, (el) => el.bottom(-3.5))
        .size(7)
        .rounded(4)
        .bg(col)
        .border_1()
        .border_color(t.background);

    const layers = [];
    const ports = [];
    let straightLive = false;
    let straightCol = next.color;

    if (!fromSplit && !toSplit) {
      const live = prev.live || next.live;
      straightLive = live;
      straightCol = next.live ? next.color : prev.color;
      layers.push(edge(DAG_PATHS.c11, DAG_PATHS.g11, prev.color, next.color, live, "11"));
      ports.push(portDot("50%", true, prev.color), portDot("50%", false, next.color));
    } else if (!fromSplit && toSplit) {
      const [nL, nR] = next.items;
      const liveL = prev.live || nL.isLive;
      const liveR = prev.live || nR.isLive;
      layers.push(edge(DAG_PATHS.c12L, DAG_PATHS.g12L, prev.color, nL.branchCol, liveL, "12l"));
      layers.push(edge(DAG_PATHS.c12R, DAG_PATHS.g12R, prev.color, nR.branchCol, liveR, "12r"));
      ports.push(portDot("50%", true, prev.color), portDot("24.5%", false, nL.branchCol), portDot("75.5%", false, nR.branchCol));
    } else if (fromSplit && !toSplit) {
      const [pL, pR] = prev.items;
      const liveL = pL.isLive || next.live;
      const liveR = pR.isLive || next.live;
      layers.push(edge(DAG_PATHS.c21L, DAG_PATHS.g21L, pL.branchCol, next.color, liveL, "21l"));
      layers.push(edge(DAG_PATHS.c21R, DAG_PATHS.g21R, pR.branchCol, next.color, liveR, "21r"));
      ports.push(portDot("24.5%", true, pL.branchCol), portDot("75.5%", true, pR.branchCol), portDot("50%", false, next.color));
    } else {
      const [pL, pR] = prev.items;
      const [nL, nR] = next.items;
      layers.push(edge(DAG_PATHS.c22L, DAG_PATHS.g22L, pL.branchCol, nL.branchCol, pL.isLive || nL.isLive, "22l"));
      layers.push(edge(DAG_PATHS.c22R, DAG_PATHS.g22R, pR.branchCol, nR.branchCol, pR.isLive || nR.isLive, "22r"));
      ports.push(
        portDot("24.5%", true, pL.branchCol),
        portDot("75.5%", true, pR.branchCol),
        portDot("24.5%", false, nL.branchCol),
        portDot("75.5%", false, nR.branchCol),
      );
    }

    return div()
      .id(`dcon-${id}`)
      .w_full()
      .h(fromSplit !== toSplit ? 34 : 26)
      .relative()
      .children(layers)
      // Animated downward signal droplet on live centered vertical conduits
      .when(straightLive && effectsOn, (el) =>
        el.child(
          div()
            .absolute()
            .left("50%")
            .ml(-1)
            .top(0)
            .bottom(0)
            .w(2)
            .overflow_hidden()
            .child(div().id(`dp-${id}`).absolute().left(0).w(2).h(10).rounded(1).bg(straightCol).loop("top", { from: -10, to: 28, period: 900 }))
        )
      )
      .children(ports);
  }

  renderDagWorkerCard(m, t, s, now, effectsOn, compact = false) {
    const p = pal(t);
    const { w, chipText, col, isWorking, stuckIdle, isBlocked, branchCol } = m;
    const wl = parseWhitelist(w);
    const brief = w.labels?.["caliper.brief"];
    const elapsed = w.since ? elapsedLabel(now - w.since) : "";

    if (compact) {
      return v_flex()
        .id(`wk-${w.address}`)
        .flex_1()
        .min_w(0)
        .relative()
        .rounded(10)
        .shadow_xs()
        .overflow_hidden()
        .bg(t.surface)
        .border_1()
        .border_color(isBlocked ? alpha(p.red, "85") : isWorking ? alpha(branchCol, "65") : alpha(t.border, "95"))
        .hover((el) => el.border_color(isWorking || isBlocked ? alpha(branchCol, "B0") : t.muted))
        .when(isWorking || isBlocked, (el) => el.child(cardTint(isBlocked ? p.red : branchCol, "12", 10)))
        .child(
          h_flex()
            .id(`wkh-${w.address}`)
            .px(9)
            .pt(8)
            .pb(5)
            .gap(5)
            .items_center()
            .justify_between()
            .cursor_pointer()
            .on_click(() => run("terminal.peek", { terminal: w.address }))
            .child(
              h_flex()
                .min_w(0)
                .items_center()
                .gap(5)
                .child(renderProgramIcon(w.program, w.template || w.app, 14, col))
                .child(div().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(w.name || w.address))
            )
            .child(
              h_flex()
                .flex_none()
                .items_center()
                .when(isWorking && effectsOn, (r) => r.child(svg(CHROME_ICON("spinner")).size(11).flex_none().text_color(branchCol).spin(900)))
                .when(isBlocked, (r) => r.child(div().size(6).rounded(3).bg(p.red).loop("opacity", { from: 0.25, to: 1, period: 600 })))
                .when(!isWorking && !isBlocked, (r) => r.child(uiIcon("check", 11, p.green)))
            )
        )
        .child(
          h_flex()
            .px(6)
            .py(4)
            .bg(alpha(t.background, "45"))
            .border_t(1)
            .border_color(alpha(t.border, "55"))
            .items_center()
            .justify_between()
            .gap(4)
            .child(this.badge(chipText, col))
            .child(
              h_flex()
                .gap(1)
                .child(this.ghostBtn(`sp-${w.address}`, "", t, () => run("terminal.keep", { terminal: w.address, place: "right" }), "pin"))
                .when(Boolean(brief), (r) => r.child(this.ghostBtn(`br-${w.address}`, "", t, () => this.openBriefPreview(brief), "file-text")))
                .when(isWorking, (r) => r.child(this.ghostBtn(`st-${w.address}`, "", t, () => hc(["interrupt", w.address]), "x", p.red)))
                .when(this.isCleanableWorker(w), (r) => r.child(this.ghostBtn(`cl-${w.address}`, "", t, (_e, cx) => this.cleanWorker(w.address, cx), "check", p.green)))
            )
        );
    }

    return v_flex()
      .id(`wk-${w.address}`)
      .w_full()
      .relative()
      .rounded(10)
      .shadow_xs()
      .overflow_hidden()
      .bg(t.surface)
      .border_1()
      .border_color(isBlocked ? alpha(p.red, "85") : isWorking ? alpha(branchCol, "60") : alpha(t.border, "95"))
      .hover((el) => el.border_color(isWorking || isBlocked ? alpha(branchCol, "B0") : t.muted))
      .when(isWorking || isBlocked, (el) => el.child(cardTint(isBlocked ? p.red : branchCol, "12", 10)))
      .child(
        h_flex()
          .id(`wkh-${w.address}`)
          .px(11)
          .pt(9)
          .pb(6)
          .gap(6)
          .items_center()
          .justify_between()
          .cursor_pointer()
          .on_click(() => run("terminal.peek", { terminal: w.address }))
          .child(
            h_flex()
              .min_w(0)
              .items_center()
              .gap(7)
              .child(renderProgramIcon(w.program, w.template || w.app, 15, col))
              .child(div().min_w(0).truncate().text_size(13).font_semibold().text_color(t.foreground).child(w.name || w.address))
              .child(this.badge(chipText, col))
          )
          .child(
            h_flex()
              .flex_none()
              .items_center()
              .gap(5)
              .when(isWorking && effectsOn, (r) => r.child(svg(CHROME_ICON("spinner")).size(11).flex_none().text_color(branchCol).spin(900)))
              .when(isBlocked, (r) => r.child(div().size(6).rounded(3).bg(p.red).loop("opacity", { from: 0.25, to: 1, period: 600 })))
              .when(!isWorking && !isBlocked, (r) => r.child(uiIcon("check", 11, p.green)))
              .child(div().text_size(11).font_medium().text_color(isWorking || isBlocked ? branchCol : t.dim).child(elapsed || (isBlocked ? s.stBlocked : isWorking ? s.stRunning : s.stDone)))
          )
      )
      .when(stuckIdle, (row) =>
        row.child(div().px(11).pb(4).text_size(11).font_medium().text_color(p.red).child(s.stuckWarn))
      )
      .when(wl.length > 0, (row) =>
        row.child(div().px(11).pb(5).truncate().text_size(11).text_color(t.dim).child(`${s.whitelist}: ${wl.slice(0, 3).join(", ")}`))
      )
      .child(
        h_flex()
          .px(6)
          .py(4)
          .bg(alpha(t.background, "45"))
          .border_t(1)
          .border_color(alpha(t.border, "55"))
          .items_center()
          .justify_between()
          .child(
            h_flex()
              .gap(2)
              .child(this.ghostBtn(`pk-${w.address}`, s.peek, t, () => run("terminal.peek", { terminal: w.address }), "search"))
              .child(this.ghostBtn(`sp-${w.address}`, s.split, t, () => run("terminal.keep", { terminal: w.address, place: "right" }), "pin"))
              .when(Boolean(brief), (r) => r.child(this.ghostBtn(`br-${w.address}`, s.brief, t, () => this.openBriefPreview(brief), "file-text")))
          )
          .child(
            h_flex()
              .gap(2)
              .when(stuckIdle, (r) => r.child(this.ghostBtn(`nd-${w.address}`, s.nudge, t, () => hc(["keys", w.address, "enter"]), null, p.amber)))
              .when(isWorking, (r) => r.child(this.ghostBtn(`st-${w.address}`, s.stop, t, () => hc(["interrupt", w.address]), "x", p.red)))
              .when(this.isCleanableWorker(w), (r) => r.child(this.ghostBtn(`cl-${w.address}`, s.clean, t, (_e, cx) => this.cleanWorker(w.address, cx), "check", p.green)))
          )
      );
  }

  renderCockpit(t, cx, ws) {
    const s = I18N[_frameLang];
    const { lead, workers, spacePanes } = ws;
    const STAGE_ORDER = { search: 0, arch: 1, impl: 2, review: 3, worker: 4 };
    const orderedWorkers = [...workers].sort((a, b) => (STAGE_ORDER[inferRole(a, this.customStages)] ?? 9) - (STAGE_ORDER[inferRole(b, this.customStages)] ?? 9));
    const dockedSet = new Set(spacePanes.map((p) => p.terminal).filter(Boolean));
    const hasDockedWorkers = workers.some((w) => dockedSet.has(w.address));
    const now = Date.now();
    const effectsOn = layoutOptions()?.stage_effects !== "off";

    const activeWhitelists = workers.filter((w) => inferRole(w, this.customStages) === "impl").flatMap(parseWhitelist);
    const untracked = this.gitFiles.filter((f) => f.untracked);
    const riskFiles = this.gitFiles
      .map((f) => ({
        ...f,
        isHighRisk: this.highRiskPaths.some((p) => matchPathPattern(f.path, p)),
        outOfWhitelist: activeWhitelists.length > 0 && !activeWhitelists.some((p) => matchPathPattern(f.path, p)),
      }))
      .filter((f) => f.isHighRisk || f.outOfWhitelist || f.untracked);
    const highRiskCount = riskFiles.filter((f) => f.isHighRisk).length;
    const outScopeCount = riskFiles.filter((f) => f.outOfWhitelist).length;

    const results = this.gates.map((g) => this.gateResults[g.id]).filter(Boolean);
    const passed = results.filter((r) => !r.running && r.code === 0).length;
    const failed = results.filter((r) => !r.running && r.code !== 0).length;
    const pct = this.gates.length ? Math.round((passed / this.gates.length) * 100) : 0;

    const heroCol = failed > 0 ? pal(t).red : passed > 0 && passed === this.gates.length ? pal(t).green : orderedWorkers.some((w) => w.status === "working") ? roleColor(inferRole(orderedWorkers.find((w) => w.status === "working"), this.customStages), t) : pal(t).cyan;

    return v_flex()
      .flex_1()
      .min_h(0)
      .relative()
      // Subtle top ambient aurora wash (breaks flat black void into atmospheric depth)
      .child(
        div()
          .absolute()
          .left(0)
          .right(0)
          .top(0)
          .h(120)
          .child(pathLayer(PATH_RECT, Background.linear_gradient(180, alpha(heroCol, "12"), alpha(t.background, "00"))))
      )
      .child(
        v_flex()
          .size_full()
          .overflow_y_scrollbar()
          .p(12)
          .gap(10)
          // 1. Asymmetric Luminous Hero Bento (Ring Gauge + Repo + Guard/Pipeline Micro-Tiles, or Task Contract)
          .child(this.renderHeroBento(t, cx, { passed, failed, riskFiles, highRiskCount, outScopeCount, untracked }))
          // 2. Center Stage: Interactive Standby Pipeline Blueprint (idle) OR Top-Down GPU S-Curve DAG (live!)
          .when(orderedWorkers.length === 0, (el) => el.child(this.renderStandbyBlueprint(t, cx)))
          .when(orderedWorkers.length > 0, (el) =>
            el.child(
              v_flex()
                .gap(8)
                .child(
                  h_flex()
                    .px(2)
                    .items_center()
                    .justify_between()
                    .child(div().text_size(11).font_semibold().text_color(t.dim).child(s.workersTitle(orderedWorkers.length)))
                    .child(
                      h_flex()
                        .gap(2)
                        .child(this.ghostBtn("tile-grid", s.tileGrid, t, () => this.tileAllWorkers(), "layers"))
                        .when(hasDockedWorkers, (r) => r.child(this.ghostBtn("park-grid", s.parkAll, t, () => this.parkAllWorkers(), "pin-off")))
                    )
                )
                .child((() => {
                  const p = pal(t);
                  const lang = _frameLang;
                  const zh = lang === "zh";
                  const workerMeta = orderedWorkers.map((w) => {
                    const role = inferRole(w, this.customStages);
                    const chipText = formatWorkerStageChip(w, role, lang);
                    const col = roleColor(role, t);
                    const isWorking = w.status === "working";
                    const stuckIdle = w.status === "idle" && (w.turn === 0 || w.turn === undefined) && w.since && (now - w.since > 20000);
                    const isBlocked = stuckIdle || w.status === "blocked" || w.status === "error";
                    const isLive = isWorking || isBlocked;
                    const branchCol = isBlocked ? p.red : isWorking ? col : p.green;
                    return { w, role, chipText, col, isWorking, stuckIdle, isBlocked, isLive, branchCol };
                  });

                  const stageDefs = (this.customStages || DEFAULT_STAGES).filter((st) => st.id !== "gate");
                  const stageOrder = [...stageDefs.map((st) => st.id), "worker"];
                  const stageTitles = new Map(stageDefs.map((st) => [st.id, typeof st.title === "string" ? st.title : (st.title?.[lang] || st.id)]));
                  const grouped = new Map();
                  for (const m of workerMeta) {
                    if (!grouped.has(m.role)) grouped.set(m.role, []);
                    grouped.get(m.role).push(m);
                  }
                  const orderedRoles = [
                    ...stageOrder.filter((id) => grouped.has(id)),
                    ...[...grouped.keys()].filter((id) => !stageOrder.includes(id)),
                  ];

                  const workingCount = workerMeta.filter((m) => m.isWorking).length;
                  const hasBlockedAny = workerMeta.some((m) => m.isBlocked);
                  const firstLive = workerMeta.find((m) => m.isWorking);
                  const rootColor = hasBlockedAny && workingCount === 0 ? p.red : firstLive ? firstLive.col : p.green;
                  const rootLayer = { id: "root", split: false, live: workingCount > 0 || hasBlockedAny, color: rootColor, items: [] };

                  const dagLayers = [
                    rootLayer,
                    ...orderedRoles.map((roleId) => {
                      const items = grouped.get(roleId);
                      const live = items.some((m) => m.isLive);
                      const blocked = items.some((m) => m.isBlocked);
                      const stageCol = blocked && !items.some((m) => m.isWorking) ? p.red : live ? roleColor(roleId, t) : p.green;
                      return { id: roleId, title: stageTitles.get(roleId) || roleId.toUpperCase(), split: items.length === 2, live, color: stageCol, items };
                    }),
                  ];

                  const dagChildren = [];
                  dagChildren.push(
                    h_flex()
                      .id("dag-root")
                      .relative()
                      .overflow_hidden()
                      .w_full()
                      .px(11)
                      .py(8)
                      .rounded(12)
                      .shadow_xs()
                      .bg(t.surface)
                      .border_1()
                      .border_color(rootLayer.live ? alpha(rootColor, "55") : alpha(t.foreground, "14"))
                      .items_center()
                      .justify_between()
                      .gap(8)
                      .when(rootLayer.live, (r) => r.child(cardTint(rootColor, "12", 12)))
                      .child(
                        h_flex()
                          .min_w(0)
                          .items_center()
                          .gap(8)
                          .child(
                            div()
                              .size(22)
                              .flex_none()
                              .rounded(11)
                              .bg(alpha(rootColor, "22"))
                              .border_1()
                              .border_color(alpha(rootColor, "85"))
                              .flex()
                              .items_center()
                              .justify_center()
                              .child(renderProgramIcon(lead?.program, lead?.app || "antigravity", 12, rootColor))
                          )
                          .child(div().truncate().text_size(13).font_semibold().text_color(t.foreground).child(lead?.program?.name || lead?.app || s.coordinatorRoot))
                          .when(workingCount > 1, (r) => r.child(this.badge(s.parallelCount(workingCount), rootColor)))
                      )
                      .child(div().flex_none().text_size(11).text_color(t.dim).child(lead?.address || ""))
                  );

                  for (let i = 1; i < dagLayers.length; i++) {
                    const prev = dagLayers[i - 1];
                    const cur = dagLayers[i];
                    dagChildren.push(this.renderDagConnector(`${prev.id}-${cur.id}`, prev, cur, t, effectsOn));
                    if (cur.items.length === 1) {
                      dagChildren.push(this.renderDagWorkerCard(cur.items[0], t, s, now, effectsOn, false));
                    } else if (cur.items.length === 2) {
                      dagChildren.push(
                        h_flex()
                          .id(`dag-pair-${cur.id}`)
                          .w_full()
                          .gap(8)
                          .items_stretch()
                          .child(this.renderDagWorkerCard(cur.items[0], t, s, now, effectsOn, true))
                          .child(this.renderDagWorkerCard(cur.items[1], t, s, now, effectsOn, true))
                      );
                    } else {
                      dagChildren.push(
                        v_flex()
                          .id(`dag-wave-${cur.id}`)
                          .w_full()
                          .p(8)
                          .gap(6)
                          .rounded(12)
                          .bg(alpha(cur.color, "0A"))
                          .border_1()
                          .border_color(alpha(cur.color, cur.live ? "45" : "28"))
                          .child(
                            h_flex()
                              .px(2)
                              .items_center()
                              .justify_between()
                              .child(
                                h_flex()
                                  .items_center()
                                  .gap(6)
                                  .child(div().size(6).rounded(3).bg(cur.color))
                                  .child(div().text_size(11).font_semibold().text_color(cur.color).child(`${cur.title} · ${cur.items.length} ${zh ? "并行" : "parallel"}`))
                              )
                          )
                          .children(cur.items.map((m) => this.renderDagWorkerCard(m, t, s, now, effectsOn, false)))
                      );
                    }
                  }
                  return v_flex().w_full().children(dagChildren);
                })())
            )
          )
          // 3. Segmented Luminous LED Gate Telemetry Bento
          .child(
            this.gates.length === 0
              ? h_flex()
                  .px(11)
                  .py(8)
                  .rounded(10)
                  .bg(alpha(t.surface, "75"))
                  .border_1()
                  .border_color(alpha(t.foreground, "10"))
                  .items_center()
                  .gap(7)
                  .child(uiIcon("circle-check", 12, t.dim))
                  .child(div().truncate().text_size(12).text_color(t.dim).child(s.noGates))
              : v_flex()
                  .relative()
                  .overflow_hidden()
                  .p(11)
                  .rounded(12)
                  .shadow_xs()
                  .bg(t.surface)
                  .border_1()
                  .border_color(failed > 0 ? alpha(pal(t).red, "45") : passed > 0 && passed === this.gates.length ? alpha(pal(t).green, "45") : alpha(t.foreground, "14"))
                  .gap(9)
                  .when(passed > 0 || failed > 0, (el) => el.child(cardTint(failed > 0 ? pal(t).red : pal(t).green, "0C", 12)))
                  .child(
                    h_flex()
                      .items_center()
                      .justify_between()
                      .child(
                        h_flex()
                          .items_center()
                          .gap(6)
                          .child(uiIcon("circle-check", 13, failed > 0 ? pal(t).red : passed > 0 ? pal(t).green : t.dim))
                          .child(div().text_size(11).font_semibold().text_color(t.dim).child(s.gatesTitle))
                      )
                      .child(div().text_size(12).font_semibold().text_color(failed > 0 ? pal(t).red : passed > 0 ? pal(t).green : t.dim).child(`${pct}%`))
                  )
                  .child(this.segmentedMeter(passed, failed, this.gates.length, t))
                  .child(
                    v_flex()
                      .gap(2)
                      .children(this.gates.map((g) => {
                        const p = pal(t);
                        const r = this.gateResults[g.id];
                        const ledCol = !r ? t.dim : r.running ? p.amber : r.code === 0 ? p.green : p.red;
                        const statusText = !r ? s.unverified : r.running ? s.running : r.code === 0 ? "EXIT 0" : `EXIT ${r.code}`;
                        const expanded = this.expandedGate === g.id;
                        return v_flex()
                          .id(`gl-${g.id}`)
                          .gap(4)
                          .child(
                            h_flex()
                              .px(6)
                              .py(5)
                              .rounded(7)
                              .hover((el) => el.bg(alpha(t.foreground, "08")))
                              .items_center()
                              .justify_between()
                              .gap(6)
                              .child(
                                h_flex()
                                  .id(`gt-${g.id}`)
                                  .flex_1()
                                  .min_w(0)
                                  .cursor_pointer()
                                  .items_center()
                                  .gap(8)
                                  .on_click((_e, cx) => { this.expandedGate = expanded ? null : g.id; cx.notify(); })
                                  .child(
                                    div()
                                      .size(6)
                                      .rounded(3)
                                      .flex_none()
                                      .bg(!r ? t.raised : ledCol)
                                      .border_1()
                                      .border_color(ledCol)
                                      .when(Boolean(r?.running) && effectsOn, (d) => d.loop("opacity", { from: 0.25, to: 1, period: 600 }))
                                  )
                                  .child(div().truncate().text_size(12).text_color(t.foreground).child(g.label))
                              )
                              .child(
                                h_flex()
                                  .items_center()
                                  .gap(4)
                                  .child(this.badge(statusText, ledCol))
                                  .child(this.ghostBtn(`rg-${g.id}`, s.run, t, (_e, cx) => this.runGate(g, cx)))
                              )
                          )
                          .when(expanded && Boolean(r?.output), (el) =>
                            el.child(div().p(8).rounded(7).bg(t.background).border_1().border_color(alpha(t.foreground, "12")).text_size(11).text_color(t.foreground).child(r.output))
                          );
                      }))
                  )
          )
          // 4. Smart Risk Detail Drawer (only shown when risk/untracked hits exist; clean state already lives in top Hero Bento!)
          .when(riskFiles.length > 0, (el) => {
            const p = pal(t);
            const rCol = highRiskCount > 0 ? p.red : p.amber;
            return el.child(
              v_flex()
                .relative()
                .overflow_hidden()
                .px(11)
                .py(8)
                .rounded(12)
                .bg(t.surface)
                .border_1()
                .border_color(alpha(rCol, "48"))
                .gap(7)
                .child(cardTint(rCol, "0E", 12))
                .child(
                  h_flex()
                    .items_center()
                    .justify_between()
                    .gap(6)
                    .child(
                      h_flex()
                        .id("risk-toggle")
                        .flex_1()
                        .min_w(0)
                        .cursor_pointer()
                        .items_center()
                        .gap(6)
                        .on_click((_e, cx) => { this.riskExpanded = !this.riskExpanded; cx.notify(); })
                        .child(div().size(6).rounded(3).flex_none().bg(rCol))
                        .child(div().truncate().text_size(12).font_medium().text_color(t.foreground).child(s.riskSummary(highRiskCount, outScopeCount, untracked.length)))
                        .child(uiIcon(this.riskExpanded ? "chevron-down" : "chevron-right", 12, t.dim))
                    )
                    .when(untracked.length > 0, (b) =>
                      b.child(this.ghostBtn("add-n", "git add -N", t, (_e, cx) => this.stageIntentNewFiles(cx), null, rCol))
                    )
                )
                .when(this.riskExpanded, (b) =>
                  b.child(
                    v_flex()
                      .pt(4)
                      .border_t(1)
                      .border_color(alpha(t.foreground, "12"))
                      .children(riskFiles.slice(0, 12).map((f, idx) =>
                        h_flex()
                          .id(`rf-${idx}`)
                          .py(4)
                          .when(idx > 0, (row) => row.border_t(1).border_color(alpha(t.foreground, "0B")))
                          .items_center()
                          .justify_between()
                          .gap(6)
                          .child(div().truncate().text_size(12).text_color(t.foreground).child(f.path))
                          .child(
                            h_flex()
                              .gap(4)
                              .when(f.isHighRisk, (r) => r.child(this.badge(s.highRisk, p.red)))
                              .when(f.outOfWhitelist, (r) => r.child(this.badge(s.outScope, p.amber)))
                              .when(f.untracked, (r) => r.child(this.badge(s.untrackedTag, p.cyan)))
                          )
                      ))
                  )
                )
            );
          })
      );
  }

  renderHandoff(t, cx, ws) {
    const s = I18N[_frameLang];
    const { workers } = ws;
    const results = this.gates.map((g) => this.gateResults[g.id]).filter(Boolean);
    const passed = results.filter((r) => !r.running && r.code === 0).length;
    const failed = results.filter((r) => !r.running && r.code !== 0).length;
    const gateSummary = results.length ? `${passed}/${this.gates.length}` : s.unverified;

    return v_flex()
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .p(12)
      .gap(12)
      .child(
        v_flex()
          .gap(7)
          .child(
            h_flex()
              .items_center()
              .justify_between()
              .child(div().text_size(12).font_semibold().text_color(t.dim).child(s.handoffSummaryTitle))
              .child(
                h_flex()
                  .px(7)
                  .py(2)
                  .gap(5)
                  .rounded(99)
                  .items_center()
                  .bg(alpha(this.handoffFlash ? t.accent : t.done, "20"))
                  .child(div().size(6).rounded(3).bg(this.handoffFlash ? t.accent : t.done))
                  .child(div().text_size(11).font_semibold().text_color(this.handoffFlash ? t.accent : t.done).child(this.handoffFlash || s.liveSync))
              )
          )
          .child(
            h_flex()
              .gap(7)
              .child(this.metricCard("git-branch", s.handoffBranch, this.gitBranch ? `${this.gitBranch}${this.gitHead ? ` · ${this.gitHead}` : ""}` : "-", t.foreground, t))
              .child(this.metricCard("file-text", s.handoffDiff, this.gitFiles.length, this.gitFiles.length > 0 ? t.working : t.muted, t))
          )
          .child(
            h_flex()
              .gap(7)
              .child(this.metricCard("circle-check", s.handoffGate, gateSummary, failed > 0 ? t.blocked : passed > 0 ? t.done : t.muted, t))
              .child(this.metricCard("terminal", s.handoffChildren, workers.length, workers.length > 0 ? t.accent : t.muted, t))
          )
      )
      .child(
        v_flex()
          .p(10)
          .rounded(8)
          .bg(t.surface)
          .border_1()
          .border_color(t.border)
          .gap(7)
          .child(this.healthBar(passed, failed, this.gates.length, t))
          .child(
            div()
              .id("toggle-raw-snap")
              .cursor_pointer()
              .text_size(12)
              .font_medium()
              .text_color(t.accent)
              .on_click((_e, cx) => { this.showRawSnapshot = !this.showRawSnapshot; cx.notify(); })
              .child(this.showRawSnapshot ? s.rawSnapshotHide : s.rawSnapshotShow)
          )
          .when(this.showRawSnapshot, (el) =>
            el.child(div().p(9).rounded(6).bg(t.background).border_1().border_color(t.border).text_size(12).text_color(t.foreground).child(this.buildHandoffText()))
          )
      )
      .child(
        v_flex()
          .gap(7)
          .child(div().text_size(12).font_semibold().text_color(t.dim).child(s.recentBriefsTitle(this.recentBriefs.length)))
          .when(this.recentBriefs.length === 0, (el) =>
            el.child(div().p(11).rounded(8).bg(t.surface).border_1().border_color(t.border).text_size(12).text_color(t.dim).child(s.noBriefs))
          )
          .when(this.recentBriefs.length > 0, (el) =>
            el.child(
              v_flex()
                .rounded(8)
                .bg(t.surface)
                .border_1()
                .border_color(t.border)
                .children(this.recentBriefs.map((fp, i) => {
                  const base = fp.split(/[\\/]/).pop() || fp;
                  return h_flex()
                    .id(`brief-item-${i}`)
                    .px(10)
                    .py(8)
                    .when(i > 0, (row) => row.border_t(1).border_color(t.border))
                    .cursor_pointer()
                    .hover((row) => row.bg(t.hover))
                    .items_center()
                    .justify_between()
                    .gap(6)
                    .on_click(() => this.openBriefPreview(fp))
                    .child(
                      h_flex()
                        .items_center()
                        .gap(7)
                        .child(uiIcon("file-text", 13, t.accent))
                        .child(div().text_size(12).text_color(t.foreground).child(base))
                    )
                    .child(uiIcon("chevron-right", 12, t.dim));
                }))
            )
          )
      );
  }

  renderFooter(t, cx, ws) {
    const s = I18N[_frameLang];
    if (this.tab === "handoff") {
      return h_flex()
        .w_full()
        .px(12)
        .py(8)
        .gap(6)
        .bg(t.chrome)
        .border_t(1)
        .border_color(alpha(t.foreground, "12"))
        .child(this.btn("ft-refresh", s.refresh, t, (_e, cx) => this.refreshHandoff(cx), false, false))
        .child(this.btn("ft-copy", s.copy, t, (_e, cx) => this.copyHandoff(cx), false, true, "file-text"))
        .child(this.btn("ft-open", s.openNewTab, t, (_e, cx) => this.openHandoffTab(cx), true, true, "terminal"));
    }
    return this.renderCommandIsland(t, cx, ws);
  }

  render(cx) {
    refreshFrameCache();
    const t = theme();
    const ws = this.getWorkspaceTerminals();
    return v_flex()
      .size_full()
      .text_size(13)
      .bg(t.background)
      .text_color(t.foreground)
      .track_focus(this.handle)
      .child(this.renderHeader(t, cx))
      .when(this.tab === "cockpit", (el) => el.child(this.renderCockpit(t, cx, ws)))
      .when(this.tab === "handoff", (el) => el.child(this.renderHandoff(t, cx, ws)))
      .child(this.renderFooter(t, cx, ws));
  }
}
