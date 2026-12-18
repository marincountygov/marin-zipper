import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ZIP_LIB_SRC = fs.readFileSync(path.join(ROOT, "assets/vendor/zip.js/zip-native.min.js"), "utf8");
const APP_SRC = fs.readFileSync(path.join(ROOT, "assets/app.js"), "utf8");
const HTML = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
// marinText as the shell gives it: the shell's word list and the app's, strict so a missing key fails the test.
const { makeText } = createRequire(import.meta.url)(path.join(ROOT, "vendor/marinos/text-core.js"));
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
const marinText = makeText({ shell: readJson("vendor/marinos/text.json"), app: readJson("text.json"), lang: "en", strict: true });

class ClassList {
  constructor(el) {
    this.el = el;
    this.set = new Set();
  }
  _syncFrom(value) {
    this.set = new Set(String(value || "").split(/\s+/).filter(Boolean));
  }
  toggle(name, force) {
    if (force === undefined) {
      if (this.set.has(name)) this.set.delete(name);
      else this.set.add(name);
    } else if (force) {
      this.set.add(name);
    } else {
      this.set.delete(name);
    }
    this.el._className = [...this.set].join(" ");
  }
  contains(name) {
    return this.set.has(name);
  }
}

class FakeElement {
  constructor(tag, id = "") {
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.attrs = {};
    this.dataset = {};
    this.style = {};
    this.children = [];
    this.listeners = new Map();
    this._className = "";
    this.classList = new ClassList(this);
    this.hidden = false;
    this.disabled = false;
    this.readOnly = false;
    this.checked = false;
    this.value = "";
    this.type = "";
    this.textContent = "";
    this.files = [];
    this.max = 100;
    this.validity = "";
  }
  set className(v) {
    this._className = String(v || "");
    this.classList._syncFrom(this._className);
  }
  get className() {
    return this._className;
  }
  set innerHTML(v) {
    if (v === "") this.children = [];
  }
  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
  }
  removeAttribute(name) {
    delete this.attrs[name];
  }
  setCustomValidity(msg) {
    this.validity = msg;
  }
  reportValidity() {
    return !this.validity;
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  async dispatch(type, event = {}) {
    event.type = type;
    event.target = event.target || this;
    event.preventDefault = event.preventDefault || (() => {});
    for (const fn of this.listeners.get(type) || []) {
      await fn(event);
    }
  }
  append(...nodes) {
    for (const node of nodes) {
      if (node && typeof node === "object") this.children.push(node);
    }
  }
  remove() {}
  focus() {}
  select() {}
  click() {
    return this.dispatch("click", { target: this });
  }
  scrollIntoView() {}
  closest(selector) {
    if (selector === "input[type='checkbox'][data-entry-id]" && this.tagName === "INPUT" && this.type === "checkbox" && this.dataset.entryId) {
      return this;
    }
    if (selector === "button[data-download-entry]" && this.tagName === "BUTTON" && this.dataset.downloadEntry) {
      return this;
    }
    return null;
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = (node) => {
      for (const child of node.children || []) {
        if (selector === "input[type='checkbox']" && child.tagName === "INPUT" && child.type === "checkbox") out.push(child);
        if (selector === "button[data-download-entry]" && child.tagName === "BUTTON" && child.dataset.downloadEntry) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
}

function createHarness(initialUrl = "https://example.test/marin-zipper/") {
  const byId = new Map();
  const idRe = /<([a-zA-Z0-9-]+)\b([^>]*?)>/g;
  let match;
  while ((match = idRe.exec(HTML)) !== null) {
    const [, tag, attrs] = match;
    const idMatch = attrs.match(/\bid="([^"]+)"/);
    if (!idMatch) continue;
    const el = new FakeElement(tag, idMatch[1]);
    el.hidden = /\bhidden\b/.test(attrs);
    el.disabled = /\bdisabled\b/.test(attrs);
    const valMatch = attrs.match(/\bvalue="([^"]*)"/);
    if (valMatch) el.value = valMatch[1];
    const typeMatch = attrs.match(/\btype="([^"]*)"/);
    if (typeMatch) el.type = typeMatch[1];
    byId.set(idMatch[1], el);
  }
  byId.get("encryption-strength").value = "3";
  byId.get("compression-level").value = "6";

  const parsed = new URL(initialUrl);
  const body = new FakeElement("body");
  const windowListeners = new Map();
  const downloads = [];
  const marinDownloads = [];
  const objectUrls = new Map();
  let nextObjectId = 1;
  let uploadConfig = null;

  const documentStub = {
    readyState: "complete",
    body,
    getElementById: (id) => byId.get(id) || null,
    querySelector: (sel) => {
      const paramMatch = sel.match(/^\[data-filename-param="([^"]+)"\]$/);
      if (paramMatch) {
        const el = new FakeElement("div");
        el.hidden = true;
        return el;
      }
      return null;
    },
    createElement: (tag) => {
      const el = new FakeElement(tag);
      if (tag === "a") {
        el.click = () => {
          if (el.download && el.href) {
            downloads.push({ name: el.download, blob: objectUrls.get(el.href) });
          }
        };
      }
      return el;
    },
    createDocumentFragment: () => new FakeElement("fragment"),
    addEventListener: () => {}
  };

  const context = {
    console,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (cb) => setTimeout(cb, 0),
    AbortController,
    DOMException,
    Blob,
    File,
    Response,
    TransformStream,
    ReadableStream,
    WritableStream,
    DataView,
    Uint8Array,
    Uint16Array,
    Uint32Array,
    BigInt,
    btoa,
    atob,
    structuredClone,
    TextEncoder,
    TextDecoder,
    CompressionStream,
    DecompressionStream,
    crypto: globalThis.crypto,
    URL: class FakeURL extends URL {
      static createObjectURL(blob) {
        const url = `blob:test/${nextObjectId++}`;
        objectUrls.set(url, blob);
        return url;
      }
      static revokeObjectURL(url) {
        objectUrls.delete(url);
      }
    },
    URLSearchParams,
    document: documentStub,
    marinUpload: (cfg) => {
      uploadConfig = cfg;
      return { open: () => {} };
    },
    marinDownload: ({ content, name }) => {
      marinDownloads.push({ content, name });
    },
    marinText,
    // The shell's tab switch: mark the tab, show its panel, and send marin-tab from the list (it bubbles to #start).
    marinTabSelect: (tab, announce = true) => {
      for (const id of ["create", "extract"]) {
        const chosen = tab.id === `tab-${id}`;
        byId.get(`tab-${id}`).setAttribute("aria-selected", String(chosen));
        byId.get(`panel-${id}`).hidden = !chosen;
      }
      if (announce) return byId.get("start").dispatch("marin-tab", { detail: { list: "zip-mode", tab: tab.id.replace("tab-", "") } });
    },
    matchMedia: () => ({ matches: true }),
    history: {
      replaceState: (_s, _t, nextUrl) => {
        const u = new URL(nextUrl);
        context.location.href = u.toString();
        context.location.search = u.search;
        context.location.hash = u.hash;
      }
    },
    addEventListener: (type, fn) => {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    },
    location: {
      href: parsed.toString(),
      search: parsed.search,
      hash: parsed.hash
    }
  };
  context.window = context;
  context.self = context;
  context.globalThis = context;

  vm.createContext(context);
  vm.runInContext(ZIP_LIB_SRC, context);
  vm.runInContext(APP_SRC, context);

  return {
    byId,
    context,
    downloads,
    marinDownloads,
    getUploadConfig: () => uploadConfig,
    async dispatchWindow(type, event = {}) {
      event.preventDefault = event.preventDefault || (() => {});
      for (const fn of windowListeners.get(type) || []) {
        await fn(event);
      }
    }
  };
}

test("initializes Create ZIP tab by default with query-driven filename fields", () => {
  const { byId } = createHarness("https://example.test/marin-zipper/?currentdate&county=Marin&lastname=Garcia&dob=1980-01-01");
  assert.equal(byId.get("tab-create").getAttribute("aria-selected"), "true");
  assert.equal(byId.get("panel-create").hidden, false);
  assert.equal(byId.get("panel-extract").hidden, true);
  assert.equal(byId.get("filename-fields").hidden, false);
  assert.match(byId.get("zip-name").value, /^\d{4}-\d{2}-\d{2}_Marin_Garcia_1980-01-01\.zip$/);
});

test("opens on Extract ZIP tab via ?mode=extract or #extract", () => {
  const viaQuery = createHarness("https://example.test/marin-zipper/?mode=extract");
  assert.equal(viaQuery.byId.get("tab-extract").getAttribute("aria-selected"), "true");
  assert.equal(viaQuery.byId.get("panel-extract").hidden, false);
  assert.equal(viaQuery.byId.get("panel-create").hidden, true);

  const viaHash = createHarness("https://example.test/marin-zipper/#extract");
  assert.equal(viaHash.byId.get("tab-extract").getAttribute("aria-selected"), "true");
  assert.equal(viaHash.byId.get("panel-extract").hidden, false);
});

test("encrypts files with AES-256, rejects wrong password, extracts exact bytes, and repackages unencrypted ZIP", async () => {
  const h = createHarness();
  const noteBytes = new TextEncoder().encode("Fictitious Marin Zipper test\r\nLine 2 Caf\u00e9 \u2603\n");
  const binBytes = new Uint8Array(Array.from({ length: 512 }, (_, i) => i % 256));

  const fileInput = h.byId.get("file-input");
  fileInput.files = [
    new File([noteBytes], "note.txt", { type: "text/plain" }),
    new File([binBytes], "bytes.bin", { type: "application/octet-stream" })
  ];
  await fileInput.dispatch("change");
  assert.equal(h.byId.get("selected-count").textContent, "2 files");

  await h.byId.get("generate-password-button").click();
  const generated = h.byId.get("zip-password").value;
  assert.ok(generated.length >= 12);
  assert.equal(h.byId.get("zip-password-confirm").value, generated);
  assert.equal(h.byId.get("create-zip-button").disabled, false);

  await h.byId.get("toggle-password-button").click();
  assert.equal(h.byId.get("zip-password").type, "text");
  assert.equal(h.byId.get("zip-password-confirm").type, "text");

  await h.byId.get("zip-form").dispatch("submit");
  assert.equal(h.downloads.length, 1);
  const encryptedBlob = h.downloads[0].blob;
  assert.equal(h.downloads[0].name, "marin-encrypted-files.zip");

  await h.context.marinTabSelect(h.byId.get("tab-extract"));
  assert.equal(h.byId.get("panel-extract").hidden, false);
  assert.match(h.context.location.search, /mode=extract/);

  const zipFile = new File([await encryptedBlob.arrayBuffer()], "marin-encrypted-files.zip", { type: "application/zip" });
  h.getUploadConfig().onFile(zipFile);
  assert.equal(h.byId.get("selected-file-name").textContent, "marin-encrypted-files.zip");
  assert.equal(h.byId.get("open-zip-button").disabled, false);

  h.byId.get("extract-password").value = "Wrong-Password-2026!";
  await h.byId.get("unzip-form").dispatch("submit");
  assert.match(h.byId.get("app-status-message").className, /app-alert--danger/);
  assert.equal(h.byId.get("results-card").hidden, true);

  h.byId.get("extract-password").value = generated;
  await h.byId.get("unzip-form").dispatch("submit");
  assert.equal(h.byId.get("app-status-message").textContent, "Extracted 2 files.");
  assert.equal(h.byId.get("results-card").hidden, false);

  const dlButtons = h.byId.get("results-body").querySelectorAll("button[data-download-entry]");
  assert.equal(dlButtons.length, 2);
  for (const btn of dlButtons) {
    await h.byId.get("results-body").dispatch("click", { target: btn });
  }
  assert.equal(h.marinDownloads.length, 2);
  assert.equal(
    crypto.createHash("sha256").update(new Uint8Array(await h.marinDownloads[0].content.arrayBuffer())).digest("hex"),
    crypto.createHash("sha256").update(noteBytes).digest("hex")
  );
  assert.equal(
    crypto.createHash("sha256").update(new Uint8Array(await h.marinDownloads[1].content.arrayBuffer())).digest("hex"),
    crypto.createHash("sha256").update(binBytes).digest("hex")
  );

  await h.byId.get("download-selected-button").click();
  assert.equal(h.marinDownloads.length, 3);
  assert.equal(h.marinDownloads[2].name, "marin-encrypted-files-unencrypted.zip");
});

test("isolates upload callbacks and drops between Create ZIP, Extract ZIP, and hidden #start", async () => {
  const h = createHarness();
  const fakeFile = new File(["hello"], "hello.txt", { type: "text/plain" });

  // marinUpload callbacks while Create ZIP is active must be ignored
  h.getUploadConfig().onFile(fakeFile);
  h.getUploadConfig().onMessage("Should be ignored");
  assert.equal(h.byId.get("selected-file-name").textContent, "No ZIP selected");

  // Dropping while on Extract ZIP does not add to Create ZIP's file list
  await h.context.marinTabSelect(h.byId.get("tab-extract"));
  await h.dispatchWindow("drop", {
    dataTransfer: { types: ["Files"], files: [fakeFile], items: [] }
  });
  assert.equal(h.byId.get("selected-count").textContent, "0 files");

  // marinUpload callback while #start is hidden (e.g. #about) must be ignored
  h.byId.get("start").hidden = true;
  h.getUploadConfig().onFile(new File(["zip"], "sample.zip", { type: "application/zip" }));
  assert.equal(h.byId.get("selected-file-name").textContent, "No ZIP selected");
});
