# Marin Zipper

Zip and password-protect files in your browser

Browser-only MarinOS app for creating password-protected AES-encrypted ZIP files and decrypting or extracting ZIP files locally with the official vendored zip.js native browser build and Marin App Shell.

## Home screen

The app can be added to a phone's, tablet's or computer's home screen, where it opens in its own window. After one visit with a connection, it also opens offline. It comes from the shared App Shell (`pwa:` in `marin.yml`).

## Security

Marin Zipper follows the [MarinOS security standard](https://github.com/marincountygov/marin-digital-standards/blob/main/security/standard.md). See [`SECURITY.md`](SECURITY.md) to report an issue, or the app's own `#security` section for a plain-language summary.

## Files

- `index.html` - MarinOS shell web components (`marin-os-banner`, `marin-app-header`, `marin-app-info`, `marin-app-footer`), Create ZIP and Extract ZIP tab panels, forms, file lists, and full-page drag-and-drop overlay.
- `text.json` - Every word the page and script show, by key (`python3 vendor/marinos/build-text.py .` writes them into `index.html`).
- `tabs.json` - The Create ZIP and Extract ZIP tabs; the shell draws and switches them.
- `assets/app.css` - App-specific styles.
- `assets/app.js` - What happens when a tab opens, file and folder selection, full-page drag-and-drop, query-driven ZIP filename fields, password handling, AES-encrypted ZIP creation, ZIP decryption/extraction, individual downloads, and unencrypted ZIP repackaging.
- `assets/vendor/zip.js/zip-native.min.js` - Official vendored zip.js native browser build.
- `vendor/marinos/` - Vendored Marin App Shell release (do not edit vendored shell files directly).
- `vendor/fonts/open-sans/OFL.txt` - Open Sans license file.

## Local development

Serve over local HTTP rather than opening `file://` directly because the shell fetches local JSON and catalog resources:

```bash
python3 -m http.server 8765
```

Then open `http://127.0.0.1:8765/` (or `http://127.0.0.1:8765/?mode=extract` to open on the Extract ZIP tab).

## Local-first runtime assets

Marin Zipper serves required runtime CSS, JavaScript, and font references from local first-party paths. Do not add Google Fonts, Adobe Fonts, jsDelivr, unpkg, cdnjs, or other runtime CDN/static asset references.

Required local font files:

```text
vendor/fonts/Jost-wght.ttf
vendor/fonts/open-sans/OpenSans-VariableFont_wdth,wght.woff2
vendor/fonts/open-sans/OFL.txt
```

The Open Sans WOFF2 file and Jost TTF file must be present before publishing. They may be omitted from AI-generated transfer zips and then copied back into the paths above.

## MarinOS integration

The app vendors Marin App Shell under `vendor/marinos/`, and the pinned shell version is recorded in `marin.yml`. The shell owns shared MarinOS structure and behavior while application-specific logic remains in the app's own files.

## Notes

- Files, ZIP archives, and passwords are processed locally in the browser and are not uploaded by this page.
- `assets/vendor/zip.js/zip-native.min.js` is local to this bundle. No zip.js CDN dependency is required.
- The Updates page loads release information via the shell.
- Browser memory limits can affect very large ZIP files because archives and extracted file blobs are held in browser memory until cleared or the page is reloaded.

## Query-driven file naming

When the page URL includes supported filename parameters, Marin Zipper opens on the Create ZIP tab, reveals matching filename fields, and generates the ZIP name from populated values in this order:

```text
currentdate_county_lastname_dob.zip
```

Example:

```text
index.html?currentdate&county=Marin&lastname=Garcia&dob=1980-01-01
```

If today's date were 2026-08-28, that example creates a generated ZIP filename like:

```text
2026-08-28_Marin_Garcia_1980-01-01.zip
```

Behavior:

- `currentdate` is presence-based and prepopulates the current browser date as `yyyy-mm-dd`.
- `county`, `lastname`, and `dob` are value-based and prepopulate only when values are supplied.
- Empty filename fields are skipped.
- Filename values are sanitized for Windows/macOS-safe filenames before the ZIP is downloaded.

Do not include sensitive information in file names unless the naming format has been approved for the workflow.

## Encrypted ZIP compatibility

Marin Zipper creates WinZip AES-encrypted ZIP files and extracts standard and WinZip AES-encrypted ZIP files. Windows File Explorer cannot reliably extract AES-encrypted archives. Use Marin Zipper's Extract ZIP tab, 7-Zip, WinRAR, WinZip, PeaZip, or another AES ZIP-compatible extractor.

## Encrypted ZIP browser regression test

The round-trip integration test lives in `tests/browser_roundtrip.py` with pinned, test-only dependencies in `tests/requirements.txt`. The test creates two wholly synthetic files, downloads an AES-256 encrypted ZIP through the Create ZIP tab, switches to the Extract ZIP tab, checks that an incorrect password is rejected, then extracts and compares every decrypted file byte-for-byte (including its SHA-256 digest) and verifies unencrypted ZIP repackaging. No runtime dependencies are added to the deployed application.

Install the test dependencies and a compatible Chromium once:

```bash
python3 -m pip install -r tests/requirements.txt
python3 -m playwright install chromium
```

From this repository, run the static checks and browser integration test:

```bash
bash scripts/check.sh --browser
```

In a browser runner that prohibits localhost navigation, the equivalent JavaScript/download workflow can be tested by injecting the checked-in application assets into in-memory browser pages:

```bash
bash scripts/check.sh --browser-in-memory
```

The in-memory mode does **not** verify HTTP delivery; the regular `--browser` mode remains the preferred integration check. Both modes block external network requests. Use `CHROMIUM_EXECUTABLE=/path/to/chromium` to select an installed Chromium binary if necessary.
