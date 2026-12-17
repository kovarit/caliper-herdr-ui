// Caliper File & Brief Preview Floating Window (opened by link.js or caliper-deck).

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, readTextFile, closeOverlay, theme, checking, shared } from "herdr";

export default class CaliperPreview extends View {
  init(_props, cx) {
    this.lines = [];
    this.error = null;
    this.loading = true;
    const p = props() || {};
    this.path = p.path || "";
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
              .items_center()
              .gap(8)
              .child(
                div()
                  .px(6)
                  .py(2)
                  .rounded(4)
                  .bg(t.accent)
                  .text_color(t.accent_foreground)
                  .text_size(10)
                  .font_bold()
                  .child(zh ? "预览" : "PREVIEW")
              )
              .child(div().text_size(12).font_semibold().text_color(t.foreground).child(this.path || (zh ? "Caliper 预览" : "Caliper Preview")))
              .when(this.targetLine > 1, (el) =>
                el.child(div().text_size(11).text_color(t.muted).child(`:L${this.targetLine}`))
              )
          )
          .child(
            div()
              .id("preview-close")
              .px(8)
              .py(3)
              .rounded(5)
              .cursor_pointer()
              .bg(t.raised)
              .text_size(11)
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
          .when(this.loading, (el) => el.child(div().text_size(12).text_color(t.muted).child(zh ? "加载中..." : "Loading...")))
          .when(Boolean(this.error), (el) => el.child(div().text_size(12).text_color(t.blocked).child(this.error)))
          .children(slice.map((text, i) => {
            const lineNo = start + i;
            const hit = lineNo === this.targetLine && this.targetLine > 1;
            return h_flex()
              .px(6)
              .py(1)
              .gap(10)
              .rounded(4)
              .when(hit, (el) => el.bg(t.selected))
              .child(div().w(36).text_size(11).text_color(hit ? t.accent : t.dim).child(String(lineNo)))
              .child(div().text_size(11.5).text_color(t.foreground).child(text || " "));
          }))
      );
  }
}
