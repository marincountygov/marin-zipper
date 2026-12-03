# Marin Zipper

Browser-only MarinOS tool for creating AES-encrypted ZIP files and extracting or decrypting ZIP files locally.

## Standards and references

- [marin-ui](https://github.com/marincountygov/marin-ui) — shared components, tokens, and accessibility patterns.
- [marin-app-shell](https://github.com/marincountygov/marin-app-shell) — vendored runtime shell in `vendor/marinos/` (do not edit `vendor/marinos/` directly; upgrade with `marin-app-shell/scripts/install.sh`).
- [marin-digital-standards](https://github.com/marincountygov/marin-digital-standards) — accessibility, content design, security, and runtime-dependency standards.
- [marin-skills](https://github.com/marincountygov/marin-skills) — build and maintenance workflows (`marin-app-builder`, `app-maintainer`, `security-review`, `accessibility-review`).

## Local conventions

- Keep both **Create ZIP** (`#panel-create`) and **Extract ZIP** (`#panel-extract`) inside `#start` using the shell's `.tab-list` / `.tab-button` (`role="tablist"`) pattern.
- Preserve `marinUpload` on Extract ZIP (`overlay: false` so it coordinates cleanly with Create ZIP's directory-walking drop handler) and `marinDownload` for extracted downloads.
- Run `bash scripts/check.sh` after changes (and `--browser` or `--browser-in-memory` when Playwright is available).
