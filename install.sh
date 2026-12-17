#!/usr/bin/env bash
set -euo pipefail

REPO_SLUG="kovarit/caliper-herdr-ui"
REF="${CALIPER_UI_REF:-main}"
HERDR_APP_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
MANAGED_MODS=(caliper-bar caliper-deck caliper-links)
SWITCH_LAYOUT=0
UNINSTALL=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --ref) REF="${2:?missing value for --ref}"; shift 2 ;;
    --switch-layout) SWITCH_LAYOUT=1; shift ;;
    --uninstall) UNINSTALL=1; shift ;;
    -h|--help)
      echo "Usage: ./install.sh [--ref BRANCH|TAG] [--switch-layout] [--uninstall]"
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done

if [[ "$UNINSTALL" -eq 1 ]]; then
  echo "=== Caliper Herdr UI - Uninstall (Unix) ==="
  if [[ -f "$HERDR_APP_HOME/layouts/caliper.json" ]]; then
    rm -f "$HERDR_APP_HOME/layouts/caliper.json"
    echo "  [REMOVED] $HERDR_APP_HOME/layouts/caliper.json"
  fi
  for m in "${MANAGED_MODS[@]}"; do
    if [[ -d "$HERDR_APP_HOME/mods/$m" ]]; then
      rm -rf "$HERDR_APP_HOME/mods/$m"
      echo "  [REMOVED] $HERDR_APP_HOME/mods/$m"
    fi
  done
  echo "Uninstall complete. Other Herdr layouts and mods were untouched."
  exit 0
fi

TEMP_DIR=""
cleanup() {
  if [[ -n "$TEMP_DIR" && -d "$TEMP_DIR" ]]; then
    rm -rf "$TEMP_DIR"
  fi
}
trap cleanup EXIT

SRC_ROOT=""
if [[ -n "${BASH_SOURCE[0]:-}" && -f "${BASH_SOURCE[0]}" ]]; then
  CAND="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  [[ -f "$CAND/layouts/caliper.json" ]] && SRC_ROOT="$CAND"
fi

if [[ -z "$SRC_ROOT" ]]; then
  TEMP_DIR="$(mktemp -d)"
  if [[ "$REF" =~ ^v[0-9]+\.[0-9]+\.[0-9]+ ]]; then
    TAR_URL="https://github.com/$REPO_SLUG/archive/refs/tags/$REF.tar.gz"
  else
    TAR_URL="https://github.com/$REPO_SLUG/archive/$REF.tar.gz"
  fi
  echo "[Download] Fetching $REPO_SLUG ($REF)..."
  curl -fsSL "$TAR_URL" | tar -xz -C "$TEMP_DIR"
  for d in "$TEMP_DIR"/*; do
    if [[ -f "$d/layouts/caliper.json" ]]; then
      SRC_ROOT="$d"
      break
    fi
  done
  [[ -n "$SRC_ROOT" ]] || { echo "Downloaded archive missing layouts/caliper.json." >&2; exit 1; }
fi

mkdir -p "$HERDR_APP_HOME/layouts"
cp -f "$SRC_ROOT/layouts/caliper.json" "$HERDR_APP_HOME/layouts/caliper.json"
echo "  [OK] Layout -> $HERDR_APP_HOME/layouts/caliper.json"

for m in "${MANAGED_MODS[@]}"; do
  rm -rf "$HERDR_APP_HOME/mods/$m"
  mkdir -p "$HERDR_APP_HOME/mods/$m"
  cp -R "$SRC_ROOT/mods/$m/." "$HERDR_APP_HOME/mods/$m/"
  echo "  [OK] Mod    -> $HERDR_APP_HOME/mods/$m"
done

if command -v herdr-app >/dev/null 2>&1; then
  for m in "${MANAGED_MODS[@]}"; do
    herdr-app check "$HERDR_APP_HOME/mods/$m"
  done
  if [[ "$SWITCH_LAYOUT" -eq 1 ]]; then
    herdr-app do layout.switch --name caliper
  else
    echo ""
    echo "Switch to the Caliper layout anytime:"
    echo "  herdr-app do layout.switch --name caliper"
  fi
fi
