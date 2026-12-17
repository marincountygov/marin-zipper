# Marin Zipper

Browser-only MarinOS tool for creating AES-encrypted ZIP files and extracting or decrypting ZIP files locally.

## Standards and references

- [marin-ui](https://github.com/marincountygov/marin-ui) — shared components, tokens, and accessibility patterns.
- [marin-app-shell](https://github.com/marincountygov/marin-app-shell) — vendored runtime shell in `vendor/marinos/` (do not edit `vendor/marinos/` directly; upgrade with `marin-app-shell/scripts/install.sh`).
- [marin-digital-standards](https://github.com/marincountygov/marin-digital-standards) — accessibility, content design, security, and runtime-dependency standards.
- [marin-skills](https://github.com/marincountygov/marin-skills) — build and maintenance workflows (`marin-app-builder`, `app-maintainer`, `security-review`, `accessibility-review`).

## Local conventions

- Keep both **Create ZIP** (`#panel-create`) and **Extract ZIP** (`#panel-extract`) inside `#start`. The tab list comes from `tabs.json`: the shell switches panels and sends `marin-tab`, which `assets/app.js` listens for.
- Every word a person sees is in `text.json`, never typed into `index.html` or `assets/app.js`. Change wording there, then run `python3 vendor/marinos/build-text.py .`; in the script use `marinText(key, values)`.
- Preserve `marinUpload` on Extract ZIP (`overlay: false` so it coordinates cleanly with Create ZIP's directory-walking drop handler) and `marinDownload` for extracted downloads.
- Run `bash scripts/check.sh` after changes (and `--browser` or `--browser-in-memory` when Playwright is available).

## Outside code

Do not add a library, package, font, GitHub Action, container, outside script or copied code on your own. This goes for people and tools, tests included.

1. Try without it: the browser, Node or Python, the App Shell, Marin UI, or something already on `marin-digital-standards/security/approved-dependencies.json`.
2. If that does not work, stop. Fill in the request form in `marin-digital-standards/security/dependencies.md` and give it to the platform owner.
3. Add it only after the list has it, at the exact version listed.

`.github/workflows/shared-checks.yml` checks every pull request against the list. Never change that file, or hide a file from the check, to make it pass.
