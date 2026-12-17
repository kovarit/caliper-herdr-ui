# Caliper Studio — Herdr Layout & Mod Recipe

A precision instrument workspace for multi-model AI orchestration in **Herdr** (`herdr-app` + `hc`), built as the native GPUI visual companion for [Caliper](https://github.com/kovarit/caliper).

## What It Builds
- **Top Precision Vernier Bar (`mods/caliper-bar/`)**: 42px full-width graduated millimeter scale displaying live pipeline stages (default 5-step or per-project `.caliper/pipeline.json`), sliding GPU vernier cursor, hardware gate LED array, 3-mode Studio switcher (`Focus` / `Cockpit` / `Grid`), and bilingual `中文 / EN` toggle.
- **Right Mission Caliper Cockpit (`mods/caliper-deck/`)**:
  - **Task Contract / Repo Readiness**: renders `<git-dir>/caliper-run.json` (goal, playbook, P0/P1 counters, whitelist chips) or repo readiness LEDs (`AGENTS.md` + `.caliper/pipeline.json` with 1-click starter generator).
  - **Interactive Quick Dispatch**: native GPUI `Input` + 4 model-icon role launchers (`codex-search`, `codex-arch`, `codex-impl`, `codex-review`) that directly run `hc run --bg` and attach `caliper.*` labels (right-click any role to preview its template `.md`).
  - **Live Worker Matrix & Studio Grid**: per-worker model icons, elapsed timer, 3px breathing edge, `Peek` / `Split` / `Brief` / `Stop` / `Clean`, plus 1-click `Tile Grid` and `Park Splits`.
  - **Hardware Gate LED Matrix & Smart Risk Guard**: parses `AGENTS.md` objective gates, runs them live with a segmented health bar & `EXIT 0 / N` badges, and surfaces only high-risk / out-of-whitelist / untracked (`git add -N`) hits.
  - **Graphical Handoff Tab**: 2x2 icon context cards, recent `.git/caliper-briefs/`, 1-click clipboard copy & new handoff tab.
- **Terminal Link Preview (`mods/caliper-links/`)**: Ctrl/Cmd-click `file:line` or brief paths in terminal output to preview in a floating window.

## Install via Agent
Tell your Herdr agent:
```text
Read ~/.config/herdr-app/AGENTS.md, then install the Caliper Studio layout from https://github.com/kovarit/caliper-herdr-ui and switch to the "caliper" layout.
```
