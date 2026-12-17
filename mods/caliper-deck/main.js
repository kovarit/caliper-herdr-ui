// Caliper Deck — Native GPUI Visual Cockpit for Herdr.
// Features: Global ui_font_size sync, translucent tinted glass badges, native Lucide SVG icons,
// dual-beam vertical signal-flow bus, visual gate health bar, graphical handoff view, and bilingual (zh/en) support.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import {
  spaces, panes, terminals, focused, home, settings,
  theme, run, hc, exec, readTextFile, watchFolder,
  shared, setShared, notify, playSound, openOverlay,
  window, checking, nextCommand, layoutOptions,
} from "herdr";

const CHROME_ICON = (name) => `mods/workspace-chrome/${name}.svg`;
const SLIDE_MOTION = { duration: 240, easing: "ease-out" };

// Safe hex alpha helper (#rrggbb + "22" -> #rrggbb22)
function alpha(hex, aa) {
  if (typeof hex !== "string" || !hex.startsWith("#")) return hex;
  if (hex.length === 7) return `${hex}${aa}`;
  if (hex.length === 9) return `${hex.slice(0, 7)}${aa}`;
  return hex;
}

// Synchronize logical font sizes with Herdr's global ui_font_size (native base = 13px)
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

const STAGES = [
  {
    id: "search",
    icon: "search",
    tpl: "codex-search",
    tier: "low",
    title: { zh: "调研与预查", en: "Search & Recon" },
    desc: { zh: "只读扫库 · 调用链与爆炸半径", en: "Read-only scan & blast radius" },
  },
  {
    id: "arch",
    icon: "layers",
    tpl: "codex-arch",
    tier: "high",
    title: { zh: "架构挑刺", en: "Arch Critique" },
    desc: { zh: "冻结前 3 问挑刺 · 防过度设计", en: "Pre-freeze 3-question critique" },
  },
  {
    id: "impl",
    icon: "terminal",
    tpl: "codex-impl",
    tier: "medium",
    title: { zh: "并行施工", en: "Scoped Impl" },
    desc: { zh: "白名单隔离改码 · 自闭环编译", en: "Whitelist edits & test loop" },
  },
  {
    id: "review",
    icon: "git-compare",
    tpl: "codex-review",
    tier: "medium",
    title: { zh: "净室审查", en: "Clean Review" },
    desc: { zh: "独立只读扫 diff · 仅报 P0/P1", en: "Fresh read-only P0/P1 review" },
  },
  {
    id: "gate",
    icon: "circle-check",
    tpl: null,
    tier: "verify",
    title: { zh: "客观门禁", en: "Objective Gate" },
    desc: { zh: "现场实跑构建单测 · 核验退出码", en: "Live build/test exit-code gate" },
  },
];

const I18N = {
  zh: {
    workspace: "工作区",
    langBtn: "EN",
    tabPipeline: "流水线",
    tabGates: (n) => `门禁 (${n})`,
    tabHandoff: "交接",
    coordinator: "主控",
    noActiveTerm: "未连接",
    noGitRepo: "非 Git 仓库",
    activeWorkers: (n) => `${n} 活跃`,
    idleState: "待命",
    workingState: "运行中",
    doneState: "已完成",
    blockedState: "阻塞",
    openGates: "门禁",
    arenaSplit: "双窗对比",
    stuckWarn: "疑似卡在 idle (turn 0)，建议窥屏检查",
    whitelist: "白名单",
    peek: "窥屏",
    split: "分屏",
    brief: "简报",
    stop: "中断",
    clean: "清理",
    runGates: "实跑门禁",
    cleanDone: (n) => `清理 (${n})`,
    handoff: "交接",
    gatesHealth: "门禁健康度",
    gatesTitle: "客观验收门禁",
    runAll: "全部实跑门禁",
    running: "运行中...",
    noGatesHint: "当前目录的 AGENTS.md 未解析到门禁命令。",
    unverified: "未验证",
    gateRunning: "运行中",
    run: "运行",
    mPass: "通过",
    mFail: "失败",
    mUnver: "未验",
    riskGuardTitle: (n) => `风险与隔离护栏 (${n})`,
    riskGuardClean: "无高危命中、无越界改动、无漏审新文件",
    untrackedWarn: (n) => `${n} 个未跟踪新文件需 git add -N 才能进入净室 diff`,
    highRisk: "高危",
    outScope: "越界",
    untrackedTag: "新建",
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
    activityTitle: "执行时间线",
    activityEmpty: "点击「实跑门禁」或派发子窗后，此处显示脉冲状态条与耗时泳道图",
    customPipeline: "项目定制",
  },
  en: {
    workspace: "Workspace",
    langBtn: "中文",
    tabPipeline: "Pipeline",
    tabGates: (n) => `Gates (${n})`,
    tabHandoff: "Handoff",
    coordinator: "Lead",
    noActiveTerm: "No terminal",
    noGitRepo: "No git repo",
    activeWorkers: (n) => `${n} live`,
    idleState: "Idle",
    workingState: "Running",
    doneState: "Done",
    blockedState: "Blocked",
    openGates: "Gates",
    arenaSplit: "Arena Split",
    stuckWarn: "Possible [STUCK] at idle (turn 0) - peek to check",
    whitelist: "Whitelist",
    peek: "Peek",
    split: "Split",
    brief: "Brief",
    stop: "Stop",
    clean: "Clean",
    runGates: "Run Gates",
    cleanDone: (n) => `Clean (${n})`,
    handoff: "Handoff",
    gatesHealth: "GATE HEALTH",
    gatesTitle: "OBJECTIVE GATES",
    runAll: "Run All Gates",
    running: "Running...",
    noGatesHint: "No gates parsed from AGENTS.md in current folder.",
    unverified: "Unverified",
    gateRunning: "Running",
    run: "Run",
    mPass: "Pass",
    mFail: "Fail",
    mUnver: "Pending",
    riskGuardTitle: (n) => `RISK & SCOPE GUARD (${n})`,
    riskGuardClean: "No high-risk hits, out-of-scope edits, or untracked files",
    untrackedWarn: (n) => `${n} untracked file(s) need git add -N for clean-room diff`,
    highRisk: "HIGH-RISK",
    outScope: "OUT-SCOPE",
    untrackedTag: "NEW",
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
    activityTitle: "EXECUTION TELEMETRY",
    activityEmpty: "Run gates or spawn a worker to see pulse strip & duration bars",
    customPipeline: "Custom",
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

function toggleLang() {
  setShared("caliper.lang", currentLang() === "zh" ? "en" : "zh");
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

function inferRole(t) {
  const lbl = t.labels?.["caliper.role"] || t.labels?.role;
  if (lbl) return String(lbl).toLowerCase();
  const src = `${t.template || ""} ${t.name || ""}`.toLowerCase();
  if (src.includes("search")) return "search";
  if (src.includes("arch")) return "arch";
  if (src.includes("review")) return "review";
  if (src.includes("impl")) return "impl";
  return "worker";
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
  if (role === "gate") return t.accent;
  return t.muted;
}

function matchPathPattern(filePath, pattern) {
  const norm = filePath.replace(/\\/g, "/").replace(/^\.\//, "");
  const pat = pattern.replace(/\\/g, "/").replace(/^\.\//, "").trim();
  if (!pat) return false;
  if (pat.endsWith("/*")) return norm.startsWith(pat.slice(0, -1));
  if (pat.endsWith("/")) return norm.startsWith(pat);
  if (pat.includes("*")) {
    const escaped = pat.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
    return new RegExp(`^${escaped}$`).test(norm);
  }
  return norm === pat || norm.startsWith(`${pat}/`);
}

function parseAgentsMd(text) {
  const gates = [];
  const highRisk = [];
  if (!text) return { gates, highRisk };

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
      const m = line.match(/^-\s*([^:`]+?)\s*:\s*`([^`]+)`/);
      if (m) {
        const label = m[1].trim();
        const cmd = m[2].trim();
        if (cmd && !cmd.includes("Parser::ParseFile")) {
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

function fmtDuration(ms) {
  if (!ms || ms < 0) return "";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(sec < 10 ? 1 : 0)}s`;
  return `${Math.floor(sec / 60)}m${Math.round(sec % 60)}s`;
}

function normalizeCustomStages(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object" || !item.id) continue;
    const titleObj = typeof item.title === "string" ? { zh: item.title, en: item.title } : { zh: item.title?.zh || item.id, en: item.title?.en || item.title?.zh || item.id };
    const descObj = typeof item.desc === "string" ? { zh: item.desc, en: item.desc } : { zh: item.desc?.zh || "", en: item.desc?.en || item.desc?.zh || "" };
    out.push({
      id: String(item.id).toLowerCase(),
      icon: item.icon || "terminal",
      tpl: item.tpl || null,
      tier: item.tier || "medium",
      title: titleObj,
      desc: descObj,
    });
  }
  return out.length > 0 ? out : null;
}

export default class CaliperDeck extends View {
  init(_props, cx) {
    this.tab = "pipeline";
    this.handle = cx.focus_handle();
    this.lastCwd = "";
    this.gitFiles = [];
    this.gitBranch = "";
    this.gitHead = "";
    this.gitDiffStat = "";
    this.gates = [];
    this.highRiskPaths = [];
    this.customStages = null;
    this.gateResults = {};
    this.runningGates = false;
    this.expandedGate = null;
    this.showRawSnapshot = false;
    this.handoffStatus = "";
    this.recentBriefs = [];
    this.alerted = new Set();
    this.watch = null;
    try {
      const saved = JSON.parse(localStorage.getItem("caliper.events.v1") || "[]");
      this.events = Array.isArray(saved) ? saved.slice(0, 12) : [];
    } catch {
      this.events = [];
    }
    this.seenWorkers = new Map();
    this.barWidth = 330;

    if (checking()) return;

    cx.spawn(async (cx) => {
      for (;;) {
        const cmd = await nextCommand();
        if (cmd === "focus") {
          this.handle.focus();
        } else if (cmd === "tab_pipeline") {
          this.tab = "pipeline";
          run("layout.select", { stack: "panel-body", child: "caliper" });
          run("layout.show", { id: "panel" });
        } else if (cmd === "run_gates") {
          this.tab = "gates";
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
          toggleLang();
        }
        cx.notify();
      }
    });

    this.syncRepo(cx, true);

    cx.timer.every(4000, (cx) => {
      if (window()?.visible === false) return;
      this.checkAlerts();
      const { cwd } = activeContext();
      if (cwd && cwd !== this.lastCwd) {
        this.syncRepo(cx, true);
      } else {
        cx.notify();
      }
    });
  }

  async close() {
    this.watch?.cancel?.();
    this.watch = null;
  }

  startWatch(cwd, on, cx) {
    if (on || !cwd || this.watch?.cwd === cwd) return;
    this.watch?.pending?.cancel?.();
    const state = { cwd, pending: null };
    this.watch = state;
    cx.spawn(async (cx) => {
      while (this.watch === state) {
        const pending = watchFolder(cwd);
        state.pending = pending;
        const changed = await pending;
        if (this.watch !== state || !changed?.length) break;
        if (window()?.visible !== false) {
          await this.refreshGit(cwd, null);
          cx.notify();
        }
      }
    });
  }

  syncRepo(cx, forceAgents) {
    const { cwd, on } = activeContext();
    if (!cwd) return;
    const changedRepo = cwd !== this.lastCwd;
    this.lastCwd = cwd;
    if (changedRepo) {
      this.gateResults = {};
      this.expandedGate = null;
      this.startWatch(cwd, on, cx);
    }
    cx.spawn(async (cx) => {
      await this.refreshGit(cwd, on);
      if (forceAgents || changedRepo) {
        await this.refreshAgentsMd(cwd, on);
        await this.refreshCustomPipeline(cwd, on);
        await this.refreshBriefs(cwd, on);
      }
      this.publishSharedState();
      cx.notify();
    });
  }

  async refreshGit(cwd, on) {
    try {
      const [st, br, hd, diff] = await Promise.all([
        exec("git", [...GIT_READ, "status", "--porcelain=v1", "--untracked-files=all"], { cwd, on }),
        exec("git", [...GIT_READ, "rev-parse", "--abbrev-ref", "HEAD"], { cwd, on }),
        exec("git", [...GIT_READ, "rev-parse", "--short", "HEAD"], { cwd, on }),
        exec("git", [...GIT_READ, "diff", "--shortstat"], { cwd, on }),
      ]);
      if (st.code === 0) {
        this.gitFiles = st.stdout
          .split(/\r?\n/)
          .filter((l) => l.length >= 4)
          .map((l) => ({
            xy: l.slice(0, 2),
            path: l.slice(3).trim().replace(/^"(.*)"$/, "$1"),
            untracked: l.startsWith("??"),
          }));
      } else {
        this.gitFiles = [];
      }
      this.gitBranch = br.code === 0 ? br.stdout.trim() : "";
      this.gitHead = hd.code === 0 ? hd.stdout.trim() : "";
      this.gitDiffStat = diff.code === 0 ? diff.stdout.trim() : "";
    } catch {
      this.gitFiles = [];
    }
  }

  async refreshAgentsMd(cwd, on) {
    try {
      const sep = cwd.includes("\\") ? "\\" : "/";
      const text = await readTextFile(`${cwd}${sep}AGENTS.md`, { on });
      const parsed = parseAgentsMd(text);
      this.gates = parsed.gates;
      this.highRiskPaths = parsed.highRisk;
    } catch {
      this.gates = [];
      this.highRiskPaths = [];
    }
  }

  async refreshCustomPipeline(cwd, on) {
    try {
      const sep = cwd.includes("\\") ? "\\" : "/";
      const text = await readTextFile(`${cwd}${sep}.caliper${sep}pipeline.json`, { on });
      if (!text) { this.customStages = null; return; }
      const parsed = JSON.parse(text);
      this.customStages = normalizeCustomStages(Array.isArray(parsed) ? parsed : parsed?.stages);
    } catch {
      this.customStages = null;
    }
  }

  async refreshBriefs(cwd, on) {
    try {
      const gd = await exec("git", [...GIT_READ, "rev-parse", "--git-dir"], { cwd, on });
      if (gd.code !== 0) { this.recentBriefs = []; return; }
      const rawDir = gd.stdout.trim();
      const sep = cwd.includes("\\") ? "\\" : "/";
      const gitDir = /^[A-Za-z]:[\\/]|^\//.test(rawDir) ? rawDir : `${cwd}${sep}${rawDir}`;
      const briefDir = `${gitDir}${sep}caliper-briefs`;
      const plat = window()?.platform;
      const res = plat === "windows"
        ? await exec("powershell.exe", ["-NoProfile", "-Command", `if (Test-Path '${briefDir}') { Get-ChildItem -Path '${briefDir}' -Filter '*.md' -File | Sort-Object LastWriteTime -Descending | Select-Object -First 6 -ExpandProperty FullName }`], { cwd, on })
        : await exec("sh", ["-c", `ls -t "${briefDir}"/*.md 2>/dev/null | head -n 6`], { cwd, on });
      if (res.code === 0) {
        this.recentBriefs = res.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      } else {
        this.recentBriefs = [];
      }
    } catch {
      this.recentBriefs = [];
    }
  }

  getWorkspaceTerminals() {
    const all = terminals().filter((t) => t.state === "live");
    const { space, focused: f } = activeContext();
    const spacePanes = panes().filter((p) => {
      if (!space) return true;
      return space.tabs.some((tb) => tb.id === p.tab);
    });
    const spaceTermIds = new Set(spacePanes.map((p) => p.terminal).filter(Boolean));
    const leadId = f?.terminal || spacePanes.find((p) => p.program?.agent)?.terminal || null;
    const lead = all.find((t) => t.address === leadId) || null;

    const workers = all.filter((t) => {
      if (t.address === leadId) return false;
      if (t.parent && spaceTermIds.has(t.parent)) return true;
      if (t.labels?.["caliper.role"] || t.labels?.role) return true;
      if (t.template && /^(codex|claude|grok|agy)-/.test(t.template)) return true;
      return false;
    });

    return { lead, workers, all };
  }

  activeStage(workers) {
    const working = workers.filter((w) => w.status === "working" || w.status === "blocked");
    if (working.length) {
      const roles = working.map(inferRole);
      if (roles.includes("review")) return "review";
      if (roles.includes("impl")) return "impl";
      if (roles.includes("arch")) return "arch";
      if (roles.includes("search")) return "search";
    }
    if (this.runningGates || Object.keys(this.gateResults).length > 0) return "gate";
    const doneRoles = workers.map(inferRole);
    if (doneRoles.includes("review")) return "review";
    if (doneRoles.includes("impl")) return "impl";
    if (doneRoles.includes("arch")) return "arch";
    if (doneRoles.includes("search")) return "search";
    return "idle";
  }

  stageStates(workers) {
    const activeDefs = this.customStages || STAGES;
    const cur = this.activeStage(workers);
    const curIdx = activeDefs.findIndex((s) => s.id === cur);
    return activeDefs.map((st, idx) => {
      if (st.id === "gate") {
        const res = Object.values(this.gateResults);
        const fail = res.some((r) => !r.running && r.code !== 0);
        const pass = res.length > 0 && res.every((r) => !r.running && r.code === 0);
        const state = this.runningGates ? "working" : fail ? "blocked" : pass ? "done" : "idle";
        return { ...st, state, workers: [], passed: res.filter((r) => !r.running && r.code === 0).length, failed: res.filter((r) => !r.running && r.code !== 0).length };
      }
      const list = workers.filter((w) => inferRole(w) === st.id);
      const hasBlocked = list.some((w) => w.status === "blocked" || w.status === "error");
      const hasWorking = list.some((w) => w.status === "working");
      const doneCnt = list.filter((w) => w.status === "done" || w.status === "idle").length;
      let state = "idle";
      if (hasBlocked) state = "blocked";
      else if (hasWorking) state = "working";
      else if (list.length > 0 && doneCnt === list.length) state = "done";
      else if (curIdx > idx) state = "done";
      return { ...st, state, workers: list };
    });
  }

  publishSharedState() {
    const { workers } = this.getWorkspaceTerminals();
    const stage = this.activeStage(workers);
    const results = Object.values(this.gateResults);
    setShared("caliper.summary", {
      stage,
      working: workers.filter((w) => w.status === "working").length,
      blocked: workers.filter((w) => w.status === "blocked" || w.status === "error").length,
      done: workers.filter((w) => w.status === "done" || w.status === "idle").length,
      dirty: this.gitFiles.length,
      untracked: this.gitFiles.filter((f) => f.untracked).length,
      gateTotal: this.gates.length,
      gatePassed: results.filter((r) => !r.running && r.code === 0).length,
      gateFailed: results.filter((r) => !r.running && r.code !== 0).length,
      runningGates: this.runningGates,
    });
  }

  pushEvent(tag, label, colorKey, { tpl = "", ms = 0, kind = "worker" } = {}) {
    const now = new Date();
    const tm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    this.events.unshift({ tm, tag, label, colorKey, tpl, ms, kind });
    if (this.events.length > 12) this.events.length = 12;
    if (!checking()) {
      try { localStorage.setItem("caliper.events.v1", JSON.stringify(this.events)); } catch {}
    }
  }

  checkAlerts() {
    const { workers } = this.getWorkspaceTerminals();
    const now = Date.now();
    const liveIds = new Set();
    for (const w of workers) {
      liveIds.add(w.address);
      const role = inferRole(w);
      const prev = this.seenWorkers.get(w.address);
      const dur = w.since ? Math.max(0, now - w.since) : 0;
      if (!prev) {
        this.seenWorkers.set(w.address, w.status);
        this.pushEvent(role.toUpperCase(), w.name || w.address, w.status === "working" ? "working" : "accent", { tpl: w.template || w.app, ms: dur, kind: "worker" });
      } else if (prev !== w.status) {
        this.seenWorkers.set(w.address, w.status);
        this.pushEvent(role.toUpperCase(), w.name || w.address, w.status === "done" ? "done" : w.status === "blocked" ? "blocked" : "working", { tpl: w.template || w.app, ms: dur, kind: "worker" });
      }
      const stuckIdle = w.status === "idle" && (w.turn === 0 || w.turn === undefined) && w.since && (now - w.since > 20000);
      if (w.status === "blocked" || w.status === "error" || stuckIdle) {
        const key = `blk:${w.address}:${w.status}`;
        if (!this.alerted.has(key)) {
          this.alerted.add(key);
          notify({
            title: `Caliper ${role.toUpperCase()} needs attention`,
            body: `${w.name || w.address} is ${stuckIdle ? "stuck at idle (turn 0)" : w.status}`,
            level: "warning",
            action: { name: "terminal.peek", args: { terminal: w.address } },
          });
          playSound("blocked");
        }
      } else if (w.status === "done" && role === "review") {
        const key = `done:${w.address}:${w.since || 0}`;
        if (!this.alerted.has(key)) {
          this.alerted.add(key);
          notify({
            title: "Caliper Clean-Room Review finished",
            body: `${w.name || w.address} completed`,
            level: "success",
            action: { name: "terminal.peek", args: { terminal: w.address } },
          });
          playSound("done");
        }
      }
    }
    for (const oldId of [...this.seenWorkers.keys()]) {
      if (!liveIds.has(oldId)) this.seenWorkers.delete(oldId);
    }
    this.publishSharedState();
  }

  openTemplatePreview(tplName, cx) {
    const { cwd } = activeContext();
    const plat = window()?.platform;
    const h = home();
    const candidates = plat === "windows"
      ? [
          `${h}\\AppData\\Roaming\\herdr-core\\templates\\${tplName}.md`,
          cwd ? `${cwd}\\herdr-templates\\${tplName}.md` : null,
        ].filter(Boolean)
      : [
          `${h}/.config/herdr-core/templates/${tplName}.md`,
          cwd ? `${cwd}/herdr-templates/${tplName}.md` : null,
        ].filter(Boolean);

    cx.spawn(async () => {
      for (const path of candidates) {
        const text = await readTextFile(path, { on: null });
        if (text !== null) {
          openOverlay({
            kind: "window",
            mod: "caliper-links",
            props: { path, line: 1, cwd, machine: null },
            key: "caliper-preview",
            width: 680,
            height: 520,
          });
          return;
        }
      }
      notify({ title: "Caliper", body: I18N[currentLang()].tplNotFound(tplName), level: "warning" });
    });
  }

  runGate(gate, cx) {
    const { cwd, on } = activeContext();
    if (!cwd || this.runningGates) return;
    this.gateResults[gate.id] = { running: true };
    cx.notify();
    cx.spawn(async (cx) => {
      const started = Date.now();
      const parts = splitCommand(gate.cmd);
      let res = { code: -1, stdout: "", stderr: "Empty command" };
      if (parts.length > 0) {
        try {
          res = await exec(parts[0], parts.slice(1), { cwd, on, timeout: 120000 });
        } catch (err) {
          res = { code: -1, stdout: "", stderr: String(err) };
        }
      }
      const ms = Date.now() - started;
      const tail = `${res.stdout || ""}\n${res.stderr || ""}`.trim().split(/\r?\n/).slice(-12).join("\n");
      this.gateResults[gate.id] = { running: false, code: res.code, ms, output: tail || "(no output)" };
      this.pushEvent("GATE", gate.label, res.code === 0 ? "done" : "blocked", { ms, kind: "gate" });
      if (res.code !== 0) { this.expandedGate = gate.id; playSound("blocked"); }
      this.publishSharedState();
      cx.notify();
    });
  }

  runAllGates(cx) {
    const { cwd, on } = activeContext();
    if (!cwd || this.runningGates || !this.gates.length) return;
    this.runningGates = true;
    for (const g of this.gates) this.gateResults[g.id] = { running: true };
    this.publishSharedState();
    cx.notify();

    cx.spawn(async (cx) => {
      let failed = 0;
      for (const gate of this.gates) {
        const started = Date.now();
        const parts = splitCommand(gate.cmd);
        let res = { code: -1, stdout: "", stderr: "Empty command" };
        if (parts.length > 0) {
          try {
            res = await exec(parts[0], parts.slice(1), { cwd, on, timeout: 120000 });
          } catch (err) {
            res = { code: -1, stdout: "", stderr: String(err) };
          }
        }
        const ms = Date.now() - started;
        const tail = `${res.stdout || ""}\n${res.stderr || ""}`.trim().split(/\r?\n/).slice(-12).join("\n");
        this.gateResults[gate.id] = { running: false, code: res.code, ms, output: tail || "(no output)" };
        this.pushEvent("GATE", gate.label, res.code === 0 ? "done" : "blocked", { ms, kind: "gate" });
        if (res.code !== 0) { failed++; this.expandedGate = gate.id; }
        cx.notify();
      }
      this.runningGates = false;
      this.publishSharedState();
      const s = I18N[currentLang()];
      notify({
        title: failed === 0 ? s.gatesAllPass : s.gatesSomeFail(failed),
        body: s.gatesSummary(this.gates.length - failed, this.gates.length),
        level: failed === 0 ? "success" : "error",
      });
      playSound(failed === 0 ? "done" : "blocked");
      cx.notify();
    });
  }

  stageIntentNewFiles(cx) {
    const { cwd, on } = activeContext();
    const untracked = this.gitFiles.filter((f) => f.untracked).map((f) => f.path);
    if (!cwd || !untracked.length) return;
    cx.spawn(async (cx) => {
      const res = await exec("git", ["add", "-N", "--", ...untracked], { cwd, on });
      if (res.code === 0) {
        notify({ title: I18N[currentLang()].intentAddTitle, body: `git add -N (${untracked.length})`, level: "info" });
      }
      await this.refreshGit(cwd, on);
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

  cleanDoneWorkers(cx) {
    const { workers } = this.getWorkspaceTerminals();
    const targets = workers.filter((w) => w.status === "done" || w.status === "idle");
    const s = I18N[currentLang()];
    if (!targets.length) {
      notify({ title: "Caliper", body: s.noCleanMsg, level: "info" });
      return;
    }
    cx.spawn(async (cx) => {
      for (const w of targets) {
        await hc(["kill", w.address]);
        await hc(["rm", w.address]);
      }
      notify({ title: s.cleanedTitle, body: s.cleanedBody(targets.length), level: "success" });
      this.publishSharedState();
      cx.notify();
    });
  }

  compareArena(workers) {
    const ro = workers.filter((w) => ["search", "arch", "review"].includes(inferRole(w)));
    for (const w of ro.slice(0, 2)) {
      run("terminal.keep", { terminal: w.address, place: "right" });
    }
  }

  buildHandoffText() {
    const zh = currentLang() === "zh";
    const { cwd } = activeContext();
    const { workers } = this.getWorkspaceTerminals();
    const dirtySummary = this.gitFiles.length
      ? this.gitFiles.slice(0, 5).map((f) => `${f.xy.trim() || "M"} ${f.path}`).join(", ") + (this.gitFiles.length > 5 ? ` (+${this.gitFiles.length - 5})` : "")
      : (zh ? "干净" : "clean");
    const childSummary = workers.length
      ? workers.map((w) => `${w.address}:${inferRole(w)}(${w.status})`).join(", ")
      : (zh ? "无" : "none");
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
    cx.spawn(async (cx) => {
      if (cwd) {
        await this.refreshGit(cwd, on);
        await this.refreshBriefs(cwd, on);
      }
      this.handoffStatus = I18N[currentLang()].updatedAt(new Date().toLocaleTimeString());
      cx.notify();
    });
  }

  copyHandoff(cx) {
    const text = this.buildHandoffText();
    const s = I18N[currentLang()];
    const plat = window()?.platform;
    cx.spawn(async (cx) => {
      try {
        if (plat === "windows") {
          const b64 = btoa(unescape(encodeURIComponent(text)));
          await exec("powershell.exe", ["-NoProfile", "-Command", `$t=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}')); Set-Clipboard -Value $t`]);
        } else if (plat === "macos") {
          await exec("sh", ["-c", `printf '%s' ${JSON.stringify(text)} | pbcopy`]);
        } else {
          await exec("sh", ["-c", `printf '%s' ${JSON.stringify(text)} | (xclip -selection clipboard 2>/dev/null || wl-copy 2>/dev/null)`]);
        }
        this.handoffStatus = s.copied;
        notify({ title: s.copiedTitle, body: s.copiedBody, level: "success" });
      } catch {
        this.handoffStatus = "Copy failed";
      }
      cx.notify();
    });
  }

  openHandoffTab(cx) {
    const { cwd } = activeContext();
    const s = I18N[currentLang()];
    run("tab.new", { name: "caliper-handoff", folder: cwd || undefined });
    this.handoffStatus = s.openedTab;
    notify({ title: s.handoffReadyTitle, body: s.handoffReadyBody, level: "success" });
    cx.notify();
  }

  openBriefPreview(briefPath) {
    const { cwd, on } = activeContext();
    openOverlay({
      kind: "window",
      mod: "caliper-links",
      props: { path: briefPath, line: 1, cwd, machine: on },
      key: "caliper-preview",
      width: 680,
      height: 520,
    });
  }

  // --- Shared Visual Primitives ---

  badge(text, color, iconName = null) {
    return h_flex()
      .px(6)
      .py(2)
      .gap(4)
      .rounded(99)
      .items_center()
      .bg(alpha(color, "20"))
      .text_size(fs(10.5))
      .font_semibold()
      .text_color(color)
      .when(Boolean(iconName), (el) => el.child(uiIcon(iconName, 10, color)))
      .child(text);
  }

  iconBtn(id, content, t, onClick) {
    return div()
      .id(id)
      .px(6)
      .py(3)
      .rounded(5)
      .cursor_pointer()
      .flex()
      .items_center()
      .text_size(fs(11.5))
      .text_color(t.muted)
      .hover((el) => el.bg(t.hover).text_color(t.foreground))
      .on_click(onClick)
      .child(content);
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
      .bg(t.raised)
      .on_size_change((sz) => { if (sz?.width > 40) this.barWidth = Math.round(sz.width); })
      .child(
        div()
          .id("hb-pass")
          .h(6)
          .w(passW)
          .bg(t.done)
          .transition("width", SLIDE_MOTION)
      )
      .child(
        div()
          .id("hb-fail")
          .h(6)
          .w(failW)
          .bg(t.blocked)
          .transition("width", SLIDE_MOTION)
      );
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
    const { space } = activeContext();
    const s = I18N[currentLang()];
    const { workers } = this.getWorkspaceTerminals();
    const stage = this.activeStage(workers);
    const dotColor = stage === "impl" ? t.working : stage === "review" || stage === "gate" ? t.done : t.accent;

    return v_flex()
      .w_full()
      .px(12)
      .pt(8)
      .pb(8)
      .gap(8)
      .border_b(1)
      .border_color(t.border)
      .bg(t.chrome)
      .child(
        h_flex()
          .h(26)
          .items_center()
          .justify_between()
          .child(
            h_flex()
              .items_center()
              .gap(7)
              .child(div().size(7).rounded(4).bg(dotColor))
              .child(div().text_size(fs(13)).font_semibold().text_color(t.foreground).child("Caliper"))
              .child(div().text_size(fs(12)).text_color(t.dim).child(space?.name || s.workspace))
          )
          .child(
            h_flex()
              .items_center()
              .gap(2)
              .child(this.iconBtn("sw-lang", s.langBtn, t, () => toggleLang()))
              .child(this.iconBtn("sw-refresh", "↻", t, (_e, cx) => this.syncRepo(cx, true)))
              .child(this.iconBtn("sw-close", uiIcon("x", 13, t.muted), t, () => run("layout.hide", { id: "panel" })))
          )
      )
      .child(
        h_flex()
          .w_full()
          .gap(3)
          .p(2)
          .rounded(8)
          .bg(t.background)
          .border_1()
          .border_color(t.border)
          .child(this.segTab("tab-pipeline", s.tabPipeline, this.tab === "pipeline", t, (_e, cx) => { this.tab = "pipeline"; cx.notify(); }))
          .child(this.segTab("tab-gates", s.tabGates(this.gates.length), this.tab === "gates", t, (_e, cx) => { this.tab = "gates"; this.syncRepo(cx, false); cx.notify(); }))
          .child(this.segTab("tab-handoff", s.tabHandoff, this.tab === "handoff", t, (_e, cx) => { this.tab = "handoff"; this.refreshHandoff(cx); cx.notify(); }))
      );
  }

  renderVerticalStageCard(st, idx, isLast, prevStage, nextStage, anyWorking, effectsOn, now, t, cx) {
    const lang = currentLang();
    const s = I18N[lang];
    const isWorking = st.state === "working";
    const isBlocked = st.state === "blocked";
    const isDone = st.state === "done";
    const accent = roleColor(st.id, t);
    const stateLabel = isWorking ? s.workingState : isBlocked ? s.blockedState : isDone ? s.doneState : s.idleState;
    const stateCol = isWorking ? t.working : isBlocked ? t.blocked : isDone ? t.done : t.dim;

    const topLit = prevStage && (prevStage.state === "done" || prevStage.state === "working");
    const topFlowing = effectsOn && (prevStage?.state === "working" || (prevStage?.state === "done" && isWorking) || anyWorking);
    const botLit = isDone || isWorking;
    const botFlowing = effectsOn && (isWorking || (isDone && nextStage?.state === "working") || anyWorking);
    const streamColor = isWorking ? accent : prevStage?.state === "working" ? roleColor(prevStage.id, t) : t.accent;

    return h_flex()
      .w_full()
      .gap(10)
      .items_stretch()
      // Left unbroken dual-beam vertical signal-flow bus
      .child(
        v_flex()
          .w(18)
          .flex_none()
          .items_center()
          .child(
            div()
              .w(2)
              .h(16)
              .flex_none()
              .relative()
              .overflow_hidden()
              .when(idx > 0, (el) =>
                el
                  .bg(topLit ? alpha(t.accent, "90") : t.border)
                  .when(topFlowing, (r) =>
                    r.child(
                      div()
                        .id(`tsig-${st.id}`)
                        .absolute()
                        .left(0)
                        .w(2)
                        .h(10)
                        .bg(streamColor)
                        .loop("top", { from: -10, to: 16, period: 850 })
                    )
                  )
              )
          )
          // Glowing node ring
          .child(
            div()
              .size(16)
              .flex_none()
              .rounded(8)
              .bg(isWorking ? alpha(accent, "28") : isBlocked ? alpha(t.blocked, "28") : isDone ? alpha(t.done, "22") : t.surface)
              .border_1()
              .border_color(isBlocked ? t.blocked : isWorking ? accent : isDone ? t.done : t.border)
              .flex()
              .items_center()
              .justify_center()
              .when(isWorking && effectsOn, (el) =>
                el.child(svg(CHROME_ICON("spinner")).size(10).flex_none().text_color(accent).spin(900))
              )
              .when(isWorking && !effectsOn, (el) =>
                el.child(div().size(6).rounded(3).bg(accent))
              )
              .when(isBlocked, (el) =>
                el.child(
                  div()
                    .size(6)
                    .rounded(3)
                    .bg(t.blocked)
                    .when(effectsOn, (dot) => dot.loop("opacity", { from: 0.2, to: 1, period: 550 }))
                )
              )
              .when(isDone, (el) => el.child(uiIcon("check", 9, t.done)))
              .when(st.state === "idle", (el) =>
                el.child(div().size(5).rounded(3).bg(alpha(accent, "99")))
              )
          )
          // Bottom rail with dual-beam flow
          .when(!isLast, (col) =>
            col.child(
              div()
                .flex_1()
                .min_h(14)
                .w(2)
                .relative()
                .overflow_hidden()
                .bg(botLit ? alpha(t.accent, "80") : t.border)
                .when(botFlowing, (el) =>
                  el
                    .child(
                      div()
                        .id(`vsig-a-${st.id}`)
                        .absolute()
                        .left(0)
                        .w(2)
                        .h(24)
                        .rounded(1)
                        .bg(isWorking ? accent : t.working)
                        .loop("top", { from: -24, to: 120, period: isWorking ? 850 : 1350 })
                    )
                    .child(
                      div()
                        .id(`vsig-b-${st.id}`)
                        .absolute()
                        .left(0)
                        .w(2)
                        .h(12)
                        .rounded(1)
                        .bg(alpha(isWorking ? accent : t.accent, "88"))
                        .loop("top", { from: -48, to: 120, period: isWorking ? 850 : 1350 })
                    )
                )
            )
          )
      )
      // Right stage card with translucent active halo + 3px breathing left accent bar
      .child(
        v_flex()
          .flex_1()
          .pb(isLast ? 0 : 10)
          .child(
            h_flex()
              .id(`vstage-${st.id}`)
              .w_full()
              .overflow_hidden()
              .rounded(9)
              .bg(isWorking ? alpha(accent, "12") : isBlocked ? alpha(t.blocked, "14") : t.surface)
              .border_1()
              .border_color(isBlocked ? alpha(t.blocked, "90") : isWorking ? alpha(accent, "85") : isDone ? alpha(t.done, "45") : t.border)
              // 3px breathing left accent strip on active/blocked stage
              .when(isWorking || isBlocked, (el) =>
                el.child(
                  div()
                    .w(3)
                    .flex_none()
                    .bg(isBlocked ? t.blocked : accent)
                    .when(effectsOn, (bar) => bar.loop("opacity", { from: 0.35, to: 1, period: isBlocked ? 550 : 1100 }))
                )
              )
              .child(
                v_flex()
                  .flex_1()
                  .px(11)
                  .py(10)
                  .gap(6)
                  // Row 1: Vector icon + Title + Tinted Status Pill + Clickable Template pill
                  .child(
                    h_flex()
                      .items_center()
                      .justify_between()
                      .gap(6)
                      .child(
                        h_flex()
                          .items_center()
                          .gap(7)
                          .child(uiIcon(st.icon, 14, isWorking || isDone ? accent : t.muted))
                          .child(div().text_size(fs(12.5)).font_semibold().text_color(t.foreground).child(st.title[lang]))
                          .when(st.state !== "idle", (el) => el.child(this.badge(stateLabel, stateCol)))
                      )
                      .child(
                        h_flex()
                          .items_center()
                          .gap(4)
                          .when(Boolean(st.tpl), (el) =>
                            el.child(
                              h_flex()
                                .id(`tpl-${st.id}`)
                                .px(7)
                                .py(3)
                                .gap(5)
                                .rounded(5)
                                .cursor_pointer()
                                .items_center()
                                .bg(t.raised)
                                .border_1()
                                .border_color(t.border)
                                .text_size(fs(11))
                                .font_medium()
                                .text_color(t.muted)
                                .hover((b) => b.bg(t.hover).text_color(t.foreground))
                                .on_click((_e, cx) => this.openTemplatePreview(st.tpl, cx))
                                .child(renderProgramIcon(null, st.tpl, 12, t.muted))
                                .child(st.tpl)
                            )
                          )
                          .when(st.id === "gate", (el) =>
                            el.child(this.miniBtn("gate-open", s.openGates, t, (_e, cx) => { this.tab = "gates"; cx.notify(); }, "circle-check"))
                          )
                      )
                  )
                  // Row 2: Description + subtle tier/gate pill
                  .child(
                    h_flex()
                      .items_center()
                      .justify_between()
                      .gap(6)
                      .child(div().text_size(fs(11.5)).text_color(t.muted).child(st.desc[lang]))
                      .when(st.id === "gate", (el) =>
                        el.child(
                          div()
                            .text_size(fs(11))
                            .font_medium()
                            .text_color(st.failed > 0 ? t.blocked : st.passed > 0 ? t.done : t.dim)
                            .child(st.passed || st.failed ? `${st.passed}/${this.gates.length}` : `${this.gates.length}`)
                        )
                      )
                      .when(st.id !== "gate", (el) =>
                        el.child(div().text_size(fs(10.5)).text_color(t.dim).child(st.tier))
                      )
                  )
                  // Row 3: Live workers attached to this stage (with real model icon + action icons)
                  .when(st.workers.length > 0, (el) =>
                    el.child(
                      v_flex()
                        .pt(6)
                        .gap(6)
                        .border_t(1)
                        .border_color(t.border)
                        .children(st.workers.map((w) => {
                          const wl = parseWhitelist(w);
                          const brief = w.labels?.["caliper.brief"];
                          const elapsed = w.since ? elapsedLabel(now - w.since) : "";
                          const stuckIdle = w.status === "idle" && (w.turn === 0 || w.turn === undefined) && w.since && (now - w.since > 20000);
                          return v_flex()
                            .id(`w-${w.address}`)
                            .p(8)
                            .rounded(7)
                            .bg(t.background)
                            .border_1()
                            .border_color(stuckIdle || w.status === "blocked" ? t.blocked : t.border)
                            .gap(6)
                            .child(
                              h_flex()
                                .items_center()
                                .justify_between()
                                .child(
                                  h_flex()
                                    .items_center()
                                    .gap(6)
                                    .child(renderProgramIcon(w.program, w.template || w.app, 14, statusColor(w.status, t)))
                                    .child(div().text_size(fs(12)).font_medium().text_color(t.foreground).child(w.name || w.address))
                                    .child(div().size(6).rounded(3).bg(statusColor(w.status, t)))
                                )
                                .child(
                                  h_flex()
                                    .items_center()
                                    .gap(4)
                                    .when(Boolean(elapsed), (r) => r.child(uiIcon("clock", 11, t.dim)))
                                    .child(div().text_size(fs(11)).text_color(t.dim).child(`${inferTier(w)}${elapsed ? ` · ${elapsed}` : ""}`))
                                )
                            )
                            .when(stuckIdle, (row) =>
                              row.child(div().text_size(fs(11)).font_medium().text_color(t.blocked).child(s.stuckWarn))
                            )
                            .when(wl.length > 0, (row) =>
                              row.child(div().text_size(fs(11)).text_color(t.muted).child(`${s.whitelist}: ${wl.slice(0, 3).join(", ")}${wl.length > 3 ? ` +${wl.length - 3}` : ""}`))
                            )
                            .child(
                              h_flex()
                                .gap(5)
                                .child(this.miniBtn(`peek-${w.address}`, s.peek, t, () => run("terminal.peek", { terminal: w.address }), "search"))
                                .child(this.miniBtn(`pin-${w.address}`, s.split, t, () => run("terminal.keep", { terminal: w.address, place: "right" }), "pin"))
                                .when(Boolean(brief), (r) => r.child(this.miniBtn(`brief-${w.address}`, s.brief, t, () => this.openBriefPreview(brief), "file-text")))
                                .when(w.status === "working", (r) => r.child(this.miniBtn(`stop-${w.address}`, s.stop, t, () => hc(["interrupt", w.address]), "x")))
                                .when(w.status === "done" || w.status === "idle", (r) => r.child(this.miniBtn(`rm-${w.address}`, s.clean, t, (_e, cx) => this.cleanWorker(w.address, cx), "check")))
                            );
                        }))
                    )
                  )
              )
          )
      );
  }

  renderPipeline(t, cx) {
    const s = I18N[currentLang()];
    const { lead, workers } = this.getWorkspaceTerminals();
    const stages = this.stageStates(workers);
    const anyWorking = stages.some((st) => st.state === "working");
    const now = Date.now();
    const opts = layoutOptions();
    const effectsOn = opts?.stage_effects !== "off";
    const roWorkers = workers.filter((w) => ["search", "arch", "review"].includes(inferRole(w)));

    return v_flex()
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .p(12)
      .gap(10)
      // Coordinator Bar (with Antigravity/Codex icon + branch icon + live pill)
      .child(
        h_flex()
          .px(11)
          .py(8)
          .rounded(8)
          .bg(t.surface)
          .border_1()
          .border_color(t.border)
          .items_center()
          .justify_between()
          .gap(6)
          .child(
            h_flex()
              .items_center()
              .gap(7)
              .child(renderProgramIcon(lead?.program, lead?.app || "antigravity", 15, lead ? statusColor(lead.status, t) : t.dim))
              .child(div().text_size(fs(12.5)).font_semibold().text_color(t.foreground).child(s.coordinator))
              .when(Boolean(this.gitBranch), (el) =>
                el.child(
                  h_flex()
                    .items_center()
                    .gap(4)
                    .child(uiIcon("git-branch", 11, t.dim))
                    .child(div().text_size(fs(11.5)).text_color(t.dim).child(this.gitBranch))
                )
              )
          )
          .child(
            h_flex()
              .items_center()
              .gap(6)
              .when(Boolean(this.customStages), (el) => el.child(this.badge(s.customPipeline, t.accent)))
              .when(roWorkers.length >= 2, (el) =>
                el.child(this.miniBtn("arena-btn", s.arenaSplit, t, () => this.compareArena(workers), "layers"))
              )
              .child(this.badge(s.activeWorkers(workers.length), workers.length > 0 ? t.working : t.dim))
          )
      )
      // Unbroken Vertical Signal-Flow Bus (Global default 5 stages or per-project .caliper/pipeline.json)
      .child(
        v_flex()
          .children(stages.map((st, idx) =>
            this.renderVerticalStageCard(st, idx, idx === stages.length - 1, stages[idx - 1] || null, stages[idx + 1] || null, anyWorking, effectsOn, now, t, cx)
          ))
      )
      // Graphical Execution Telemetry: Statuspage Pulse Strip + Mini Swimlane Duration Bars
      .child(
        v_flex()
          .flex_1()
          .min_h(112)
          .gap(7)
          .pt(4)
          .child(
            h_flex()
              .items_center()
              .justify_between()
              .child(div().text_size(fs(11)).font_medium().text_color(t.dim).child(s.activityTitle))
              .child(
                h_flex()
                  .gap(3)
                  .children(Array.from({ length: 12 }, (_, slot) => {
                    const ev = this.events[11 - slot];
                    const col = ev ? (t[ev.colorKey] || t.accent) : t.raised;
                    return div()
                      .w(10)
                      .h(8)
                      .rounded(2)
                      .bg(ev ? alpha(col, "cc") : col)
                      .border_1()
                      .border_color(ev ? col : t.border);
                  }))
              )
          )
          .child(
            v_flex()
              .flex_1()
              .p(9)
              .rounded(8)
              .bg(t.surface)
              .border_1()
              .border_color(t.border)
              .gap(7)
              .when(this.events.length === 0, (el) =>
                el.child(div().text_size(fs(11.5)).text_color(t.dim).child(s.activityEmpty))
              )
              .when(this.events.length > 0, (el) => {
                const top = this.events.slice(0, 5);
                const maxMs = Math.max(500, ...top.map((e) => Number(e.ms) || 0));
                return el.children(top.map((ev, i) => {
                  const col = t[ev.colorKey] || t.accent;
                  const pct = ev.ms > 0 ? Math.max(12, Math.min(100, Math.round((ev.ms / maxMs) * 100))) : 35;
                  const barPx = Math.max(14, Math.round((110 * pct) / 100));
                  return h_flex()
                    .id(`swim-${i}`)
                    .cursor_pointer()
                    .items_center()
                    .gap(7)
                    .on_click((_e, cx) => {
                      if (ev.kind === "gate") { this.tab = "gates"; cx.notify(); }
                    })
                    .child(ev.kind === "gate" ? uiIcon("circle-check", 12, col) : renderProgramIcon(null, ev.tpl, 12, col))
                    .child(div().w(96).truncate().text_size(fs(11)).text_color(t.foreground).child(ev.label || ev.tag))
                    .child(
                      div()
                        .flex_1()
                        .h(7)
                        .rounded(4)
                        .overflow_hidden()
                        .bg(t.background)
                        .child(
                          div()
                            .id(`sbar-${i}`)
                            .h(7)
                            .w(barPx)
                            .rounded(4)
                            .bg(alpha(col, "cc"))
                            .transition("width", SLIDE_MOTION)
                        )
                    )
                    .child(div().w(42).text_size(fs(10.5)).text_color(t.dim).child(fmtDuration(ev.ms) || ev.tm));
                }));
              })
          )
      );
  }

  renderGates(t, cx) {
    const s = I18N[currentLang()];
    const { workers } = this.getWorkspaceTerminals();
    const activeWhitelists = workers.filter((w) => inferRole(w) === "impl").flatMap(parseWhitelist);
    const untracked = this.gitFiles.filter((f) => f.untracked);
    const results = Object.values(this.gateResults);
    const passed = results.filter((r) => !r.running && r.code === 0).length;
    const failed = results.filter((r) => !r.running && r.code !== 0).length;
    const unver = Math.max(0, this.gates.length - passed - failed);
    const pct = this.gates.length ? Math.round((passed / this.gates.length) * 100) : 0;

    const riskFiles = this.gitFiles
      .map((f) => ({
        ...f,
        isHighRisk: this.highRiskPaths.some((p) => matchPathPattern(f.path, p)),
        outOfWhitelist: activeWhitelists.length > 0 && !activeWhitelists.some((p) => matchPathPattern(f.path, p)),
      }))
      .filter((f) => f.isHighRisk || f.outOfWhitelist || f.untracked);

    return v_flex()
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .p(12)
      .gap(12)
      // 1. Visual Gate Health Bar Card
      .child(
        v_flex()
          .p(11)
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
                  .child(uiIcon("circle-check", 14, failed > 0 ? t.blocked : passed > 0 ? t.done : t.dim))
                  .child(div().text_size(fs(12)).font_semibold().text_color(t.foreground).child(s.gatesHealth))
              )
              .child(div().text_size(fs(12.5)).font_semibold().text_color(failed > 0 ? t.blocked : passed > 0 ? t.done : t.muted).child(`${pct}%`))
          )
          .child(this.healthBar(passed, failed, this.gates.length, t))
          .child(
            h_flex()
              .justify_between()
              .child(this.badge(`${s.mPass} ${passed}`, passed > 0 ? t.done : t.dim))
              .child(this.badge(`${s.mFail} ${failed}`, failed > 0 ? t.blocked : t.dim))
              .child(this.badge(`${s.mUnver} ${unver}`, t.dim))
          )
      )
      // 2. Objective Gates List
      .child(
        v_flex()
          .gap(7)
          .child(div().text_size(fs(11)).font_medium().text_color(t.dim).child(s.gatesTitle))
          .when(this.gates.length === 0, (el) =>
            el.child(div().p(11).rounded(8).bg(t.surface).border_1().border_color(t.border).text_size(fs(12)).text_color(t.muted).child(s.noGatesHint))
          )
          .children(this.gates.map((g) => {
            const r = this.gateResults[g.id];
            const statusText = !r ? s.unverified : r.running ? s.gateRunning : r.code === 0 ? `EXIT 0 · ${r.ms}ms` : `EXIT ${r.code}`;
            const badgeColor = !r ? t.dim : r.running ? t.working : r.code === 0 ? t.done : t.blocked;
            const expanded = this.expandedGate === g.id;

            return v_flex()
              .id(`gate-card-${g.id}`)
              .p(10)
              .rounded(8)
              .bg(r && !r.running && r.code !== 0 ? alpha(t.blocked, "10") : t.surface)
              .border_1()
              .border_color(r && !r.running && r.code !== 0 ? alpha(t.blocked, "80") : t.border)
              .gap(6)
              .child(
                h_flex()
                  .items_center()
                  .justify_between()
                  .gap(6)
                  .child(
                    div()
                      .id(`gate-toggle-${g.id}`)
                      .cursor_pointer()
                      .text_size(fs(12.5))
                      .font_medium()
                      .text_color(t.foreground)
                      .on_click((_e, cx) => { this.expandedGate = expanded ? null : g.id; cx.notify(); })
                      .child(g.label)
                  )
                  .child(
                    h_flex()
                      .items_center()
                      .gap(6)
                      .child(this.badge(statusText, badgeColor))
                      .child(this.miniBtn(`run-${g.id}`, s.run, t, (_e, cx) => this.runGate(g, cx)))
                  )
              )
              .child(div().text_size(fs(11)).text_color(t.dim).child(g.cmd))
              .when(expanded && Boolean(r?.output), (el) =>
                el.child(div().p(9).rounded(6).bg(t.background).border_1().border_color(t.border).text_size(fs(11)).text_color(t.foreground).child(r.output))
              );
          }))
      )
      // 3. Caliper Risk & Scope Guard
      .child(
        v_flex()
          .gap(7)
          .child(
            h_flex()
              .items_center()
              .justify_between()
              .child(div().text_size(fs(11)).font_medium().text_color(t.dim).child(s.riskGuardTitle(riskFiles.length)))
              .when(untracked.length > 0, (el) =>
                el.child(this.miniBtn("git-add-n", `git add -N (${untracked.length})`, t, (_e, cx) => this.stageIntentNewFiles(cx)))
              )
          )
          .when(untracked.length > 0, (el) =>
            el.child(div().px(10).py(8).rounded(7).bg(alpha(t.working, "14")).border_1().border_color(alpha(t.working, "70")).text_size(fs(11.5)).text_color(t.working).child(s.untrackedWarn(untracked.length)))
          )
          .when(riskFiles.length === 0, (el) =>
            el.child(div().p(11).rounded(8).bg(t.surface).border_1().border_color(t.border).text_size(fs(11.5)).text_color(t.muted).child(s.riskGuardClean))
          )
          .when(riskFiles.length > 0, (el) =>
            el.child(
              v_flex()
                .rounded(8)
                .bg(t.surface)
                .border_1()
                .border_color(t.border)
                .children(riskFiles.slice(0, 20).map((f, idx) =>
                  h_flex()
                    .id(`rf-${idx}`)
                    .px(10)
                    .py(7)
                    .when(idx > 0, (row) => row.border_t(1).border_color(t.border))
                    .items_center()
                    .justify_between()
                    .gap(6)
                    .child(div().text_size(fs(11.5)).text_color(t.foreground).child(f.path))
                    .child(
                      h_flex()
                        .gap(4)
                        .when(f.isHighRisk, (row) => row.child(this.badge(s.highRisk, t.blocked)))
                        .when(f.outOfWhitelist, (row) => row.child(this.badge(s.outScope, t.working)))
                        .when(f.untracked, (row) => row.child(this.badge(s.untrackedTag, t.accent)))
                    )
                ))
            )
          )
      );
  }

  renderHandoff(t, cx) {
    const s = I18N[currentLang()];
    const { workers } = this.getWorkspaceTerminals();
    const results = Object.values(this.gateResults);
    const passed = results.filter((r) => !r.running && r.code === 0).length;
    const failed = results.filter((r) => !r.running && r.code !== 0).length;
    const gateSummary = results.length ? `${passed}/${this.gates.length}` : s.unverified;

    return v_flex()
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .p(12)
      .gap(12)
      // 1. Visual Context Cards (2x2 with icons)
      .child(
        v_flex()
          .gap(7)
          .child(
            h_flex()
              .items_center()
              .justify_between()
              .child(div().text_size(fs(11)).font_medium().text_color(t.dim).child(s.handoffSummaryTitle))
              .when(Boolean(this.handoffStatus), (el) => el.child(this.badge(this.handoffStatus, t.accent)))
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
      // 2. Visual Gate Health Strip inside Handoff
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
            el.child(
              div()
                .p(9)
                .rounded(6)
                .bg(t.background)
                .border_1()
                .border_color(t.border)
                .text_size(fs(11.5))
                .text_color(t.foreground)
                .child(this.buildHandoffText())
            )
          )
      )
      // 3. Recent Spilled Briefs
      .child(
        v_flex()
          .gap(7)
          .child(div().text_size(fs(11)).font_medium().text_color(t.dim).child(s.recentBriefsTitle(this.recentBriefs.length)))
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

  renderFooter(t, cx) {
    const s = I18N[currentLang()];
    const { workers } = this.getWorkspaceTerminals();
    const doneCount = workers.filter((w) => w.status === "done" || w.status === "idle").length;

    if (this.tab === "gates") {
      return h_flex()
        .w_full()
        .px(12)
        .py(8)
        .gap(6)
        .bg(t.chrome)
        .border_t(1)
        .border_color(t.border)
        .child(this.btn("ft-run-all", this.runningGates ? s.running : s.runAll, t, (_e, cx) => this.runAllGates(cx), true, true, "circle-check"));
    }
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
      .child(this.btn("ft-gates", s.runGates, t, (_e, cx) => { this.tab = "gates"; this.runAllGates(cx); }, true, true, "circle-check"))
      .child(this.btn("ft-clean", s.cleanDone(doneCount), t, (_e, cx) => this.cleanDoneWorkers(cx), false, true))
      .child(this.btn("ft-handoff", s.handoff, t, (_e, cx) => { this.tab = "handoff"; this.refreshHandoff(cx); }, false, false));
  }

  render(cx) {
    const t = theme();
    return v_flex()
      .size_full()
      .bg(t.background)
      .text_color(t.foreground)
      .track_focus(this.handle)
      .child(this.renderHeader(t, cx))
      .when(this.tab === "pipeline", (el) => el.child(this.renderPipeline(t, cx)))
      .when(this.tab === "gates", (el) => el.child(this.renderGates(t, cx)))
      .when(this.tab === "handoff", (el) => el.child(this.renderHandoff(t, cx)))
      .child(this.renderFooter(t, cx));
  }
}
