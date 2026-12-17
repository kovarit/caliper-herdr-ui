// Caliper Top Instrument Bar — Full-width Precision Vernier Scale, Gate LED Strip & Studio View Switcher (Focus / Cockpit / Grid).

import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { spaces, terminals, panes, shared, setShared, theme, run, layout, settings, layoutOptions } from "herdr";

const CHROME_ICON = (name) => `mods/workspace-chrome/${name}.svg`;
const SLIDE_MOTION = { duration: 240, easing: "ease-out" };

const DEFAULT_STAGES = [
  { id: "search", icon: "search",       title: { zh: "调研", en: "Recon" } },
  { id: "arch",   icon: "layers",       title: { zh: "挑刺", en: "Arch" } },
  { id: "impl",   icon: "terminal",     title: { zh: "施工", en: "Impl" } },
  { id: "review", icon: "git-compare",  title: { zh: "审查", en: "Review" } },
  { id: "gate",   icon: "circle-check", title: { zh: "门禁", en: "Gate" } },
];

function alpha(hex, aa) {
  if (typeof hex !== "string" || !hex.startsWith("#")) return hex;
  if (hex.length === 7) return `${hex}${aa}`;
  if (hex.length === 9) return `${hex.slice(0, 7)}${aa}`;
  return hex;
}

let _barScale = 1;
function refreshBarScale() {
  const s = settings() || {};
  const zoom = Number(s.zoom) || 1;
  const raw = Number(s.ui_font_size);
  const logicalBase = raw > 0 ? (raw > 14.5 && zoom > 1.05 ? raw / zoom : raw) : 13;
  _barScale = Math.max(0.92, Math.min(1.25, logicalBase / 13));
}
const fs = (px) => Math.round(px * _barScale * 10) / 10;

function uiIcon(name, size, color) {
  return svg(CHROME_ICON(name)).size(Math.round(size * _barScale)).flex_none().text_color(color);
}

function findNode(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const ch of node.children ?? []) {
    const found = findNode(ch, id);
    if (found) return found;
  }
  return null;
}

function stageColor(id, t) {
  if (id === "search") return t.ansi6 || t.accent;
  if (id === "arch") return t.ansi5 || t.accent;
  if (id === "impl") return t.working || t.ansi3 || t.accent;
  if (id === "review") return t.ansi2 || t.done;
  return t.accent;
}

export default class CaliperBar extends View {
  init() {
    this.scaleWidth = 360;
  }

  modeBtn(id, iconName, label, active, t, onClick) {
    return h_flex()
      .id(id)
      .px(8)
      .py(3)
      .gap(4)
      .rounded(5)
      .cursor_pointer()
      .items_center()
      .when(active, (el) => el.bg(t.selected))
      .text_size(fs(11))
      .font_medium()
      .text_color(active ? t.foreground : t.muted)
      .hover((el) => el.bg(active ? t.selected : t.hover).text_color(t.foreground))
      .on_click(onClick)
      .child(uiIcon(iconName, 11, active ? t.accent : t.muted))
      .child(label);
  }

  tileStudioGrid() {
    const space = spaces().find((s) => s.active);
    const spacePanes = panes().filter((p) => !space || space.tabs.some((tb) => tb.id === p.tab));
    const paneTerms = new Set(spacePanes.map((p) => p.terminal).filter(Boolean));
    const live = terminals().filter((tm) => tm.state === "live");
    const workers = live.filter((tm) =>
      !paneTerms.has(tm.address) &&
      ((tm.parent && paneTerms.has(tm.parent)) || (tm.labels?.["caliper.lead"] && paneTerms.has(tm.labels["caliper.lead"])))
    );
    if (workers.length > 0) {
      workers.slice(0, 3).forEach((w, idx) => {
        run("terminal.keep", { terminal: w.address, place: idx === 0 ? "right" : "down" });
      });
    } else {
      // Open cockpit if no workers to tile yet
      run("layout.select", { stack: "panel-body", child: "caliper" });
      run("layout.show", { id: "panel" });
    }
  }

  render() {
    refreshBarScale();
    const t = theme();
    const lang = shared("caliper.lang") === "en" ? "en" : "zh";
    const zh = lang === "zh";
    const space = spaces().find((s) => s.active);
    const sum = shared("caliper.summary") || {};
    const effectsOn = layoutOptions()?.stage_effects !== "off";

    const stageList = Array.isArray(sum.stages) && sum.stages.length > 0 ? sum.stages : DEFAULT_STAGES.map((st) => ({
      ...st,
      state: "idle",
      count: 0,
    }));

    const panel = findNode(layout(), "panel");
    const body = findNode(layout(), "panel-body");
    const panelOpen = Boolean(panel && !panel.hidden);
    const cockpitOpen = panelOpen && (body?.active || "caliper") === "caliper";
    const activeTab = space?.tabs?.find((tb) => tb.active);
    const isGrid = (activeTab?.panes || 1) > 1;

    const activeIdx = stageList.findIndex((st) => st.state === "working" || st.state === "blocked");
    const lastDoneIdx = (() => {
      for (let i = stageList.length - 1; i >= 0; i--) {
        if (stageList[i].state === "done") return i;
      }
      return -1;
    })();
    const cursorIdx = activeIdx >= 0 ? activeIdx : lastDoneIdx;
    const hasCursor = cursorIdx >= 0;
    const segW = Math.max(48, Math.floor(this.scaleWidth / Math.max(1, stageList.length)));
    const cursorLeft = Math.round(cursorIdx * (this.scaleWidth / Math.max(1, stageList.length)));
    const cursorStage = hasCursor ? stageList[cursorIdx] : null;
    const green = t.ansi2 || t.done;
    const cursorCol = cursorStage?.state === "blocked" ? t.blocked : cursorStage?.state === "working" ? stageColor(cursorStage.id, t) : green;

    const gateLeds = Array.isArray(sum.gateLeds) ? sum.gateLeds : [];

    return h_flex()
      .size_full()
      .px(6)
      .pb(4)
      .gap(10)
      .items_center()
      .bg(t.chrome)
      // 1. Left: Precision Caliper Jaw Emblem + Branch (symmetric flex_1 wrapper keeps Vernier dead-center over main!)
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .items_center()
          .gap(8)
          // Geometric Vernier Caliper Ruler Mark (5 micro ticks)
          .child(
            h_flex()
              .items_end()
              .gap(2)
              .h(14)
              .child(div().w(2).h(12).rounded(1).bg(t.accent))
              .child(div().w(1).h(6).bg(t.dim))
              .child(div().w(1).h(9).bg(t.muted))
              .child(div().w(1).h(6).bg(t.dim))
              .child(div().w(2).h(12).rounded(1).bg(alpha(t.accent, "99")))
          )
          .child(div().text_size(fs(12)).font_semibold().text_color(t.foreground).child("CALIPER"))
          .when(Boolean(sum.custom), (el) =>
            el.child(
              div()
                .px(5)
                .py(1)
                .rounded(4)
                .bg(alpha(t.accent, "20"))
                .text_size(fs(10))
                .font_semibold()
                .text_color(t.accent)
                .child(zh ? "定制" : "CUSTOM")
            )
          )
          .when(Boolean(space?.branch), (el) =>
            el.child(
              h_flex()
                .items_center()
                .gap(4)
                .px(6)
                .py(2)
                .rounded(5)
                .bg(t.surface)
                .border_1()
                .border_color(t.border)
                .child(uiIcon("git-branch", 11, t.dim))
                .child(div().text_size(fs(11)).text_color(t.muted).child(space.branch))
            )
          )
      )
      // 2. Center: Precision Graduated Vernier Caliper Stage Scale (dead-center over main dialog!)
      .child(
        v_flex()
          .w(420)
          .flex_none()
          .gap(2)
          .on_size_change((sz) => { if (sz?.width > 80) this.scaleWidth = Math.round(sz.width); })
          // Stage nodes row
          .child(
            h_flex()
              .w_full()
              .items_center()
              .children(stageList.map((st) => {
                const isWorking = st.state === "working";
                const isBlocked = st.state === "blocked";
                const isDone = st.state === "done";
                const col = isBlocked ? t.blocked : isWorking ? stageColor(st.id, t) : isDone ? green : t.dim;
                const label = typeof st.title === "string" ? st.title : (st.title?.[lang] || st.id);
                return h_flex()
                  .id(`bar-st-${st.id}`)
                  .flex_1()
                  .min_w(0)
                  .px(4)
                  .gap(4)
                  .py(2)
                  .items_center()
                  .justify_center()
                  .cursor_pointer()
                  .rounded(5)
                  .hover((el) => el.bg(t.hover))
                  .on_click(() => {
                    run("layout.select", { stack: "panel-body", child: "caliper" });
                    run("layout.show", { id: "panel" });
                  })
                  .when(isWorking && effectsOn, (el) => el.child(svg(CHROME_ICON("spinner")).size(10).flex_none().text_color(col).spin(900)))
                  .when(isDone, (el) => el.child(uiIcon("check", 10, green)))
                  .when(isBlocked, (el) => el.child(div().size(6).rounded(3).bg(t.blocked).loop("opacity", { from: 0.2, to: 1, period: 550 })))
                  .when(st.state === "idle", (el) => el.child(uiIcon(st.icon || "terminal", 11, t.dim)))
                  .child(div().min_w(0).truncate().text_size(fs(11.5)).font_medium().text_color(isWorking || isBlocked || isDone ? t.foreground : t.dim).child(label))
                  .when((st.count || 0) > 0 && isWorking, (el) =>
                    el.child(div().px(4).rounded(99).bg(alpha(col, "28")).text_size(fs(9.5)).font_semibold().text_color(col).child(String(st.count)))
                  );
              }))
          )
          // Graduated Millimeter Ruler Track + Sliding Vernier Cursor
          .child(
            div()
              .w_full()
              .h(6)
              .relative()
              .overflow_hidden()
              // Background tick marks
              .child(
                h_flex()
                  .size_full()
                  .items_end()
                  .justify_between()
                  .px(4)
                  .children(Array.from({ length: 21 }, (_, idx) =>
                    div()
                      .w(1)
                      .h(idx % 5 === 0 ? 5 : 3)
                      .bg(idx % 5 === 0 ? t.muted : t.border)
                  ))
              )
              // Sliding Vernier Jaw Cursor
              .when(hasCursor, (track) =>
                track.child(
                  div()
                    .id("bar-vernier")
                    .absolute()
                    .bottom(0)
                    .left(cursorLeft)
                    .w(segW)
                    .h(2)
                    .rounded(1)
                    .bg(cursorCol)
                    .transition("left", SLIDE_MOTION)
                )
              )
          )
      )
      // 3. Right: Hardware Gate LED Array + Studio View Switcher + Lang Toggle (symmetric flex_1 right-aligned)
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .items_center()
          .justify_end()
          .gap(8)
          // Hardware LED Gate Lamp Strip
          .child(
            h_flex()
              .id("bar-gate-leds")
              .px(8)
              .py(4)
              .gap(5)
              .rounded(6)
              .cursor_pointer()
              .items_center()
              .bg(t.surface)
              .border_1()
              .border_color(sum.gateFailed > 0 ? alpha(t.blocked, "80") : t.border)
              .hover((el) => el.bg(t.hover))
              .on_click(() => run("caliper-deck.run_gates"))
              .child(div().text_size(fs(10.5)).font_medium().text_color(t.dim).child(zh ? "门禁" : "GATES"))
              .children((gateLeds.length > 0 ? gateLeds : Array.from({ length: Math.max(1, sum.gateTotal || 3) }, () => "unver")).slice(0, 6).map((st, idx) => {
                const col = st === "pass" ? green : st === "fail" ? t.blocked : st === "run" ? t.working : t.dim;
                return div()
                  .id(`led-${idx}`)
                  .size(7)
                  .rounded(4)
                  .bg(st === "unver" ? t.raised : col)
                  .border_1()
                  .border_color(col)
                  .when(st === "run" && effectsOn, (el) => el.loop("opacity", { from: 0.25, to: 1, period: 650 }));
              }))
          )
          // Studio View Mode Switcher (Focus | Cockpit | Grid)
          .child(
            h_flex()
              .p(2)
              .gap(2)
              .rounded(7)
              .bg(t.background)
              .border_1()
              .border_color(t.border)
              .child(this.modeBtn("vm-focus", "square", zh ? "专注" : "Focus", !panelOpen && !isGrid, t, () => run("layout.hide", { id: "panel" })))
              .child(this.modeBtn("vm-cockpit", "panel-right", zh ? "控制台" : "Cockpit", cockpitOpen, t, () => {
                run("layout.select", { stack: "panel-body", child: "caliper" });
                run("layout.show", { id: "panel" });
              }))
              .child(this.modeBtn("vm-grid", "layers", zh ? "网格" : "Grid", isGrid, t, () => this.tileStudioGrid()))
          )
          // Language Toggle
          .child(
            div()
              .id("bar-lang")
              .px(6)
              .py(3)
              .rounded(5)
              .cursor_pointer()
              .text_size(fs(11))
              .font_medium()
              .text_color(t.muted)
              .hover((el) => el.bg(t.hover).text_color(t.foreground))
              .on_click(() => setShared("caliper.lang", zh ? "en" : "zh"))
              .child(zh ? "EN" : "中文")
          )
      );
  }
}
