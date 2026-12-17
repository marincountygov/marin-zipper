#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
SHELL_DIR="$ROOT_DIR/../marin-app-shell"
BROWSER_MODE=""
case "${1:-}" in
  '') ;;
  --browser) BROWSER_MODE="http" ;;
  --browser-in-memory) BROWSER_MODE="in-memory" ;;
  -h|--help)
    printf 'Usage: bash scripts/check.sh [--browser|--browser-in-memory]\n'
    exit 0
    ;;
  *) printf 'Unknown option: %s\n' "$1" >&2; exit 2 ;;
esac
command -v python3 >/dev/null 2>&1 || { printf 'ERROR: Python 3 is required.\n' >&2; exit 1; }

bash -n "$ROOT_DIR/scripts/check.sh"
# Every page must carry the content and referrer policy that security.json declares.
python3 "$ROOT_DIR/scripts/sync-security-meta.py" --check
python3 "$ROOT_DIR/tests/test_security_meta.py"
python3 "$ROOT_DIR/tests/test_merged_html.py"
if [[ -f "$SHELL_DIR/scripts/install.py" ]]; then
  python3 "$SHELL_DIR/scripts/install.py" --check "$ROOT_DIR"
else
  printf 'SKIP: marin-app-shell is not next to this repo; shell integrity was not checked.\n' >&2
fi
# The button audit ships with the shell release; use the installed copy so it matches the installed shell.
python3 "$ROOT_DIR/vendor/marinos/audit-buttons.py" "$ROOT_DIR" --fail
# Lists copy, download, file reading and upload code the app does itself; it must list nothing.
python3 "$ROOT_DIR/vendor/marinos/audit-shared-helpers.py" "$ROOT_DIR" --fail
# An h1 has one of two sizes (Marin UI 1.41.0); this lists app CSS that sets its own size and must list nothing.
python3 "$ROOT_DIR/vendor/marinos/audit-h1.py" "$ROOT_DIR" --fail
# Outside code must be on the approved list (marin-digital-standards/security/dependencies.md). GitHub runs this on every pull request too.
if [[ -f "$ROOT_DIR/../marin-app-shell/scripts/audit-dependencies.py" && -f "$ROOT_DIR/../marin-digital-standards/security/approved-dependencies.json" ]]; then
  python3 "$ROOT_DIR/../marin-app-shell/scripts/audit-dependencies.py" "$ROOT_DIR" --fail
else
  printf 'SKIP: marin-app-shell and marin-digital-standards are not next to this repo; outside code was not checked.\n' >&2
fi
python3 "$ROOT_DIR/vendor/marinos/audit-footer.py" "$ROOT_DIR" --fail
python3 "$ROOT_DIR/vendor/marinos/audit-header.py" "$ROOT_DIR" --fail
python3 "$ROOT_DIR/vendor/marinos/audit-links.py" "$ROOT_DIR" --fail
python3 "$ROOT_DIR/vendor/marinos/audit-actions.py" "$ROOT_DIR" --fail
python3 "$ROOT_DIR/vendor/marinos/audit-descriptions.py" "$ROOT_DIR" --fail
# No chart library: the shell draws every chart (App Shell 3.13.0).
python3 "$ROOT_DIR/vendor/marinos/audit-charts.py" "$ROOT_DIR" --fail
# Every MarinOS address comes from the catalog (App Shell 3.14.0); this lists one written by hand and must list nothing.
python3 "$ROOT_DIR/vendor/marinos/audit-hosts.py" "$ROOT_DIR" --fail
# Card styles come from Marin UI (1.42.0); this lists copies and redrawn card surfaces and must list nothing.
python3 "$ROOT_DIR/vendor/marinos/audit-cards.py" "$ROOT_DIR" --fail
# Heading levels, form field names and the main landmark (App Shell 2.11.0); it must list no problems.
python3 "$ROOT_DIR/vendor/marinos/audit-a11y.py" "$ROOT_DIR" --fail
# Install and offline files (App Shell 3.16.0): sw.js, the manifest and icons must match marin.yml pwa: and the pages.
python3 "$ROOT_DIR/vendor/marinos/audit-pwa.py" "$ROOT_DIR" --fail
# Words come from text.json and tabs from tabs.json (App Shell 3.18.0); the page must match them and hold no typed words.
python3 "$ROOT_DIR/vendor/marinos/build-text.py" "$ROOT_DIR" --check
python3 "$ROOT_DIR/vendor/marinos/audit-text.py" "$ROOT_DIR" --fail
if command -v node >/dev/null 2>&1; then
  node --check "$ROOT_DIR/assets/app.js"
  printf 'JavaScript syntax: PASS\n'
  node --test "$ROOT_DIR/tests/test_app_flow.mjs"
else
  printf 'SKIP: Node is unavailable; JavaScript syntax and flow tests were not checked.\n' >&2
fi

if [[ -n "$BROWSER_MODE" ]]; then
  TEST_RUNNER="$ROOT_DIR/tests/browser_roundtrip.py"
  if [[ ! -f "$TEST_RUNNER" ]]; then
    printf 'ERROR: The browser round-trip test is missing from this checkout.\n' >&2
    exit 1
  fi
  # An empty array is "unbound" under set -u in bash 3.2 (the bash macOS ships), so it is expanded only when it has items.
  EXTRA_ARGS=()
  if [[ "$BROWSER_MODE" == "in-memory" ]]; then EXTRA_ARGS+=(--in-memory); fi
  python3 "$TEST_RUNNER" ${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"} \
    --app-dir "$ROOT_DIR"
  # Install, offline and updates, shared by every app (App Shell 3.16.2). axe-core comes from the shell next to this repo.
  # An empty array is "unbound" under set -u in bash 3.2 (the bash macOS ships), so it is expanded only when it has items.
  PWA_ARGS=()
  AXE="$ROOT_DIR/../marin-app-shell/tests/vendor/axe-core/axe.min.js"
  [[ -f "$AXE" ]] && PWA_ARGS+=(--axe "$AXE")
  python3 "$ROOT_DIR/vendor/marinos/browser-pwa.py" "$ROOT_DIR" ${PWA_ARGS[@]+"${PWA_ARGS[@]}"}
else
  printf 'SKIP: Browser tests not requested; run with --browser or --browser-in-memory.\n'
fi
printf 'Requested checks completed successfully.\n'
