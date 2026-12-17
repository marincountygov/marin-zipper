(() => {
  "use strict";

  const PASSWORD_MIN_LENGTH = 12;
  const CREATE_LARGE_FILE_WARNING_BYTES = 2 * 1024 * 1024 * 1024;
  const EXTRACT_LARGE_FILE_WARNING_BYTES = 250 * 1024 * 1024;
  const PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*()-_=+[]{}";
  const DEFAULT_CREATE_ZIP_FILENAME = "marin-encrypted-files.zip";
  const DEFAULT_EXTRACT_ZIP_FILENAME = "marin-unzipped-files.zip";
  const FILENAME_PARAM_KEYS = ["currentdate", "county", "lastname", "dob"];
  const WINDOWS_RESERVED_FILENAMES = new Set([
    "CON", "PRN", "AUX", "NUL",
    "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
    "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9"
  ]);

  const state = {
    activeTab: "create",
    dragDepth: 0,
    create: {
      items: [],
      nextId: 1,
      isBusy: false,
      abortController: null,
      downloadUrl: null,
      filenameBuilderActive: false,
      filenameParamKeys: []
    },
    extract: {
      zipFile: null,
      extractedItems: [],
      selectedIds: new Set(),
      isBusy: false,
      abortController: null
    }
  };

  let elements = null;

  function getElements() {
    return {
      body: document.body,
      status: document.getElementById("app-status-message"),
      startSection: document.getElementById("start"),
      dropOverlayTitle: document.getElementById("drop-overlay-title"),
      dropOverlayText: document.getElementById("drop-overlay-text"),
      tabCreate: document.getElementById("tab-create"),
      tabExtract: document.getElementById("tab-extract"),
      create: {
        dropzone: document.getElementById("create-dropzone"),
        chooseFilesButton: document.getElementById("choose-files-button"),
        chooseFolderButton: document.getElementById("choose-folder-button"),
        clearFilesButton: document.getElementById("clear-files-button"),
        fileInput: document.getElementById("file-input"),
        folderInput: document.getElementById("folder-input"),
        fileList: document.getElementById("file-list"),
        emptyFiles: document.getElementById("empty-files"),
        selectedCount: document.getElementById("selected-count"),
        selectedSize: document.getElementById("selected-size"),
        largeFileWarning: document.getElementById("large-file-warning"),
        form: document.getElementById("zip-form"),
        filenameFields: document.getElementById("filename-fields"),
        filenameFieldGroups: Object.fromEntries(
          FILENAME_PARAM_KEYS.map((key) => [key, document.querySelector(`[data-filename-param="${key}"]`)])
        ),
        filenameInputs: {
          currentdate: document.getElementById("filename-currentdate"),
          county: document.getElementById("filename-county"),
          lastname: document.getElementById("filename-lastname"),
          dob: document.getElementById("filename-dob")
        },
        zipName: document.getElementById("zip-name"),
        zipNameHelp: document.getElementById("zip-name-help"),
        password: document.getElementById("zip-password"),
        passwordConfirm: document.getElementById("zip-password-confirm"),
        passwordHelp: document.getElementById("password-help"),
        generatePasswordButton: document.getElementById("generate-password-button"),
        togglePasswordButton: document.getElementById("toggle-password-button"),
        encryptionStrength: document.getElementById("encryption-strength"),
        compressionLevel: document.getElementById("compression-level"),
        createZipButton: document.getElementById("create-zip-button"),
        cancelButton: document.getElementById("cancel-button"),
        progressWrap: document.getElementById("progress-wrap"),
        progress: document.getElementById("zip-progress"),
        progressText: document.getElementById("progress-text"),
        downloadLink: document.getElementById("download-link")
      },
      extract: {
        dropzone: document.getElementById("extract-dropzone"),
        chooseZipButton: document.getElementById("choose-zip-button"),
        clearZipButton: document.getElementById("clear-zip-button"),
        zipInput: document.getElementById("zip-input"),
        selectedFileName: document.getElementById("selected-file-name"),
        selectedFileSize: document.getElementById("selected-file-size"),
        largeFileWarning: document.getElementById("extract-large-file-warning"),
        zipDetails: document.getElementById("zip-details"),
        zipDetailName: document.getElementById("zip-detail-name"),
        zipDetailSize: document.getElementById("zip-detail-size"),
        form: document.getElementById("unzip-form"),
        password: document.getElementById("extract-password"),
        togglePasswordButton: document.getElementById("toggle-extract-password-button"),
        openZipButton: document.getElementById("open-zip-button"),
        cancelButton: document.getElementById("extract-cancel-button"),
        progressWrap: document.getElementById("extract-progress-wrap"),
        progress: document.getElementById("unzip-progress"),
        progressText: document.getElementById("extract-progress-text"),
        resultsCard: document.getElementById("results-card"),
        extractedCount: document.getElementById("extracted-count"),
        extractedSize: document.getElementById("extracted-size"),
        selectedCount: document.getElementById("extracted-selected-count"),
        selectAllButton: document.getElementById("select-all-button"),
        clearSelectionButton: document.getElementById("clear-selection-button"),
        outputZipName: document.getElementById("output-zip-name"),
        downloadSelectedButton: document.getElementById("download-selected-button"),
        resultsEmpty: document.getElementById("results-empty"),
        resultsBody: document.getElementById("results-body")
      }
    };
  }

  function configureZipJs() {
    if (window.zip?.configure) {
      window.zip.configure({
        useWebWorkers: false,
        useCompressionStream: true
      });
    }
  }

  function setStatus(message, type = "info") {
    if (!elements?.status) return;
    if (!message) {
      elements.status.textContent = "";
      elements.status.className = "";
      return;
    }
    const alertType = type === "error" ? "danger" : type;
    elements.status.textContent = message;
    elements.status.className = `app-alert app-alert--${alertType}`;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return marinText("page.bytes", { count: 0 });
    if (bytes < 1024) return marinText("page.bytes", { count: bytes });
    const units = ["bytes", "KB", "MB", "GB", "TB"];
    let value = bytes;
    let unitIndex = 0;
    while (value >= 1024 && unitIndex < units.length - 1) {
      value /= 1024;
      unitIndex += 1;
    }
    const decimals = unitIndex === 0 || value >= 100 ? 0 : 1;
    return `${value.toFixed(decimals)} ${units[unitIndex]}`;
  }

  function safeNumber(value) {
    return Number.isFinite(Number(value)) ? Number(value) : 0;
  }

  function formatCurrentDate(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function sanitizeZipFileName(value, fallback = DEFAULT_CREATE_ZIP_FILENAME) {
    const trimmed = String(value || fallback).trim();
    const withoutUnsafe = trimmed
      .replace(/[<>:"\\|?*\x00-\x1F]/g, "_")
      .replace(/^\.+/, "")
      .trim() || fallback;
    return withoutUnsafe.toLowerCase().endsWith(".zip") ? withoutUnsafe : `${withoutUnsafe}.zip`;
  }

  function sanitizeFilenameComponent(value) {
    let clean = String(value || "").trim();
    if (typeof clean.normalize === "function") {
      clean = clean.normalize("NFKC");
    }
    clean = clean
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, "-")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^[._-]+|[._-]+$/g, "");

    if (WINDOWS_RESERVED_FILENAMES.has(clean.toUpperCase())) {
      clean = `${clean}-file`;
    }
    return clean;
  }

  function normalizeDisplayPath(path) {
    return String(path || "file")
      .replace(/\\/g, "/")
      .replace(/^\/+/, "")
      .replace(/\/+$/g, "") || "file";
  }

  function sanitizeEntrySegment(segment, fallback = "file", { stripEdgeDotsAndSpaces = false, rejectReserved = false } = {}) {
    let clean = String(segment || "")
      .replace(/[<>:"\\|?*\x00-\x1F]/g, "_")
      .replace(/\s+/g, " ")
      .trim();
    if (stripEdgeDotsAndSpaces) {
      clean = clean.replace(/^[. ]+|[. ]+$/g, "");
    }
    if (!clean || clean === "." || clean === "..") clean = fallback;
    if (rejectReserved && WINDOWS_RESERVED_FILENAMES.has(clean.toUpperCase())) {
      clean = `${clean}-file`;
    }
    return clean;
  }

  function normalizeEntryPath(path, options) {
    const value = normalizeDisplayPath(path).replace(/^[a-zA-Z]:\//, "");
    const parts = value
      .split("/")
      .map((part) => sanitizeEntrySegment(part, "", options))
      .filter(Boolean);
    return parts.join("/") || "file";
  }

  function makeUniqueEntryPath(path, usedPaths, options) {
    const normalizedPath = normalizeEntryPath(path, options);
    if (!usedPaths.has(normalizedPath)) {
      usedPaths.add(normalizedPath);
      return normalizedPath;
    }

    const slashIndex = normalizedPath.lastIndexOf("/");
    const folder = slashIndex >= 0 ? `${normalizedPath.slice(0, slashIndex + 1)}` : "";
    const filename = slashIndex >= 0 ? normalizedPath.slice(slashIndex + 1) : normalizedPath;
    const dotIndex = filename.lastIndexOf(".");
    const hasExtension = dotIndex > 0;
    const base = hasExtension ? filename.slice(0, dotIndex) : filename;
    const extension = hasExtension ? filename.slice(dotIndex) : "";

    let counter = 2;
    let candidate = `${folder}${base} (${counter})${extension}`;
    while (usedPaths.has(candidate)) {
      counter += 1;
      candidate = `${folder}${base} (${counter})${extension}`;
    }
    usedPaths.add(candidate);
    return candidate;
  }

  function setupPasswordToggle(button, inputs, showKey, hideKey) {
    button.addEventListener("click", () => {
      const shouldShow = inputs[0].type === "password";
      for (const input of inputs) {
        input.type = shouldShow ? "text" : "password";
      }
      const toggleLabel = marinText(shouldShow ? hideKey : showKey);
      button.setAttribute("aria-label", toggleLabel);
      button.title = toggleLabel;
      button.setAttribute("aria-pressed", String(shouldShow));
    });
  }

  function updateProgressBar(progressEl, textEl, value, max, text, includePercent = true) {
    const safeMax = Math.max(max, 1);
    const safeValue = Math.min(Math.max(value, 0), safeMax);
    progressEl.max = safeMax;
    progressEl.value = safeValue;
    if (includePercent) {
      const percent = Math.round((safeValue / safeMax) * 100);
      textEl.textContent = `${percent}% - ${text}`;
    } else {
      textEl.textContent = text;
    }
  }

  function isStartVisible() {
    return Boolean(elements?.startSection && !elements.startSection.hidden);
  }

  function isAnyBusy() {
    return state.create.isBusy || state.extract.isBusy;
  }

  function syncOverlayCopy() {
    const mode = state.activeTab === "extract" ? "extract" : "create";
    elements.dropOverlayTitle.textContent = marinText(`page.overlay.${mode}.title`);
    elements.dropOverlayText.textContent = marinText(`page.overlay.${mode}.text`);
  }

  function updateModeUrl(tabName) {
    try {
      const url = new URL(window.location.href);
      if (tabName === "extract") {
        url.searchParams.set("mode", "extract");
      } else {
        url.searchParams.delete("mode");
      }
      if (url.toString() !== window.location.href) {
        window.history.replaceState(null, "", url.toString());
      }
    } catch {
      // Ignore in-memory or non-standard origin URLs (for example about:blank in tests).
    }
  }

  // The shell draws the tabs from tabs.json, shows the chosen panel and sends marin-tab; this keeps Zipper's own state.
  function onTabShown(tabName, { updateUrl = true } = {}) {
    const target = tabName === "extract" ? "extract" : "create";
    state.activeTab = target;
    resetDragState();
    syncOverlayCopy();

    if (!window.zip) {
      setStatus(marinText("error.zipLibrary"), "danger");
    } else {
      setStatus("");
    }

    if (updateUrl) {
      updateModeUrl(target);
    }
  }

  function switchTab(tabName, options) {
    const tab = tabName === "extract" ? elements.tabExtract : elements.tabCreate;
    window.marinTabSelect?.(tab, false);
    onTabShown(tabName, options);
  }

  function resolveInitialTab() {
    const hash = window.location.hash.slice(1).toLowerCase();
    if (hash === "extract" || hash === "unzip" || hash === "open") return "extract";
    if (hash === "create" || hash === "zip") return "create";
    try {
      const mode = (new URLSearchParams(window.location.search).get("mode") || "").toLowerCase();
      if (mode === "extract" || mode === "unzip" || mode === "open") return "extract";
    } catch {
      // Ignore malformed search strings.
    }
    return "create";
  }

  // ---- Create ZIP workflow ----

  function getCreateTotalBytes() {
    return state.create.items.reduce((sum, item) => sum + (item.file.size || 0), 0);
  }

  function revokeCreateDownloadUrl() {
    if (state.create.downloadUrl) {
      URL.revokeObjectURL(state.create.downloadUrl);
      state.create.downloadUrl = null;
    }
    elements.create.downloadLink.hidden = true;
    elements.create.downloadLink.removeAttribute("href");
    elements.create.downloadLink.removeAttribute("download");
  }

  function triggerDownload(url, filename) {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.style.display = "none";
    document.body.append(link);
    link.click();
    link.remove();
  }

  function buildGeneratedZipFileName() {
    const components = FILENAME_PARAM_KEYS
      .filter((key) => state.create.filenameParamKeys.includes(key))
      .map((key) => sanitizeFilenameComponent(elements.create.filenameInputs[key]?.value))
      .filter(Boolean);

    return sanitizeZipFileName(
      components.length ? `${components.join("_")}.zip` : DEFAULT_CREATE_ZIP_FILENAME,
      DEFAULT_CREATE_ZIP_FILENAME
    );
  }

  function getOutputZipFileName() {
    return state.create.filenameBuilderActive
      ? buildGeneratedZipFileName()
      : sanitizeZipFileName(elements.create.zipName.value, DEFAULT_CREATE_ZIP_FILENAME);
  }

  function syncGeneratedZipName() {
    if (!state.create.filenameBuilderActive) return;
    elements.create.zipName.value = buildGeneratedZipFileName();
  }

  function initializeFilenameFields() {
    const params = new URLSearchParams(window.location.search);
    const activeKeys = FILENAME_PARAM_KEYS.filter((key) => params.has(key));

    state.create.filenameBuilderActive = activeKeys.length > 0;
    state.create.filenameParamKeys = activeKeys;

    if (!state.create.filenameBuilderActive) return;

    elements.create.filenameFields.hidden = false;
    elements.create.zipName.readOnly = true;
    elements.create.zipNameHelp.textContent = marinText("form.zipName.generated");

    for (const key of FILENAME_PARAM_KEYS) {
      const isActive = activeKeys.includes(key);
      const group = elements.create.filenameFieldGroups[key];
      const input = elements.create.filenameInputs[key];
      if (!group || !input) continue;

      group.hidden = !isActive;
      if (!isActive) {
        input.value = "";
        continue;
      }

      if (key === "currentdate") {
        input.value = formatCurrentDate();
      } else {
        const value = params.get(key);
        input.value = value ? value.trim() : "";
      }
    }

    syncGeneratedZipName();
  }

  function updateCreateValidation() {
    const ui = elements.create;
    if (state.create.filenameBuilderActive) syncGeneratedZipName();

    const password = ui.password.value;
    const confirmation = ui.passwordConfirm.value;
    const hasFiles = state.create.items.length > 0;
    const hasZipName = getOutputZipFileName().trim().length > 0;
    const passwordLongEnough = password.length >= PASSWORD_MIN_LENGTH;
    const passwordsMatch = password === confirmation;
    const canCreate = hasFiles && hasZipName && passwordLongEnough && passwordsMatch && !state.create.isBusy && Boolean(window.zip);

    ui.passwordConfirm.setCustomValidity(passwordsMatch ? "" : marinText("error.passwordsMatch"));
    ui.password.setCustomValidity(passwordLongEnough || !password ? "" : marinText("error.passwordShort", { min: PASSWORD_MIN_LENGTH }));
    ui.passwordHelp.textContent = passwordsMatch
      ? marinText("form.password.help", { min: PASSWORD_MIN_LENGTH })
      : marinText("error.passwordsMatch");
    ui.passwordHelp.classList.toggle("app-error", !passwordsMatch);

    const isCompleteMatch = passwordLongEnough && passwordsMatch && Boolean(password) && Boolean(confirmation);

    if (!password) {
      ui.password.removeAttribute("aria-invalid");
    } else if (!passwordLongEnough) {
      ui.password.setAttribute("aria-invalid", "true");
    } else if (isCompleteMatch) {
      ui.password.setAttribute("aria-invalid", "false");
    } else {
      ui.password.removeAttribute("aria-invalid");
    }

    if (!confirmation) {
      ui.passwordConfirm.removeAttribute("aria-invalid");
    } else if (!passwordsMatch) {
      ui.passwordConfirm.setAttribute("aria-invalid", "true");
    } else if (isCompleteMatch) {
      ui.passwordConfirm.setAttribute("aria-invalid", "false");
    } else {
      ui.passwordConfirm.removeAttribute("aria-invalid");
    }

    ui.createZipButton.disabled = !canCreate;
    ui.clearFilesButton.disabled = !hasFiles || state.create.isBusy;
    ui.chooseFilesButton.disabled = state.create.isBusy;
    ui.chooseFolderButton.disabled = state.create.isBusy;
    ui.zipName.disabled = state.create.isBusy;
    ui.password.disabled = state.create.isBusy;
    ui.passwordConfirm.disabled = state.create.isBusy;
    ui.encryptionStrength.disabled = state.create.isBusy;
    ui.compressionLevel.disabled = state.create.isBusy;
    Object.values(ui.filenameInputs).forEach((input) => {
      if (input) input.disabled = state.create.isBusy;
    });
    ui.generatePasswordButton.disabled = state.create.isBusy;
    ui.togglePasswordButton.disabled = state.create.isBusy;
    ui.cancelButton.hidden = !state.create.isBusy;
  }

  function renderCreateFiles() {
    const ui = elements.create;
    const totalBytes = getCreateTotalBytes();
    ui.fileList.innerHTML = "";
    ui.emptyFiles.hidden = state.create.items.length > 0;
    ui.selectedCount.textContent = marinText("page.fileCount", { count: state.create.items.length });
    ui.selectedSize.textContent = formatBytes(totalBytes);
    ui.largeFileWarning.hidden = totalBytes < CREATE_LARGE_FILE_WARNING_BYTES;

    const fragment = document.createDocumentFragment();
    for (const item of state.create.items) {
      const row = document.createElement("div");
      row.className = "zip-file-row";
      row.setAttribute("role", "listitem");
      row.dataset.fileId = String(item.id);

      const name = document.createElement("div");
      name.className = "zip-file-name";
      name.textContent = item.path;

      const meta = document.createElement("div");
      meta.className = "zip-file-meta";
      meta.textContent = formatBytes(item.file.size || 0);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "action-button zip-remove-file";
      remove.dataset.icon = "x";
      remove.title = marinText("action.remove");
      remove.disabled = state.create.isBusy;
      remove.setAttribute("aria-label", marinText("action.removeItem", { item: item.path }));
      remove.addEventListener("click", () => removeCreateFile(item.id));

      row.append(name, meta, remove);
      fragment.append(row);
    }
    ui.fileList.append(fragment);
    updateCreateValidation();
  }

  function addCreateFiles(items) {
    const incoming = items.filter((item) => item && item.file instanceof File);
    if (!incoming.length) return;
    revokeCreateDownloadUrl();

    const existingKeys = new Set(
      state.create.items.map((item) => `${item.path}|${item.file.size}|${item.file.lastModified}`)
    );
    let addedCount = 0;

    for (const incomingItem of incoming) {
      const path = normalizeEntryPath(incomingItem.path || incomingItem.file.webkitRelativePath || incomingItem.file.name);
      const key = `${path}|${incomingItem.file.size}|${incomingItem.file.lastModified}`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      state.create.items.push({
        id: state.create.nextId,
        file: incomingItem.file,
        path
      });
      state.create.nextId += 1;
      addedCount += 1;
    }

    renderCreateFiles();
    if (addedCount) {
      setStatus(marinText("status.added", { count: addedCount }), "success");
    } else {
      setStatus(marinText("status.alreadyAdded"), "warning");
    }
  }

  function removeCreateFile(id) {
    state.create.items = state.create.items.filter((item) => item.id !== id);
    revokeCreateDownloadUrl();
    renderCreateFiles();
    setStatus(marinText("status.fileRemoved"), "info");
  }

  function clearCreateFiles() {
    state.create.items = [];
    revokeCreateDownloadUrl();
    renderCreateFiles();
    setStatus(marinText("status.filesCleared"), "info");
  }

  function filesFromInput(fileList) {
    return Array.from(fileList || []).map((file) => ({
      file,
      path: file.webkitRelativePath || file.name
    }));
  }

  function readEntries(directoryReader) {
    return new Promise((resolve, reject) => {
      directoryReader.readEntries(resolve, reject);
    });
  }

  function getFileFromEntry(fileEntry) {
    return new Promise((resolve, reject) => {
      fileEntry.file(resolve, reject);
    });
  }

  async function traverseEntry(entry, parentPath, output) {
    if (!entry) return;
    if (entry.isFile) {
      const file = await getFileFromEntry(entry);
      output.push({ file, path: `${parentPath}${file.name}` });
      return;
    }
    if (entry.isDirectory) {
      const reader = entry.createReader();
      const directoryPath = `${parentPath}${entry.name}/`;
      while (true) {
        const entries = await readEntries(reader);
        if (!entries.length) break;
        for (const childEntry of entries) {
          await traverseEntry(childEntry, directoryPath, output);
        }
      }
    }
  }

  async function filesFromDrop(dataTransfer) {
    const items = Array.from(dataTransfer.items || []);
    const supportsEntries = items.some((item) => typeof item.webkitGetAsEntry === "function");
    if (!supportsEntries) return filesFromInput(dataTransfer.files);

    const output = [];
    for (const item of items) {
      if (item.kind !== "file") continue;
      const entry = item.webkitGetAsEntry();
      if (entry) await traverseEntry(entry, "", output);
    }
    return output.length ? output : filesFromInput(dataTransfer.files);
  }

  function generatePassword(length = 24) {
    if (!globalThis.crypto?.getRandomValues) {
      throw new Error(marinText("error.noRandom"));
    }
    const randomValues = new Uint32Array(length);
    globalThis.crypto.getRandomValues(randomValues);
    return Array.from(randomValues, (value) => PASSWORD_ALPHABET[value % PASSWORD_ALPHABET.length]).join("");
  }

  async function createEncryptedZip(event) {
    event.preventDefault();
    const ui = elements.create;

    if (!window.zip) {
      setStatus(marinText("error.zipLibrary"), "danger");
      return;
    }

    updateCreateValidation();
    if (ui.createZipButton.disabled) {
      ui.form.reportValidity();
      return;
    }

    const password = ui.password.value;
    const encryptionStrength = Number(ui.encryptionStrength.value);
    const compressionLevel = Number(ui.compressionLevel.value);
    const zipFileName = getOutputZipFileName();
    const totalBytes = getCreateTotalBytes();
    const usedPaths = new Set();
    let completedBytes = 0;
    let writer = null;

    revokeCreateDownloadUrl();
    state.create.isBusy = true;
    state.create.abortController = new AbortController();
    ui.progressWrap.hidden = false;
    updateProgressBar(ui.progress, ui.progressText, 0, totalBytes, marinText("status.preparingZip"));
    setStatus(marinText("status.creating"), "info");
    renderCreateFiles();

    try {
      writer = new zip.ZipWriter(new zip.BlobWriter("application/zip"), {
        bufferedWrite: false,
        keepOrder: true,
        zip64: true
      });

      for (const item of state.create.items) {
        const entryName = makeUniqueEntryPath(item.path, usedPaths);
        const fileSize = item.file.size || 0;
        const lastModDate = item.file.lastModified ? new Date(item.file.lastModified) : new Date();

        await writer.add(entryName, new zip.BlobReader(item.file), {
          password,
          encryptionStrength,
          level: compressionLevel,
          lastModDate,
          signal: state.create.abortController.signal,
          onprogress(index, max) {
            const currentMax = max || fileSize || 1;
            const currentValue = Math.min(index || 0, currentMax);
            updateProgressBar(ui.progress, ui.progressText, completedBytes + currentValue, Math.max(totalBytes, 1), marinText("status.encrypting", { name: entryName }));
          }
        });

        completedBytes += fileSize;
        updateProgressBar(ui.progress, ui.progressText, completedBytes, Math.max(totalBytes, 1), marinText("status.encrypted", { name: entryName }));
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }

      updateProgressBar(ui.progress, ui.progressText, Math.max(totalBytes, 1), Math.max(totalBytes, 1), marinText("status.finalizing"));
      const blob = await writer.close();
      writer = null;

      // marin-shared-helpers: allow (the page keeps a visible download link, so it needs the object URL itself)
      state.create.downloadUrl = URL.createObjectURL(blob);
      ui.downloadLink.href = state.create.downloadUrl;
      ui.downloadLink.download = zipFileName;
      ui.downloadLink.hidden = false;
      triggerDownload(state.create.downloadUrl, zipFileName);
      setStatus(marinText("status.created", { name: zipFileName, size: formatBytes(blob.size) }), "success");
    } catch (error) {
      const wasCancelled = state.create.abortController?.signal.aborted || error?.name === "AbortError";
      setStatus(wasCancelled ? marinText("status.createCanceled") : marinText("error.create", { message: error?.message || String(error) }), wasCancelled ? "warning" : "danger");
    } finally {
      state.create.isBusy = false;
      state.create.abortController = null;
      ui.progressWrap.hidden = true;
      renderCreateFiles();
      if (writer) {
        try {
          await writer.close();
        } catch {
          // Ignore cleanup errors. No partial download URL is exposed.
        }
      }
    }
  }

  function setupCreateControls() {
    const ui = elements.create;

    ui.chooseFilesButton.addEventListener("click", () => ui.fileInput.click());
    ui.chooseFolderButton.addEventListener("click", () => ui.folderInput.click());
    ui.fileInput.addEventListener("change", () => {
      addCreateFiles(filesFromInput(ui.fileInput.files));
      ui.fileInput.value = "";
    });
    ui.folderInput.addEventListener("change", () => {
      addCreateFiles(filesFromInput(ui.folderInput.files));
      ui.folderInput.value = "";
    });
    ui.clearFilesButton.addEventListener("click", clearCreateFiles);

    ui.form.addEventListener("submit", createEncryptedZip);
    ui.cancelButton.addEventListener("click", () => {
      state.create.abortController?.abort();
    });

    ui.generatePasswordButton.addEventListener("click", () => {
      try {
        const password = generatePassword();
        ui.password.value = password;
        ui.passwordConfirm.value = password;
        updateCreateValidation();
        setStatus(marinText("status.passwordGenerated"), "warning");
        ui.password.focus();
        ui.password.select();
      } catch (error) {
        setStatus(error.message, "danger");
      }
    });

    setupPasswordToggle(
      ui.togglePasswordButton,
      [ui.password, ui.passwordConfirm],
      "action.showPasswords",
      "action.hidePasswords"
    );

    [ui.zipName, ui.password, ui.passwordConfirm].forEach((input) => {
      input.addEventListener("input", () => {
        revokeCreateDownloadUrl();
        updateCreateValidation();
      });
    });

    Object.values(ui.filenameInputs).forEach((input) => {
      if (!input) return;
      input.addEventListener("input", () => {
        revokeCreateDownloadUrl();
        syncGeneratedZipName();
        updateCreateValidation();
      });
    });

    [ui.encryptionStrength, ui.compressionLevel].forEach((select) => {
      select.addEventListener("change", () => {
        revokeCreateDownloadUrl();
        updateCreateValidation();
      });
    });
  }

  // ---- Extract ZIP workflow ----

  const EXTRACT_PATH_OPTIONS = { stripEdgeDotsAndSpaces: true, rejectReserved: true };

  function isLikelyZipFile(file) {
    const name = String(file?.name || "").toLowerCase();
    const type = String(file?.type || "").toLowerCase();
    return name.endsWith(".zip") || type === "application/zip" || type === "application/x-zip-compressed";
  }

  function safeDownloadName(path) {
    const name = normalizeEntryPath(path, EXTRACT_PATH_OPTIONS).split("/").pop() || "file";
    return sanitizeEntrySegment(name, "file", EXTRACT_PATH_OPTIONS);
  }

  function makeDefaultOutputZipName(sourceName) {
    const base = String(sourceName || DEFAULT_EXTRACT_ZIP_FILENAME)
      .replace(/\.zip$/i, "")
      .replace(/[<>:"\\|?*\x00-\x1F]/g, "_")
      .replace(/^\.+/, "")
      .trim() || "marin-unzipped-files";
    return sanitizeZipFileName(`${base}-unencrypted.zip`, DEFAULT_EXTRACT_ZIP_FILENAME);
  }

  function makeEntryId(index) {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return `entry-${Date.now()}-${index}-${Math.random().toString(16).slice(2)}`;
  }

  function getOverallProgress(completed, total) {
    if (!total) return 0;
    return Math.round((completed / total) * 100);
  }

  function clearExtractedItems() {
    state.extract.extractedItems = [];
    state.extract.selectedIds.clear();
  }

  function updateExtractSummary() {
    const ui = elements.extract;
    const file = state.extract.zipFile;
    ui.clearZipButton.disabled = !file || state.extract.isBusy;
    ui.openZipButton.disabled = !file || state.extract.isBusy || !window.zip;
    ui.selectedFileName.textContent = file ? file.name : marinText("page.extract.noZip");
    ui.selectedFileSize.textContent = formatBytes(file ? file.size : 0);
    ui.largeFileWarning.hidden = !file || file.size < EXTRACT_LARGE_FILE_WARNING_BYTES;
    ui.zipDetails.hidden = !file;
    ui.zipDetailName.textContent = file ? file.name : "";
    ui.zipDetailSize.textContent = file ? formatBytes(file.size) : "";
  }

  function updateExtractCanOpen() {
    const ui = elements.extract;
    const busy = state.extract.isBusy;
    ui.openZipButton.disabled = !state.extract.zipFile || busy || !window.zip;
    ui.clearZipButton.disabled = !state.extract.zipFile || busy;
    ui.chooseZipButton.disabled = busy;
    ui.password.disabled = busy;
    ui.togglePasswordButton.disabled = busy;
  }

  function updateExtractSelectionControls() {
    const ui = elements.extract;
    const selectedCount = state.extract.selectedIds.size;
    ui.selectedCount.textContent = marinText("page.selectedCount", { count: selectedCount });
    ui.downloadSelectedButton.disabled = selectedCount === 0 || state.extract.isBusy || !window.zip;
    ui.selectAllButton.disabled = state.extract.extractedItems.length === 0 || state.extract.isBusy;
    ui.clearSelectionButton.disabled = selectedCount === 0 || state.extract.isBusy;
    ui.outputZipName.disabled = state.extract.isBusy;
  }

  function updateExtractResults() {
    const ui = elements.extract;
    const items = state.extract.extractedItems;
    ui.resultsCard.hidden = !items.length;
    ui.resultsEmpty.hidden = items.length > 0;
    ui.extractedCount.textContent = marinText("page.fileCount", { count: items.length });
    ui.extractedSize.textContent = formatBytes(items.reduce((sum, item) => sum + item.size, 0));
    ui.resultsBody.textContent = "";

    const fragment = document.createDocumentFragment();
    for (const item of items) {
      const row = document.createElement("tr");

      const selectCell = document.createElement("td");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.dataset.entryId = item.id;
      checkbox.checked = state.extract.selectedIds.has(item.id);
      checkbox.setAttribute("aria-label", marinText("action.selectItem", { item: item.originalName }));
      selectCell.append(checkbox);

      const fileCell = document.createElement("th");
      fileCell.scope = "row";
      const fileName = document.createElement("div");
      fileName.className = "unzip-file-name";
      fileName.textContent = item.originalName;
      fileCell.append(fileName);
      if (item.safePath !== item.originalName) {
        const note = document.createElement("div");
        note.className = "unzip-file-path-note";
        note.textContent = marinText("page.results.safePath", { path: item.safePath });
        fileCell.append(note);
      }

      const sizeCell = document.createElement("td");
      sizeCell.className = "unzip-file-size";
      sizeCell.textContent = formatBytes(item.size);

      const downloadCell = document.createElement("td");
      downloadCell.className = "unzip-file-download";
      const downloadButton = document.createElement("button");
      downloadButton.type = "button";
      downloadButton.className = "action-button";
      downloadButton.dataset.icon = "download";
      downloadButton.dataset.downloadEntry = item.id;
      downloadButton.setAttribute("aria-label", marinText("action.downloadItem", { item: item.originalName || item.safePath }));
      downloadButton.title = marinText("action.download");
      downloadCell.append(downloadButton);

      row.append(selectCell, fileCell, sizeCell, downloadCell);
      fragment.append(row);
    }

    ui.resultsBody.append(fragment);
    updateExtractSelectionControls();
  }

  function selectZipFile(file) {
    clearExtractedItems();

    if (!isLikelyZipFile(file)) {
      setStatus(marinText("error.notZip"), "error");
      state.extract.zipFile = null;
    } else {
      state.extract.zipFile = file;
      elements.extract.outputZipName.value = makeDefaultOutputZipName(file.name);
      setStatus(marinText("status.zipSelected", { name: file.name }), "info");
    }

    updateExtractSummary();
    updateExtractResults();
    updateExtractCanOpen();
  }

  function clearZipFile() {
    if (state.extract.abortController) {
      state.extract.abortController.abort();
    }
    state.extract.zipFile = null;
    clearExtractedItems();
    elements.extract.password.value = "";
    elements.extract.outputZipName.value = DEFAULT_EXTRACT_ZIP_FILENAME;
    elements.extract.progressWrap.hidden = true;
    elements.extract.progress.value = 0;
    elements.extract.progressText.textContent = marinText("status.waiting");
    setStatus(marinText("status.zipCleared"), "info");
    updateExtractSummary();
    updateExtractResults();
    updateExtractCanOpen();
  }

  function handleExtractError(error) {
    const message = error?.message || String(error || marinText("error.unknown"));
    const lowerMessage = message.toLowerCase();
    if (lowerMessage.includes("invalid password") || lowerMessage.includes("authentication")) {
      setStatus(marinText("error.wrongPassword"), "error");
      updateProgressBar(elements.extract.progress, elements.extract.progressText, 0, 100, marinText("status.passwordFailed"), false);
      return;
    }
    if (lowerMessage.includes("encrypted") && !elements.extract.password.value) {
      setStatus(marinText("error.needPassword"), "error");
      updateProgressBar(elements.extract.progress, elements.extract.progressText, 0, 100, marinText("status.passwordRequired"), false);
      return;
    }
    if (lowerMessage.includes("unsafe filename")) {
      setStatus(marinText("error.unsafePath"), "error");
      updateProgressBar(elements.extract.progress, elements.extract.progressText, 0, 100, marinText("status.unsafeFound"), false);
      return;
    }
    setStatus(marinText("error.open", { message }), "error");
    updateProgressBar(elements.extract.progress, elements.extract.progressText, 0, 100, marinText("status.extractFailed"), false);
  }

  async function openZip(event) {
    event.preventDefault();
    const ui = elements.extract;
    if (!state.extract.zipFile || state.extract.isBusy || !window.zip) return;

    state.extract.isBusy = true;
    state.extract.abortController = new AbortController();
    clearExtractedItems();
    updateExtractResults();
    updateExtractCanOpen();
    updateProgressBar(ui.progress, ui.progressText, 0, 100, marinText("status.reading"), false);
    ui.progressWrap.hidden = false;
    ui.cancelButton.hidden = false;

    let reader;
    try {
      const password = ui.password.value || undefined;
      reader = new zip.ZipReader(new zip.BlobReader(state.extract.zipFile));
      const entries = await reader.getEntries({ filenameValidation: "balanced" });
      const fileEntries = entries.filter((entry) => !entry.directory);

      if (!fileEntries.length) {
        updateProgressBar(ui.progress, ui.progressText, 100, 100, marinText("status.noFiles"), false);
        setStatus(marinText("empty.zipEntries"), "warning");
        return;
      }

      const usedPaths = new Set();
      let completed = 0;
      let completedBytes = 0;
      const totalBytes = fileEntries.reduce((sum, entry) => sum + safeNumber(entry.uncompressedSize), 0);

      for (const entry of fileEntries) {
        if (state.extract.abortController.signal.aborted) {
          throw new DOMException("The operation was aborted.", "AbortError");
        }
        const displayName = normalizeDisplayPath(entry.filename || `file-${completed + 1}`);
        const safePath = makeUniqueEntryPath(displayName, usedPaths, EXTRACT_PATH_OPTIONS);
        const fileName = safeDownloadName(safePath);
        updateProgressBar(
          ui.progress,
          ui.progressText,
          getOverallProgress(completed, fileEntries.length),
          100,
          marinText("status.extracting", { name: displayName }),
          false
        );

        const blob = await entry.getData(new zip.BlobWriter(), {
          password,
          signal: state.extract.abortController.signal,
          onprogress: (loaded) => {
            const entrySize = safeNumber(entry.uncompressedSize);
            const totalProgress = totalBytes
              ? ((completedBytes + Math.min(loaded, entrySize)) / totalBytes) * 100
              : ((completed + Math.min(loaded / Math.max(entrySize, 1), 1)) / fileEntries.length) * 100;
            updateProgressBar(ui.progress, ui.progressText, totalProgress, 100, marinText("status.extracting", { name: displayName }), false);
          }
        });

        const id = makeEntryId(completed);
        state.extract.extractedItems.push({
          id,
          originalName: displayName,
          safePath,
          downloadName: fileName,
          size: blob.size,
          blob
        });
        state.extract.selectedIds.add(id);
        completed += 1;
        completedBytes += safeNumber(entry.uncompressedSize || blob.size);
      }

      const extractedText = marinText("status.extracted", { count: state.extract.extractedItems.length });
      updateProgressBar(ui.progress, ui.progressText, 100, 100, extractedText, false);
      setStatus(extractedText, "success");
      updateExtractResults();
      ui.resultsCard.hidden = false;
      const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      ui.resultsCard.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    } catch (error) {
      clearExtractedItems();
      updateExtractResults();
      if (error?.name === "AbortError") {
        setStatus(marinText("status.extractCanceled"), "warning");
        updateProgressBar(ui.progress, ui.progressText, 0, 100, marinText("status.canceled"), false);
      } else {
        handleExtractError(error);
      }
    } finally {
      if (reader) {
        try {
          await reader.close();
        } catch {
          // Ignore cleanup errors.
        }
      }
      state.extract.isBusy = false;
      state.extract.abortController = null;
      ui.cancelButton.hidden = true;
      ui.progressWrap.hidden = true;
      updateExtractSelectionControls();
      updateExtractCanOpen();
    }
  }

  async function downloadSelectedAsZip() {
    const ui = elements.extract;
    const selectedItems = state.extract.extractedItems.filter((item) => state.extract.selectedIds.has(item.id));
    if (!selectedItems.length || state.extract.isBusy || !window.zip) return;

    state.extract.isBusy = true;
    updateExtractCanOpen();
    updateExtractSelectionControls();
    updateProgressBar(ui.progress, ui.progressText, 0, 100, marinText("status.creatingPlain"), false);
    ui.progressWrap.hidden = false;

    let writer;
    try {
      writer = new zip.ZipWriter(new zip.BlobWriter("application/zip"));
      let completed = 0;
      for (const item of selectedItems) {
        await writer.add(item.safePath, new zip.BlobReader(item.blob), {
          level: 6,
          onprogress: () => {
            updateProgressBar(
              ui.progress,
              ui.progressText,
              getOverallProgress(completed, selectedItems.length),
              100,
              marinText("status.adding", { name: item.originalName }),
              false
            );
          }
        });
        completed += 1;
        updateProgressBar(
          ui.progress,
          ui.progressText,
          getOverallProgress(completed, selectedItems.length),
          100,
          marinText("status.addedOf", { done: completed, count: selectedItems.length }),
          false
        );
      }
      const zipBlob = await writer.close();
      writer = null;
      const filename = sanitizeZipFileName(ui.outputZipName.value || DEFAULT_EXTRACT_ZIP_FILENAME, DEFAULT_EXTRACT_ZIP_FILENAME);
      ui.outputZipName.value = filename;
      marinDownload({ content: zipBlob, name: filename });
      setStatus(marinText("status.downloadedZip", { name: filename }), "success");
    } catch (error) {
      setStatus(marinText("error.createPlain", { message: error?.message || String(error) }), "error");
    } finally {
      if (writer) {
        try {
          await writer.close();
        } catch {
          // Ignore cleanup errors.
        }
      }
      state.extract.isBusy = false;
      ui.progressWrap.hidden = true;
      updateExtractSelectionControls();
      updateExtractCanOpen();
    }
  }

  function setupExtractControls() {
    const ui = elements.extract;

    marinUpload({
      button: ui.chooseZipButton,
      input: ui.zipInput,
      accept: [".zip"],
      overlay: false,
      onFile: (file) => {
        if (state.activeTab !== "extract" || !isStartVisible() || state.extract.isBusy) return;
        selectZipFile(file);
      },
      onMessage: (text) => {
        if (state.activeTab !== "extract" || !isStartVisible() || state.extract.isBusy) return;
        setStatus(text, "warning");
      }
    });

    ui.clearZipButton.addEventListener("click", clearZipFile);
    ui.password.addEventListener("input", updateExtractCanOpen);
    ui.outputZipName.addEventListener("input", updateExtractSelectionControls);

    setupPasswordToggle(
      ui.togglePasswordButton,
      [ui.password],
      "action.showPassword",
      "action.hidePassword"
    );

    ui.form.addEventListener("submit", openZip);
    ui.cancelButton.addEventListener("click", () => {
      state.extract.abortController?.abort();
    });

    ui.selectAllButton.addEventListener("click", () => {
      state.extract.selectedIds = new Set(state.extract.extractedItems.map((item) => item.id));
      updateExtractResults();
    });

    ui.clearSelectionButton.addEventListener("click", () => {
      state.extract.selectedIds.clear();
      updateExtractResults();
    });

    ui.downloadSelectedButton.addEventListener("click", downloadSelectedAsZip);

    ui.resultsBody.addEventListener("change", (event) => {
      const checkbox = event.target.closest("input[type='checkbox'][data-entry-id]");
      if (!checkbox) return;
      const id = checkbox.dataset.entryId;
      if (checkbox.checked) {
        state.extract.selectedIds.add(id);
      } else {
        state.extract.selectedIds.delete(id);
      }
      updateExtractSelectionControls();
    });

    ui.resultsBody.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-download-entry]");
      if (!button) return;
      const item = state.extract.extractedItems.find((entry) => entry.id === button.dataset.downloadEntry);
      if (!item) return;
      marinDownload({ content: item.blob, name: item.downloadName });
      setStatus(marinText("status.downloadedFile", { name: item.downloadName }), "success");
    });
  }

  // ---- Shared drag-and-drop and tabs ----

  function hasFilesInDrag(event) {
    return Array.from(event.dataTransfer?.types || []).includes("Files");
  }

  function setDragActive(active) {
    elements.body.classList.toggle("is-dragging", active);
    elements.create.dropzone.dataset.active = String(active && state.activeTab === "create");
    elements.extract.dropzone.dataset.active = String(active && state.activeTab === "extract");
  }

  function resetDragState() {
    state.dragDepth = 0;
    setDragActive(false);
  }

  function setupDragAndDrop() {
    window.addEventListener("dragenter", (event) => {
      if (!hasFilesInDrag(event) || !isStartVisible() || isAnyBusy()) return;
      event.preventDefault();
      state.dragDepth += 1;
      setDragActive(true);
    });

    window.addEventListener("dragover", (event) => {
      if (!hasFilesInDrag(event) || !isStartVisible() || isAnyBusy()) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      setDragActive(true);
    });

    window.addEventListener("dragleave", (event) => {
      if (!hasFilesInDrag(event) || !isStartVisible() || isAnyBusy()) return;
      state.dragDepth = Math.max(0, state.dragDepth - 1);
      if (state.dragDepth === 0) setDragActive(false);
    });

    window.addEventListener("drop", async (event) => {
      if (!hasFilesInDrag(event) || !isStartVisible() || isAnyBusy()) return;
      event.preventDefault();
      resetDragState();
      if (state.activeTab !== "create") {
        // marinUpload handles Extract ZIP drops on window.
        return;
      }
      try {
        const droppedFiles = await filesFromDrop(event.dataTransfer);
        addCreateFiles(droppedFiles);
      } catch (error) {
        setStatus(marinText("error.drop", { message: error?.message || String(error) }), "danger");
      }
    });

    window.addEventListener("blur", resetDragState);
    window.addEventListener("beforeunload", () => {
      revokeCreateDownloadUrl();
      clearExtractedItems();
      state.extract.zipFile = null;
    });
  }

  function setupTabs() {
    elements.startSection.addEventListener("marin-tab", (event) => {
      if (event.detail?.list === "zip-mode") onTabShown(event.detail.tab);
    });

    window.addEventListener("hashchange", () => {
      const hash = window.location.hash.slice(1).toLowerCase();
      if (hash === "extract" || hash === "unzip" || hash === "open") {
        switchTab("extract");
      } else if (hash === "create" || hash === "zip") {
        switchTab("create");
      }
    });
  }

  function init() {
    elements = getElements();
    configureZipJs();
    initializeFilenameFields();
    setupTabs();
    setupCreateControls();
    setupExtractControls();
    setupDragAndDrop();

    renderCreateFiles();
    updateExtractSummary();
    updateExtractResults();
    updateExtractCanOpen();

    switchTab(resolveInitialTab(), { updateUrl: false });

    if (!window.zip) {
      setStatus(marinText("error.zipLibrary"), "danger");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
