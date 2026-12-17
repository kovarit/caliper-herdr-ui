// Caliper Mission Cockpit — Precision Instrument Panel for Herdr (Direction A + B).
// Modules: Task Contract (<git-dir>/caliper-run.json + repo readiness LEDs), Interactive Quick Dispatch (hc run),
// Live Worker Matrix + Studio Grid tiling, Hardware LED Gate Matrix & Smart Risk Guard, Graphical Handoff.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import {
  spaces, panes, terminals, focused, home, settings,
  theme, run, hc, exec, readTextFile, writeTextFile, watchFolder,
  shared, setShared, notify, playSound, openOverlay,
  window, checking, nextCommand, layoutOptions,
} from "herdr";

const CHROME_ICON = (name) => `mods/workspace-chrome/${name}.svg`;
const SLIDE_MOTION = { duration: 240, easing: "ease-out" };

function alpha(hex, aa) {
  if (typeof hex !== "string" || !hex.startsWith("#")) return hex;
  if (hex.length === 7) return `${hex}${aa}`;
  if (hex.length === 9) return `${hex.slice(0, 7)}${aa}`;
  return hex;
}

function uiScale() {
  const s = settings() || {};
  const zoom = Number(s.zoom) || 1;
  const raw = Number(s.ui_font_size);
  const logicalBase = raw > 0 ? (raw > 14.5 && zoom > 1.05 ? raw / zoom : raw) : 13;
  return Math.max(0.92, Math.min(1.25, logicalBase / 13));
}
const fs = (px) => Math.round(px * uiScale() * 10) / 10;

function uiIcon(name, size, color) {
  return svg(CHROME_ICON(name)).size(Math.round(size * uiScale())).flex_none().text_color(color);
}

function renderProgramIcon(program, tplFallback, size, color) {
  const sz = Math.round(size * uiScale());
  if (program?.icon) {
    return program.tint
      ? svg(program.icon).size(sz).flex_none().text_color(color)
      : image(program.icon).w(sz).h(sz).flex_none();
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
    ? svg(path).size(sz).flex_none().text_color(color)
    : image(path).w(sz).h(sz).flex_none();
}

const DEFAULT_STAGES = [
  { id: "search", icon: "search",       tpl: "codex-search", tier: "low",    title: { zh: "调研", en: "Recon" } },
  { id: "arch",   icon: "layers",       tpl: "codex-arch",   tier: "high",   title: { zh: "挑刺", en: "Arch" } },
  { id: "impl",   icon: "terminal",     tpl: "codex-impl",   tier: "medium", title: { zh: "施工", en: "Impl" } },
  { id: "review", icon: "git-compare",  tpl: "codex-review", tier: "medium", title: { zh: "审查", en: "Review" } },
  { id: "gate",   icon: "circle-check", tpl: null,           tier: "verify", title: { zh: "门禁", en: "Gate" } },
];

const LAUNCH_ROLES = [
  { id: "search", tpl: "codex-search", tier: "low",    zh: "调研", en: "Search" },
  { id: "arch",   tpl: "codex-arch",   tier: "high",   zh: "挑刺", en: "Arch" },
  { id: "impl",   tpl: "codex-impl",   tier: "medium", zh: "施工", en: "Impl" },
  { id: "review", tpl: "codex-review", tier: "medium", zh: "审查", en: "Review" },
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
    modeLead: "→ 主控",
    modeDirect: "旁路",
    dispatchPlaceholderLead: "给主控下达 Caliper 任务，点下方角色路由...",
    dispatchPlaceholderDirect: "主控忙时旁路快查（自动回传主控）...",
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
    modeLead: "-> Lead",
    modeDirect: "Bypass",
    dispatchPlaceholderLead: "Route Caliper task to coordinator...",
    dispatchPlaceholderDirect: "Bypass spawn (auto-callbacks lead)...",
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

function inferRoleBadge(t) {
  const lbl = t.labels?.["caliper.role"] || t.labels?.role;
  if (lbl) return String(lbl).trim().toUpperCase();
  return inferRole(t).toUpperCase();
}

function inferRole(t, customStages = null) {
  const raw = String(t.labels?.["caliper.role"] || t.labels?.role || "").trim().toLowerCase();
  if (raw && Array.isArray(customStages)) {
    const customHit = customStages.find((st) => raw === st.id || raw.startsWith(`${st.id}-`) || raw.startsWith(`${st.id}_`));
    if (customHit) return customHit.id;
  }
  const src = raw || `${t.template || ""} ${t.name || ""}`.toLowerCase();
  if (/(^|[-_:\s])(search|recon)\b/.test(src) || src.includes("search")) return "search";
  if (/(^|[-_:\s])arch\b/.test(src) || src.includes("arch")) return "arch";
  if (/(^|[-_:\s])review\b/.test(src) || src.includes("review")) return "review";
  if (/(^|[-_:\s])impl\b/.test(src) || src.includes("impl")) return "impl";
  if (/(^|[-_:\s])gate\b/.test(src)) return "gate";
  return raw ? (raw.split(/[-_:\s]/)[0] || raw) : "worker";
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
  if (status === "working") return t.working;
  if (status === "blocked" || status === "error") return t.blocked;
  if (status === "done") return t.done;
  return t.idle;
}

function roleColor(role, t) {
  if (role === "search") return t.ansi6 || t.accent;
  if (role === "arch") return t.ansi5 || t.accent;
  if (role === "impl") return t.working;
  if (role === "review") return t.done;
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
  const plat = window()?.platform;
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
    this.dispatchInput.on("submit", (_e, cx) => this.quickSpawn(LAUNCH_ROLES[0], cx));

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

    cx.timer.every(3500, (cx) => {
      if (window()?.visible === false) return;
      this.checkAlerts();
      const { cwd, on } = activeContext();
      const nextKey = JSON.stringify([on ?? null, cwd]);
      if (cwd && nextKey !== this.contextKey) {
        this.syncRepo(cx, true);
      } else {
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
        if (window()?.visible !== false) {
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
      const plat = window()?.platform;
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
    setShared("caliper.summary", {
      stages,
      custom: Boolean(this.customStages),
      gateLeds,
      gateTotal: this.gates.length,
      gatePassed: results.filter((r) => !r.running && r.code === 0).length,
      gateFailed: results.filter((r) => !r.running && r.code !== 0).length,
      working: workers.filter((w) => w.status === "working").length,
      blocked: workers.filter((w) => w.status === "blocked" || w.status === "error").length,
    });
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

  quickSpawn(roleSpec, cx) {
    const lang = currentLang();
    const zh = lang === "zh";
    const s = I18N[lang];
    const prompt = (this.dispatchText || "").trim();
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
    const plat = window()?.platform;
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
      .text_size(fs(10.5))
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
      .text_size(fs(12))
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
      .text_size(fs(12))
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
      .text_size(fs(11))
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

  healthBar(passed, failed, total, t) {
    const safeTotal = Math.max(1, total);
    const passW = Math.round((this.barWidth * passed) / safeTotal);
    const failW = Math.round((this.barWidth * failed) / safeTotal);
    return h_flex()
      .w_full()
      .h(6)
      .rounded(3)
      .overflow_hidden()
      .bg(t.background)
      .on_size_change((sz) => { if (sz?.width > 40) this.barWidth = Math.round(sz.width); })
      .child(div().id("hb-pass").h(6).w(passW).bg(t.done).transition("width", SLIDE_MOTION))
      .child(div().id("hb-fail").h(6).w(failW).bg(t.blocked).transition("width", SLIDE_MOTION));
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
          .child(div().text_size(fs(11)).text_color(t.dim).child(label))
      )
      .child(div().text_size(fs(14)).font_semibold().text_color(color).child(String(value)));
  }

  renderHeader(t, cx) {
    const s = I18N[currentLang()];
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
          .text_size(fs(12))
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

  renderContractOrReadiness(t, cx) {
    const s = I18N[currentLang()];
    const rc = this.runContract;

    if (rc) {
      const p0 = Number(rc.p0 || 0);
      const p1 = Number(rc.p1 || 0);
      const wl = Array.isArray(rc.whitelist) ? rc.whitelist : [];
      return v_flex()
        .p(11)
        .rounded(9)
        .bg(alpha(t.accent, "10"))
        .border_1()
        .border_color(alpha(t.accent, "55"))
        .gap(8)
        .child(
          h_flex()
            .items_center()
            .justify_between()
            .child(
              h_flex()
                .items_center()
                .gap(6)
                .child(div().size(7).rounded(4).bg(t.accent))
                .child(div().text_size(fs(11)).font_semibold().text_color(t.accent).child(s.contractTitle))
            )
            .when(Boolean(rc.playbook), (el) => el.child(this.badge(String(rc.playbook), t.accent)))
        )
        .when(Boolean(rc.goal), (el) =>
          el.child(div().text_size(fs(12.5)).font_semibold().text_color(t.foreground).child(String(rc.goal)))
        )
        // Precision P0 / P1 / Baseline Instrument Counters
        .child(
          h_flex()
            .gap(6)
            .child(this.metricCard("x", "P0", p0, p0 > 0 ? t.blocked : t.done, t))
            .child(this.metricCard("clock", "P1", p1, p1 > 0 ? t.working : t.done, t))
            .when(Boolean(rc.metric), (el) => el.child(this.metricCard("layers", rc.metric.name || "Delta", rc.metric.value || "-", t.accent, t)))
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

    // Repo Readiness Instrument (hardware LEDs for AGENTS.md & .caliper/pipeline.json)
    return v_flex()
      .p(10)
      .rounded(9)
      .bg(t.surface)
      .border_1()
      .border_color(t.border)
      .gap(8)
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .child(div().text_size(fs(11)).font_semibold().text_color(t.dim).child(s.readinessTitle))
          .when(!this.customStages, (el) =>
            el.child(this.miniBtn("init-pipe", s.initPipeBtn, t, (_e, cx) => this.initCustomPipelineFile(cx), "plus"))
          )
      )
      .child(
        h_flex()
          .gap(6)
          .child(
            h_flex()
              .flex_1()
              .px(8)
              .py(6)
              .gap(6)
              .rounded(6)
              .bg(t.background)
              .border_1()
              .border_color(t.border)
              .items_center()
              .child(div().size(7).rounded(4).bg(this.hasAgentsMd ? t.done : t.dim))
              .child(div().text_size(fs(11.5)).font_medium().text_color(this.hasAgentsMd ? t.foreground : t.dim).child(s.agentsReady))
          )
          .child(
            h_flex()
              .flex_1()
              .px(8)
              .py(6)
              .gap(6)
              .rounded(6)
              .bg(t.background)
              .border_1()
              .border_color(t.border)
              .items_center()
              .child(div().size(7).rounded(4).bg(this.customStages ? t.accent : t.muted))
              .child(div().text_size(fs(11.5)).font_medium().text_color(this.customStages ? t.foreground : t.muted).child(this.customStages ? s.customPipe : s.defaultPipe))
          )
      );
  }

  renderQuickDispatch(t, cx) {
    const lang = currentLang();
    const s = I18N[lang];
    const isLead = this.dispatchMode === "lead";
    return v_flex()
      .p(10)
      .rounded(9)
      .bg(t.surface)
      .border_1()
      .border_color(t.border)
      .gap(8)
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .child(div().text_size(fs(11)).font_semibold().text_color(t.dim).child(s.dispatchTitle))
          .child(
            h_flex()
              .p(2)
              .gap(2)
              .rounded(6)
              .bg(t.background)
              .border_1()
              .border_color(t.border)
              .child(
                div()
                  .id("dm-lead")
                  .px(6)
                  .py(2)
                  .rounded(4)
                  .cursor_pointer()
                  .text_size(fs(10.5))
                  .font_medium()
                  .when(isLead, (el) => el.bg(alpha(t.accent, "24")))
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
                  .text_size(fs(10.5))
                  .font_medium()
                  .when(!isLead, (el) => el.bg(alpha(t.working, "24")))
                  .text_color(!isLead ? t.working : t.dim)
                  .on_click((_e, cx) => { this.dispatchMode = "direct"; cx.notify(); })
                  .child(s.modeDirect)
              )
          )
      )
      .child(
        div()
          .id("dispatch-input-box")
          .w_full()
          .h(32)
          .px(9)
          .flex()
          .items_center()
          .rounded(7)
          .bg(t.background)
          .border_1()
          .border_color(this.typing ? t.accent : t.border)
          .cursor_text()
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .child(Input.new(this.dispatchInput).h_full().text_size(fs(12)).text_color(t.foreground))
      )
      .child(
        h_flex()
          .w_full()
          .gap(5)
          .children(LAUNCH_ROLES.map((r) =>
            h_flex()
              .id(`launch-${r.id}`)
              .flex_1()
              .py(5)
              .px(5)
              .gap(4)
              .rounded(6)
              .cursor_pointer()
              .items_center()
              .justify_center()
              .bg(t.raised)
              .border_1()
              .border_color(t.border)
              .hover((el) => el.bg(t.hover).border_color(roleColor(r.id, t)))
              .on_click((_e, cx) => this.quickSpawn(r, cx))
              .on_mouse_down("right", (_e, cx) => this.openTemplatePreview(r.tpl, cx))
              .child(renderProgramIcon(null, r.tpl, 13, roleColor(r.id, t)))
              .child(div().text_size(fs(11.5)).font_medium().text_color(t.foreground).child(lang === "zh" ? r.zh : r.en))
          ))
      );
  }

  renderCockpit(t, cx, ws) {
    const s = I18N[currentLang()];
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

    return v_flex()
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .p(12)
      .gap(11)
      // 1. Task Contract OR Repo Readiness LEDs
      .child(this.renderContractOrReadiness(t, cx))
      // 2. Interactive Quick Dispatch Launcher
      .child(this.renderQuickDispatch(t, cx))
      // 3. Live Worker Flow Tree (Coordinator -> connected vertical signal trunk -> workers)
      .child(
        v_flex()
          .gap(7)
          .child(
            h_flex()
              .items_center()
              .justify_between()
              .child(div().text_size(fs(11)).font_semibold().text_color(t.dim).child(s.workersTitle(orderedWorkers.length)))
              .when(orderedWorkers.length > 0, (el) =>
                el.child(
                  h_flex()
                    .gap(4)
                    .child(this.miniBtn("tile-grid", s.tileGrid, t, () => this.tileAllWorkers(), "layers"))
                    .when(hasDockedWorkers, (r) => r.child(this.miniBtn("park-grid", s.parkAll, t, () => this.parkAllWorkers(), "pin-off")))
                )
              )
          )
          .when(orderedWorkers.length === 0, (el) =>
            el.child(
              h_flex()
                .px(10)
                .py(8)
                .gap(7)
                .rounded(8)
                .bg(t.surface)
                .border_1()
                .border_color(t.border)
                .items_center()
                .child(div().size(6).rounded(3).bg(t.dim))
                .child(div().text_size(fs(11.5)).text_color(t.dim).child(s.idleWorkers))
            )
          )
          .when(orderedWorkers.length > 0, (el) => {
            const BUS_X = 11;
            const NODE_Y = 22;
            const workerMeta = orderedWorkers.map((w) => {
              const role = inferRole(w, this.customStages);
              const badgeText = inferRoleBadge(w);
              const col = roleColor(role, t);
              const isWorking = w.status === "working";
              const stuckIdle = w.status === "idle" && (w.turn === 0 || w.turn === undefined) && w.since && (now - w.since > 20000);
              const isBlocked = stuckIdle || w.status === "blocked" || w.status === "error";
              const isDone = !isWorking && !isBlocked;
              const branchCol = isBlocked ? t.blocked : isWorking ? col : t.done;
              return { w, role, badgeText, col, isWorking, stuckIdle, isBlocked, isDone, branchCol };
            });
            let lastLiveIdx = -1;
            let lastDoneIdx = -1;
            workerMeta.forEach((m, i) => {
              if (m.isWorking || m.isBlocked) lastLiveIdx = i;
              if (m.isDone) lastDoneIdx = i;
            });
            const workingCount = workerMeta.filter((m) => m.isWorking).length;
            const hasBlockedAny = workerMeta.some((m) => m.isBlocked);
            const firstLive = workerMeta.find((m) => m.isWorking);
            const activeBusCol = hasBlockedAny && workingCount === 0 ? t.blocked : (firstLive ? firstLive.col : t.accent);
            const anyLive = lastLiveIdx >= 0;
            const rootTrunkCol = anyLive ? alpha(activeBusCol, "90") : lastDoneIdx >= 0 ? alpha(t.done, "55") : t.border;

            return el.child(
              v_flex()
                // Coordinator Root Header (shares exact w(24) bus column + BUS_X=11 with all worker rows)
                .child(
                  h_flex()
                    .items_stretch()
                    .child(
                      div()
                        .w(24)
                        .flex_none()
                        .relative()
                        .child(
                          div()
                            .absolute()
                            .left(3)
                            .top(1)
                            .size(18)
                            .rounded(9)
                            .bg(alpha(anyLive ? activeBusCol : t.accent, "22"))
                            .border_1()
                            .border_color(anyLive ? activeBusCol : t.accent)
                            .flex()
                            .items_center()
                            .justify_center()
                            .child(renderProgramIcon(lead?.program, lead?.app || "antigravity", 10, anyLive ? activeBusCol : t.accent))
                        )
                        .child(
                          div()
                            .absolute()
                            .left(BUS_X)
                            .top(19)
                            .bottom(0)
                            .w(2)
                            .overflow_hidden()
                            .bg(rootTrunkCol)
                            .when(anyLive && effectsOn, (tr) =>
                              tr.child(div().id("root-sig").absolute().left(0).w(2).h(8).bg(activeBusCol).loop("top", { from: -8, to: 18, period: 800 }))
                            )
                        )
                    )
                    .child(
                      h_flex()
                        .flex_1()
                        .min_w(0)
                        .pt(2)
                        .pb(8)
                        .items_center()
                        .justify_between()
                        .gap(6)
                        .child(
                          h_flex()
                            .min_w(0)
                            .items_center()
                            .gap(6)
                            .child(div().truncate().text_size(fs(11.5)).font_semibold().text_color(t.foreground).child(`${s.coordinatorRoot} · ${lead?.program?.name || lead?.app || "Lead"}`))
                            .when(workingCount > 1, (r) => r.child(this.badge(s.parallelCount(workingCount), activeBusCol)))
                        )
                        .child(div().flex_none().text_size(fs(10.5)).text_color(t.dim).child(lead?.address || ""))
                    )
                )
                // Connected Worker Branches (seamless continuous bus + circuit junction nodes)
                .children(workerMeta.map((m, idx) => {
                  const { w, badgeText, col, isWorking, stuckIdle, isBlocked, branchCol } = m;
                  const isLast = idx === workerMeta.length - 1;
                  const wl = parseWhitelist(w);
                  const brief = w.labels?.["caliper.brief"];
                  const elapsed = w.since ? elapsedLabel(now - w.since) : "";

                  // Continuity invariant: row[i].outLive === row[i+1].inLive (zero seam between cards!)
                  const trunkInLive = idx <= lastLiveIdx;
                  const trunkOutLive = !isLast && idx < lastLiveIdx;
                  const trunkInDone = !trunkInLive && idx <= lastDoneIdx;
                  const trunkOutDone = !isLast && !trunkOutLive && idx < lastDoneIdx;
                  const inCol = trunkInLive ? alpha(activeBusCol, "90") : trunkInDone ? alpha(t.done, "55") : t.border;
                  const outCol = trunkOutLive ? alpha(activeBusCol, "90") : trunkOutDone ? alpha(t.done, "55") : t.border;
                  const elbowCol = isWorking || isBlocked ? alpha(branchCol, "95") : alpha(t.done, "55");
                  const statusLabel = isBlocked ? s.stBlocked : isWorking ? s.stRunning : s.stDone;

                  return h_flex()
                    .id(`wtree-${w.address}`)
                    .items_stretch()
                    // Precision Signal Bus Gutter (w=24, centerline x=11..13, junction at y=NODE_Y)
                    .child(
                      div()
                        .w(24)
                        .flex_none()
                        .relative()
                        // Top vertical bus segment (y=0..NODE_Y)
                        .child(
                          div()
                            .absolute()
                            .left(BUS_X)
                            .top(0)
                            .w(2)
                            .h(NODE_Y)
                            .overflow_hidden()
                            .bg(inCol)
                            .when(trunkInLive && effectsOn, (tr) =>
                              tr.child(div().id(`tin-${w.address}`).absolute().left(0).w(2).h(10).bg(activeBusCol).loop("top", { from: -10, to: NODE_Y, period: 780 }))
                            )
                        )
                        // Bottom vertical bus continuation (y=NODE_Y..bottom) for non-last children
                        .when(!isLast, (tr) =>
                          tr.child(
                            div()
                              .absolute()
                              .left(BUS_X)
                              .top(NODE_Y)
                              .bottom(0)
                              .w(2)
                              .overflow_hidden()
                              .bg(outCol)
                              .when(trunkOutLive && effectsOn, (f) =>
                                f.child(div().id(`tout-${w.address}`).absolute().left(0).w(2).h(16).bg(activeBusCol).loop("top", { from: -16, to: 84, period: 820 }))
                              )
                          )
                        )
                        // Horizontal branch wire (x=BUS_X+1 .. 24, touches card left accent bar)
                        .child(
                          div()
                            .absolute()
                            .left(BUS_X + 1)
                            .top(NODE_Y - 1)
                            .w(24 - (BUS_X + 1))
                            .h(2)
                            .overflow_hidden()
                            .bg(elbowCol)
                            .when(isWorking && effectsOn, (eb) =>
                              eb.child(div().id(`eb-${w.address}`).absolute().top(0).w(6).h(2).bg(branchCol).loop("left", { from: -6, to: 13, period: 650 }))
                            )
                        )
                        // Circuit junction node dot centered right over the T/L intersection
                        .child(
                          div()
                            .id(`ndot-${w.address}`)
                            .absolute()
                            .left(BUS_X - 3)
                            .top(NODE_Y - 4)
                            .size(8)
                            .rounded(4)
                            .bg(branchCol)
                            .border_1()
                            .border_color(t.background)
                            .when(isWorking && effectsOn, (d) => d.loop("opacity", { from: 0.45, to: 1, period: 900 }))
                        )
                    )
                    // Worker Card (items_stretch so the 3px left status bar renders full height!)
                    .child(
                      v_flex()
                        .flex_1()
                        .min_w(0)
                        .pb(isLast ? 0 : 7)
                        .child(
                          h_flex()
                            .id(`wk-${w.address}`)
                            .items_stretch()
                            .overflow_hidden()
                            .rounded(8)
                            .bg(isWorking ? alpha(branchCol, "12") : isBlocked ? alpha(t.blocked, "12") : t.surface)
                            .border_1()
                            .border_color(isBlocked ? t.blocked : isWorking ? alpha(branchCol, "85") : t.border)
                            .child(
                              div()
                                .w(3)
                                .flex_none()
                                .bg(branchCol)
                                .when(isWorking && effectsOn, (b) => b.loop("opacity", { from: 0.4, to: 1, period: 1000 }))
                            )
                            .child(
                              v_flex()
                                .flex_1()
                                .min_w(0)
                                .px(10)
                                .py(8)
                                .gap(6)
                                .child(
                                  h_flex()
                                    .items_center()
                                    .justify_between()
                                    .gap(6)
                                    .child(
                                      h_flex()
                                        .min_w(0)
                                        .items_center()
                                        .gap(6)
                                        .child(renderProgramIcon(w.program, w.template || w.app, 14, col))
                                        .child(div().min_w(0).truncate().text_size(fs(12)).font_semibold().text_color(t.foreground).child(w.name || w.address))
                                        .child(this.badge(badgeText, col))
                                    )
                                    .child(
                                      h_flex()
                                        .flex_none()
                                        .items_center()
                                        .gap(5)
                                        .child(
                                          h_flex()
                                            .items_center()
                                            .gap(4)
                                            .child(div().size(5).rounded(3).bg(branchCol))
                                            .child(div().text_size(fs(10.5)).font_medium().text_color(branchCol).child(statusLabel))
                                        )
                                        .when(Boolean(elapsed), (r) => r.child(div().text_size(fs(10.5)).text_color(t.dim).child(elapsed)))
                                    )
                                )
                                .when(stuckIdle, (row) => row.child(div().text_size(fs(11)).font_medium().text_color(t.blocked).child(s.stuckWarn)))
                                .when(wl.length > 0, (row) => row.child(div().truncate().text_size(fs(11)).text_color(t.muted).child(`${s.whitelist}: ${wl.slice(0, 3).join(", ")}`)))
                                .child(
                                  h_flex()
                                    .gap(4)
                                    .child(this.miniBtn(`pk-${w.address}`, s.peek, t, () => run("terminal.peek", { terminal: w.address }), "search"))
                                    .child(this.miniBtn(`sp-${w.address}`, s.split, t, () => run("terminal.keep", { terminal: w.address, place: "right" }), "pin"))
                                    .when(Boolean(brief), (r) => r.child(this.miniBtn(`br-${w.address}`, s.brief, t, () => this.openBriefPreview(brief), "file-text")))
                                    .when(isWorking, (r) => r.child(this.miniBtn(`st-${w.address}`, s.stop, t, () => hc(["interrupt", w.address]), "x")))
                                    .when(stuckIdle, (r) => r.child(this.miniBtn(`nd-${w.address}`, s.nudge, t, () => hc(["keys", w.address, "enter"]))))
                                    .when(this.isCleanableWorker(w), (r) => r.child(this.miniBtn(`cl-${w.address}`, s.clean, t, (_e, cx) => this.cleanWorker(w.address, cx), "check")))
                                )
                            )
                        )
                    );
                }))
            );
          })
      )
      // 4. Hardware LED Gate Matrix
      .child(
        v_flex()
          .p(10)
          .rounded(9)
          .bg(t.surface)
          .border_1()
          .border_color(t.border)
          .gap(8)
          .child(
            h_flex()
              .items_center()
              .justify_between()
              .child(
                h_flex()
                  .items_center()
                  .gap(6)
                  .child(uiIcon("circle-check", 13, failed > 0 ? t.blocked : passed > 0 ? t.done : t.dim))
                  .child(div().text_size(fs(11)).font_semibold().text_color(t.dim).child(s.gatesTitle))
              )
              .child(div().text_size(fs(12)).font_semibold().text_color(failed > 0 ? t.blocked : passed > 0 ? t.done : t.dim).child(`${pct}%`))
          )
          .child(this.healthBar(passed, failed, this.gates.length, t))
          .when(this.gates.length === 0, (el) => el.child(div().text_size(fs(11.5)).text_color(t.dim).child(s.noGates)))
          .children(this.gates.map((g) => {
            const r = this.gateResults[g.id];
            const ledCol = !r ? t.dim : r.running ? t.working : r.code === 0 ? t.done : t.blocked;
            const statusText = !r ? s.unverified : r.running ? s.running : r.code === 0 ? "EXIT 0" : `EXIT ${r.code}`;
            const expanded = this.expandedGate === g.id;
            return v_flex()
              .id(`gl-${g.id}`)
              .gap(5)
              .child(
                h_flex()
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
                      .gap(7)
                      .on_click((_e, cx) => { this.expandedGate = expanded ? null : g.id; cx.notify(); })
                      .child(
                        div()
                          .size(7)
                          .rounded(4)
                          .flex_none()
                          .bg(!r ? t.raised : ledCol)
                          .border_1()
                          .border_color(ledCol)
                          .when(Boolean(r?.running) && effectsOn, (d) => d.loop("opacity", { from: 0.25, to: 1, period: 600 }))
                      )
                      .child(div().truncate().text_size(fs(12)).text_color(t.foreground).child(g.label))
                  )
                  .child(
                    h_flex()
                      .items_center()
                      .gap(5)
                      .child(this.badge(statusText, ledCol))
                      .child(this.miniBtn(`rg-${g.id}`, s.run, t, (_e, cx) => this.runGate(g, cx)))
                  )
              )
              .when(expanded && Boolean(r?.output), (el) =>
                el.child(div().p(8).rounded(6).bg(t.background).border_1().border_color(t.border).text_size(fs(11)).text_color(t.foreground).child(r.output))
              );
          }))
      )
      // 5. Collapsible Smart Risk Strip (compact 1-row summary by default, expands on click!)
      .child(
        v_flex()
          .gap(6)
          .when(riskFiles.length === 0, (el) =>
            el.child(
              h_flex()
                .px(10)
                .py(7)
                .gap(7)
                .rounded(8)
                .bg(alpha(t.done, "12"))
                .border_1()
                .border_color(alpha(t.done, "40"))
                .items_center()
                .child(uiIcon("check", 12, t.done))
                .child(div().text_size(fs(11.5)).text_color(t.done).child(s.riskClean))
            )
          )
          .when(riskFiles.length > 0, (el) =>
            el.child(
              v_flex()
                .px(10)
                .py(8)
                .rounded(9)
                .bg(t.surface)
                .border_1()
                .border_color(highRiskCount > 0 ? alpha(t.blocked, "65") : alpha(t.working, "65"))
                .gap(7)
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
                        .child(div().size(7).rounded(4).flex_none().bg(highRiskCount > 0 ? t.blocked : t.working))
                        .child(div().truncate().text_size(fs(11.5)).font_medium().text_color(t.foreground).child(s.riskSummary(highRiskCount, outScopeCount, untracked.length)))
                        .child(uiIcon(this.riskExpanded ? "chevron-down" : "chevron-right", 12, t.dim))
                    )
                    .when(untracked.length > 0, (b) =>
                      b.child(this.miniBtn("add-n", "git add -N", t, (_e, cx) => this.stageIntentNewFiles(cx)))
                    )
                )
                .when(this.riskExpanded, (b) =>
                  b.child(
                    v_flex()
                      .pt(4)
                      .border_t(1)
                      .border_color(t.border)
                      .children(riskFiles.slice(0, 12).map((f, idx) =>
                        h_flex()
                          .id(`rf-${idx}`)
                          .py(4)
                          .when(idx > 0, (row) => row.border_t(1).border_color(t.border))
                          .items_center()
                          .justify_between()
                          .gap(6)
                          .child(div().truncate().text_size(fs(11.5)).text_color(t.foreground).child(f.path))
                          .child(
                            h_flex()
                              .gap(4)
                              .when(f.isHighRisk, (r) => r.child(this.badge(s.highRisk, t.blocked)))
                              .when(f.outOfWhitelist, (r) => r.child(this.badge(s.outScope, t.working)))
                              .when(f.untracked, (r) => r.child(this.badge(s.untrackedTag, t.accent)))
                          )
                      ))
                  )
                )
            )
          )
      );
  }

  renderHandoff(t, cx, ws) {
    const s = I18N[currentLang()];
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
              .child(div().text_size(fs(11)).font_semibold().text_color(t.dim).child(s.handoffSummaryTitle))
              .child(
                h_flex()
                  .px(7)
                  .py(2)
                  .gap(5)
                  .rounded(99)
                  .items_center()
                  .bg(alpha(this.handoffFlash ? t.accent : t.done, "20"))
                  .child(div().size(6).rounded(3).bg(this.handoffFlash ? t.accent : t.done))
                  .child(div().text_size(fs(10.5)).font_semibold().text_color(this.handoffFlash ? t.accent : t.done).child(this.handoffFlash || s.liveSync))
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
              .text_size(fs(11.5))
              .font_medium()
              .text_color(t.accent)
              .on_click((_e, cx) => { this.showRawSnapshot = !this.showRawSnapshot; cx.notify(); })
              .child(this.showRawSnapshot ? s.rawSnapshotHide : s.rawSnapshotShow)
          )
          .when(this.showRawSnapshot, (el) =>
            el.child(div().p(9).rounded(6).bg(t.background).border_1().border_color(t.border).text_size(fs(11.5)).text_color(t.foreground).child(this.buildHandoffText()))
          )
      )
      .child(
        v_flex()
          .gap(7)
          .child(div().text_size(fs(11)).font_semibold().text_color(t.dim).child(s.recentBriefsTitle(this.recentBriefs.length)))
          .when(this.recentBriefs.length === 0, (el) =>
            el.child(div().p(11).rounded(8).bg(t.surface).border_1().border_color(t.border).text_size(fs(11.5)).text_color(t.dim).child(s.noBriefs))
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
                        .child(div().text_size(fs(11.5)).text_color(t.foreground).child(base))
                    )
                    .child(uiIcon("chevron-right", 12, t.dim));
                }))
            )
          )
      );
  }

  renderFooter(t, cx, ws) {
    const s = I18N[currentLang()];
    const { workers } = ws;
    const doneCount = workers.filter((w) => this.isCleanableWorker(w)).length;

    if (this.tab === "handoff") {
      return h_flex()
        .w_full()
        .px(12)
        .py(8)
        .gap(6)
        .bg(t.chrome)
        .border_t(1)
        .border_color(t.border)
        .child(this.btn("ft-refresh", s.refresh, t, (_e, cx) => this.refreshHandoff(cx), false, false))
        .child(this.btn("ft-copy", s.copy, t, (_e, cx) => this.copyHandoff(cx), false, true, "file-text"))
        .child(this.btn("ft-open", s.openNewTab, t, (_e, cx) => this.openHandoffTab(cx), true, true, "terminal"));
    }
    return h_flex()
      .w_full()
      .px(12)
      .py(8)
      .gap(6)
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .child(this.btn("ft-gates", this.runningGates ? s.running : s.runAll, t, (_e, cx) => this.runAllGates(cx), true, true, "circle-check"))
      .child(this.btn("ft-clean", s.cleanDone(doneCount), t, (_e, cx) => this.cleanDoneWorkers(cx), false, true));
  }

  render(cx) {
    const t = theme();
    const { cwd, on } = activeContext();
    const nextKey = JSON.stringify([on ?? null, cwd]);
    if (!checking() && cwd && nextKey !== this.contextKey) {
      this.syncRepo(cx, true);
    }
    const ws = this.getWorkspaceTerminals();
    return v_flex()
      .size_full()
      .bg(t.background)
      .text_color(t.foreground)
      .track_focus(this.handle)
      .child(this.renderHeader(t, cx))
      .when(this.tab === "cockpit", (el) => el.child(this.renderCockpit(t, cx, ws)))
      .when(this.tab === "handoff", (el) => el.child(this.renderHandoff(t, cx, ws)))
      .child(this.renderFooter(t, cx, ws));
  }
}
