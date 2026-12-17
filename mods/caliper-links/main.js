// Caliper File & Brief Preview Floating Window (opened by link.js or caliper-deck).
// Resolves relative paths against source cwd, strips :line/#L suffixes, and follows global ui_font_size.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, readTextFile, closeOverlay, theme, checking, shared, settings } from "herdr";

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

function resolveTargetPath(rawPath, cwd) {
  if (!rawPath) return "";
  let clean = String(rawPath).trim().replace(/^file:\/\//i, "");
  // Strip trailing :line(:col) or #Lline(-Lend) if path came from raw text
  clean = clean.replace(/#L\d+(?:-L?\d+)?$/i, "").replace(/:\d+(?::\d+)?(?:-\d+)?$/, "");
  const isAbs = /^[A-Za-z]:[\\/]|^\//.test(clean);
  if (isAbs || !cwd) return clean;
  const sep = cwd.includes("\\") ? "\\" : "/";
  const base = cwd.replace(/[\\/]+$/, "");
  const rel = clean.replace(/^\.[\\/]/, "").replace(/[\\/]/g, sep);
  return `${base}${sep}${rel}`;
}

export default class CaliperPreview extends View {
  init(_props, cx) {
    this.lines = [];
    this.error = null;
    this.loading = true;
    const p = props() || {};
    this.path = resolveTargetPath(p.path || "", p.cwd || "");
    this.targetLine = Number(p.line || 1);
    this.machine = p.machine || null;

    if (checking() || !this.path) {
      this.loading = false;
      return;
    }

    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(this.path, { on: this.machine });
        if (text === null) {
          this.error = `File not found: ${this.path}`;
        } else {
          this.lines = text.split(/\r?\n/);
        }
      } catch (err) {
        this.error = String(err);
      } finally {
        this.loading = false;
        cx.notify();
      }
    });
  }

  render() {
    const t = theme();
    const zh = shared("caliper.lang") !== "en";
    const p = props() || {};
    const start = Math.max(1, this.targetLine - 25);
    const end = Math.min(this.lines.length, start + 140);
    const slice = this.lines.slice(start - 1, end);

    return v_flex()
      .size_full()
      .bg(t.background)
      .text_color(t.foreground)
      .border_1()
      .border_color(t.border)
      .rounded(10)
      .child(
        h_flex()
          .px(12)
          .py(8)
          .bg(t.chrome)
          .border_b(1)
          .border_color(t.border)
          .items_center()
          .justify_between()
          .gap(8)
          .child(
            h_flex()
              .flex_1()
              .min_w(0)
              .items_center()
              .gap(8)
              .child(
                div()
                  .px(6)
                  .py(2)
                  .rounded(99)
                  .flex_none()
                  .bg(alpha(t.accent, "22"))
                  .text_color(t.accent)
                  .text_size(fs(10.5))
                  .font_semibold()
                  .child(zh ? "预览" : "PREVIEW")
              )
              .child(div().min_w(0).truncate().text_size(fs(12.5)).font_semibold().text_color(t.foreground).child(this.path || (zh ? "Caliper 预览" : "Caliper Preview")))
              .when(this.targetLine > 1, (el) =>
                el.child(div().flex_none().text_size(fs(11.5)).text_color(t.accent).child(`:L${this.targetLine}`))
              )
          )
          .child(
            div()
              .id("preview-close")
              .px(8)
              .py(3)
              .flex_none()
              .rounded(5)
              .cursor_pointer()
              .bg(t.raised)
              .border_1()
              .border_color(t.border)
              .text_size(fs(11.5))
              .text_color(t.foreground)
              .hover((el) => el.bg(t.hover))
              .on_click(() => { if (p.overlay) closeOverlay(p.overlay); })
              .child(zh ? "关闭" : "Close")
          )
      )
      .child(
        v_flex()
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .p(10)
          .gap(1)
          .when(this.loading, (el) => el.child(div().text_size(fs(12)).text_color(t.muted).child(zh ? "加载中..." : "Loading...")))
          .when(Boolean(this.error), (el) => el.child(div().text_size(fs(12)).text_color(t.blocked).child(this.error)))
          .children(slice.map((text, i) => {
            const lineNo = start + i;
            const hit = lineNo === this.targetLine && this.targetLine > 1;
            return h_flex()
              .w_full()
              .items_start()
              .px(6)
              .py(1)
              .gap(10)
              .rounded(4)
              .when(hit, (el) => el.bg(alpha(t.accent, "20")))
              .child(div().w(38).flex_none().text_size(fs(11)).text_color(hit ? t.accent : t.dim).child(String(lineNo)))
              .child(div().flex_1().min_w(0).text_size(fs(12)).text_color(t.foreground).child(text || " "));
          }))
      );
  }
}
