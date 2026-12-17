// Caliper terminal link handler: Ctrl/Cmd-click file:line or spilled brief paths to open an in-app preview window.

import { openOverlay } from "herdr";

export function handleLink(click) {
  if (!click?.link || click.link.kind !== "file") return "pass";
  const targetPath = click.link.path || click.link.raw;
  if (!targetPath) return "pass";

  openOverlay({
    kind: "window",
    mod: "caliper-links",
    props: {
      path: targetPath,
      line: click.link.line || 1,
      cwd: click.source?.cwd || null,
      machine: click.source?.machine || null,
    },
    key: "caliper-preview",
    width: 720,
    height: 540,
  });
  return "handled";
}
