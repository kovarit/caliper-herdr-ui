// Caliper Status Bar — 32px native-aligned bottom telemetry strip synced with global ui_font_size.

import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, agents, shared, theme, run, layout, settings } from "herdr";

const CHROME_ICON = (name) => `mods/workspace-chrome/${name}.svg`;

const STAGE_ZH = {
  IDLE: "待命",
  SEARCH: "调研",
  ARCH: "挑刺",
  IMPL: "施工",
  REVIEW: "审查",
  GATE: "门禁",
};

function uiScale() {
  const s = settings() || {};
  const zoom = Number(s.zoom) || 1;
  const raw = Number(s.ui_font_size);
  const logicalBase = raw > 0 ? (raw > 14.5 && zoom > 1.05 ? raw / zoom : raw) : 13;
  return Math.max(0.92, Math.min(1.25, logicalBase / 13));
}
const fs = (px) => Math.round(px * uiScale() * 10) / 10;

function findNode(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const ch of node.children ?? []) {
    const found = findNode(ch, id);
    if (found) return found;
  }
  return null;
}

export default class CaliperStatus extends View {
  render() {
    const t = theme();
    const zh = shared("caliper.lang") !== "en";
    const space = spaces().find((s) => s.active);
    const list = agents();
    const sum = shared("caliper.summary") || {};
    const stageKey = (sum.stage || "idle").toUpperCase();
    const stageText = zh ? (STAGE_ZH[stageKey] || stageKey) : stageKey;
    const panel = findNode(layout(), "panel");
    const body = findNode(layout(), "panel-body");
    const panelOpen = Boolean(panel && !panel.hidden);
    const deckOpen = panelOpen && (body?.active || "caliper") === "caliper";

    const gateLabel = sum.runningGates
      ? (zh ? "门禁运行中" : "Gates running")
      : sum.gateFailed > 0
        ? (zh ? `门禁 ${sum.gateFailed} 失败` : `Gates ${sum.gateFailed} fail`)
        : sum.gatePassed > 0
          ? (zh ? `门禁 ${sum.gatePassed}/${sum.gateTotal} 通过` : `Gates ${sum.gatePassed}/${sum.gateTotal} pass`)
          : (zh ? "门禁未验" : "Unverified");

    const gateColor = sum.runningGates
      ? t.working
      : sum.gateFailed > 0
        ? t.blocked
        : sum.gatePassed > 0
          ? t.done
          : t.dim;

    const stageColor = stageKey === "IMPL"
      ? t.working
      : stageKey === "REVIEW" || stageKey === "GATE"
        ? t.done
        : stageKey === "IDLE"
          ? t.dim
          : t.accent;

    const agentText = zh
      ? `${list.length} 代理${sum.working ? ` · ${sum.working} 运行` : ""}${sum.blocked ? ` · ${sum.blocked} 阻塞` : ""}`
      : `${list.length} agent${list.length === 1 ? "" : "s"}${sum.working ? ` · ${sum.working} working` : ""}${sum.blocked ? ` · ${sum.blocked} blocked` : ""}`;

    const dirtyText = zh
      ? `${sum.dirty} 变更${sum.untracked > 0 ? ` (${sum.untracked} 新建)` : ""}`
      : `${sum.dirty} dirty${sum.untracked > 0 ? ` (${sum.untracked} new)` : ""}`;

    return h_flex()
      .size_full()
      .px(12)
      .gap(14)
      .items_center()
      .bg(t.chrome)
      .text_size(fs(12))
      .text_color(t.muted)
      .child(
        h_flex()
          .items_center()
          .gap(6)
          .child(div().size(6).rounded(3).bg(stageColor))
          .child(div().font_medium().text_color(t.foreground).child(`Caliper · ${stageText}`))
      )
      .when(Boolean(space?.branch), (el) =>
        el.child(
          h_flex()
            .items_center()
            .gap(4)
            .child(svg(CHROME_ICON("git-branch")).size(12).flex_none().text_color(t.dim))
            .child(div().text_color(t.dim).child(space.branch))
        )
      )
      .child(div().text_color(t.dim).child(agentText))
      .child(
        div()
          .id("status-gates")
          .cursor_pointer()
          .font_medium()
          .text_color(gateColor)
          .hover((el) => el.text_color(t.foreground))
          .on_click(() => run("caliper-deck.run_gates"))
          .child(gateLabel)
      )
      .when((sum.dirty || 0) > 0, (el) =>
        el.child(div().text_color(sum.untracked > 0 ? t.working : t.dim).child(dirtyText))
      )
      .child(div().flex_1())
      .child(
        h_flex()
          .id("st-deck")
          .px(8)
          .py(3)
          .gap(5)
          .rounded(5)
          .cursor_pointer()
          .items_center()
          .text_size(fs(11.5))
          .font_medium()
          .when(deckOpen, (el) => el.bg(t.selected))
          .text_color(deckOpen ? t.foreground : t.muted)
          .hover((el) => el.bg(t.hover).text_color(t.foreground))
          .on_click(() => {
            if (deckOpen) run("layout.hide", { id: "panel" });
            else {
              run("layout.select", { stack: "panel-body", child: "caliper" });
              run("layout.show", { id: "panel" });
            }
          })
          .child(svg(CHROME_ICON("panel-right")).size(12).flex_none().text_color(deckOpen ? t.foreground : t.muted))
          .child(zh ? "战情面板" : "Caliper Deck")
      );
  }
}
