import { downloadHlsAsBytes } from "./hls-muxer.js";
import { resolvePinterestVideo, sanitizeFilename } from "./pinterest-resolver.js";

const infoBtn = document.getElementById("infoBtn");
const infoPanel = document.getElementById("infoPanel");
const tabPinterest = document.getElementById("tabPinterest");
const tabScroller = document.getElementById("tabScroller");
const viewPinterest = document.getElementById("viewPinterest");
const viewScroller = document.getElementById("viewScroller");

const grabModeToggle = document.getElementById("grabModeToggle");
const videosOnlyToggle = document.getElementById("videosOnlyToggle");
const saveAsToggle = document.getElementById("saveAsToggle");

// Auto Scroller elements
const platformSquare = document.getElementById("platformSquare");
const platformStatusText = document.getElementById("platformStatusText");
const toggleAutoScrollBtn = document.getElementById("toggleAutoScrollBtn");
const pauseAutoScrollBtn = document.getElementById("pauseAutoScrollBtn");
const resetAutoScrollBtn = document.getElementById("resetAutoScrollBtn");
const autoEnableToggle = document.getElementById("autoEnableToggle");
const playbackSpeedSlider = document.getElementById("playbackSpeedSlider");
const speedValueBox = document.getElementById("speedValueBox");
const quickLinkButtons = Array.from(document.querySelectorAll(".quick-link-btn"));
const folderNameInput = document.getElementById("folderNameInput");
const selectFolderBtn = document.getElementById("selectFolderBtn");
const openFolderBtn = document.getElementById("openFolderBtn");
const exportBtn = document.getElementById("exportBtn");
const clearBtn = document.getElementById("clearBtn");
const folderStatus = document.getElementById("folderStatus");
const folderHint = document.getElementById("folderHint");
const countBadge = document.getElementById("countBadge");
const selectAllToggle = document.getElementById("selectAllToggle");
const downloadSelectedBtn = document.getElementById("downloadSelectedBtn");
const progressText = document.getElementById("progressText");
const historyList = document.getElementById("historyList");

let selectedDirHandle = null;
let currentHistory = [];
let knownFolderPinIds = new Set();
let isBatchDownloading = false;
let lastDownloadId = null;

function getSubfolderName() {
  const raw = (folderNameInput.value || "Pinterest_Videos")
    .replace(/[<>:"|?*\x00-\x1F]/g, "_")
    .replace(/^[/\\]+|[/\\]+$/g, "")
    .trim();
  return raw || "Pinterest_Videos";
}

function updateFolderBadge() {
  if (selectedDirHandle) {
    folderStatus.textContent = `PC: ${selectedDirHandle.name}`;
    folderStatus.classList.add("linked");
  } else {
    folderStatus.textContent = `Downloads/${getSubfolderName()}`;
    folderStatus.classList.remove("linked");
  }
}

let autoScrollEnabledState = false;
let autoScrollPausedState = false;

infoBtn.addEventListener("click", () => {
  const isHidden = infoPanel.classList.toggle("hidden");
  infoBtn.classList.toggle("active", !isHidden);
});

function switchMode(mode) {
  const isPinterest = mode !== "autoscroller";
  tabPinterest.classList.toggle("active", isPinterest);
  tabScroller.classList.toggle("active", !isPinterest);
  viewPinterest.classList.toggle("hidden", !isPinterest);
  viewScroller.classList.toggle("hidden", isPinterest);
}

tabPinterest.addEventListener("click", () => {
  switchMode("pinterest");
  chrome.storage.local.set({ activeMode: "pinterest" });
});

tabScroller.addEventListener("click", () => {
  switchMode("autoscroller");
  chrome.storage.local.set({ activeMode: "autoscroller" });
  refreshActivePlatform();
});

function renderAutoScrollControls() {
  toggleAutoScrollBtn.textContent = autoScrollEnabledState
    ? "Disable Auto Scroll"
    : "Enable Auto Scroll";
  toggleAutoScrollBtn.classList.toggle("btn-primary", autoScrollEnabledState);
  toggleAutoScrollBtn.classList.toggle("btn-secondary", !autoScrollEnabledState);

  pauseAutoScrollBtn.disabled = !autoScrollEnabledState;
  pauseAutoScrollBtn.textContent = autoScrollPausedState
    ? "Resume Auto Scroll"
    : "Pause Auto Scroll";
}

function detectPlatformName(url) {
  if (!url) return null;
  if (url.includes("instagram.com")) return "Instagram";
  if (url.includes("youtube.com")) return "YouTube";
  if (url.includes("tiktok.com")) return "TikTok";
  if (url.includes("facebook.com")) return "Facebook";
  if (url.includes("pinterest.")) return "Pinterest";
  return null;
}

async function refreshActivePlatform() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const name = detectPlatformName(tab?.url || "");
    if (name) {
      platformSquare.classList.add("active");
      platformStatusText.textContent = `${name} – ${autoScrollEnabledState ? "Active" : "Ready"}`;
    } else {
      platformSquare.classList.remove("active");
      platformStatusText.textContent = "Open Instagram, YouTube, TikTok, FB or Pinterest";
    }
  } catch {
    platformSquare.classList.remove("active");
    platformStatusText.textContent = "No active tab";
  }
}

// Load saved settings & history
chrome.storage.local.get(
  [
    "activeMode",
    "grabModeEnabled",
    "videosOnly",
    "saveAsEnabled",
    "autoScrollEnabled",
    "autoScrollPaused",
    "autoEnableSupported",
    "playbackSpeed",
    "subfolderName",
    "history",
  ],
  (res) => {
    switchMode(res.activeMode || "pinterest");
    grabModeToggle.checked = Boolean(res.grabModeEnabled);
    videosOnlyToggle.checked = res.videosOnly !== undefined ? Boolean(res.videosOnly) : true;
    saveAsToggle.checked = res.saveAsEnabled !== undefined ? Boolean(res.saveAsEnabled) : true;

    autoScrollEnabledState = Boolean(res.autoScrollEnabled);
    autoScrollPausedState = Boolean(res.autoScrollPaused);
    autoEnableToggle.checked = Boolean(res.autoEnableSupported);

    const speed = typeof res.playbackSpeed === "number" ? res.playbackSpeed : 1.0;
    playbackSpeedSlider.value = speed.toFixed(1);
    speedValueBox.textContent = speed.toFixed(1);

    if (res.subfolderName) {
      folderNameInput.value = res.subfolderName;
    }
    currentHistory = Array.isArray(res.history) ? res.history : [];
    updateFolderBadge();
    renderHistory();
    renderAutoScrollControls();
    refreshActivePlatform();
  }
);

grabModeToggle.addEventListener("change", () => {
  chrome.storage.local.set({ grabModeEnabled: grabModeToggle.checked });
});

videosOnlyToggle.addEventListener("change", () => {
  chrome.storage.local.set({ videosOnly: videosOnlyToggle.checked });
});

saveAsToggle.addEventListener("change", () => {
  chrome.storage.local.set({ saveAsEnabled: saveAsToggle.checked });
});

toggleAutoScrollBtn.addEventListener("click", () => {
  autoScrollEnabledState = !autoScrollEnabledState;
  if (!autoScrollEnabledState) {
    autoScrollPausedState = false;
  }
  chrome.storage.local.set({
    autoScrollEnabled: autoScrollEnabledState,
    autoScrollPaused: autoScrollPausedState,
  });
  renderAutoScrollControls();
  refreshActivePlatform();
});

pauseAutoScrollBtn.addEventListener("click", () => {
  if (!autoScrollEnabledState) return;
  autoScrollPausedState = !autoScrollPausedState;
  chrome.storage.local.set({ autoScrollPaused: autoScrollPausedState });
  renderAutoScrollControls();
});

autoEnableToggle.addEventListener("change", () => {
  chrome.storage.local.set({ autoEnableSupported: autoEnableToggle.checked });
});

resetAutoScrollBtn.addEventListener("click", () => {
  autoScrollEnabledState = false;
  autoScrollPausedState = false;
  autoEnableToggle.checked = false;
  playbackSpeedSlider.value = "1.0";
  speedValueBox.textContent = "1.0";

  chrome.storage.local.set({
    autoScrollEnabled: false,
    autoScrollPaused: false,
    autoEnableSupported: false,
    playbackSpeed: 1.0,
  });

  renderAutoScrollControls();
  refreshActivePlatform();
});

playbackSpeedSlider.addEventListener("input", () => {
  const val = parseFloat(playbackSpeedSlider.value) || 1.0;
  speedValueBox.textContent = val.toFixed(1);
  chrome.storage.local.set({ playbackSpeed: val });
});

for (const btn of quickLinkButtons) {
  btn.addEventListener("click", () => {
    const url = btn.dataset.url;
    if (url) {
      chrome.tabs.create({ url });
    }
  });
}

chrome.tabs.onActivated.addListener(() => refreshActivePlatform());
chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
  if (changeInfo.url || changeInfo.status === "complete") {
    refreshActivePlatform();
  }
});

folderNameInput.addEventListener("input", () => {
  chrome.storage.local.set({ subfolderName: getSubfolderName() });
  updateFolderBadge();
});

function formatHistoryTxt(items) {
  const allUrls = new Set();
  for (const id of knownFolderPinIds) {
    allUrls.add(`https://www.pinterest.com/pin/${id}/`);
  }
  for (const item of items) {
    if (item.status === "downloaded") {
      allUrls.add(item.pinUrl);
    }
  }
  return Array.from(allUrls).join("\n") + (allUrls.size ? "\n" : "");
}

async function readFolderHistoryTxt(dirHandle) {
  knownFolderPinIds.clear();
  try {
    const fileHandle = await dirHandle.getFileHandle("history.txt", { create: false });
    const file = await fileHandle.getFile();
    const text = await file.text();
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/\/pin\/(\d+)/);
      if (m) knownFolderPinIds.add(m[1]);
    }
  } catch {
    // history.txt doesn't exist yet in this folder
  }

  let changed = false;
  currentHistory = currentHistory.map((item) => {
    if (knownFolderPinIds.has(item.pinId) && item.status !== "downloaded") {
      changed = true;
      return { ...item, status: "downloaded", selected: false };
    }
    return item;
  });
  if (changed) {
    await chrome.storage.local.set({ history: currentHistory });
  }
}

async function writeFolderHistoryTxt(dirHandle) {
  if (!dirHandle) return;
  try {
    const fileHandle = await dirHandle.getFileHandle("history.txt", { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(formatHistoryTxt(currentHistory));
    await writable.close();
  } catch (err) {
    console.warn("Failed to write history.txt in folder:", err);
  }
}

selectFolderBtn.addEventListener("click", async () => {
  folderHint.textContent = "";
  if (typeof window.showDirectoryPicker !== "function") {
    folderHint.textContent = `Custom PC picker unavailable here — saving to Downloads/${getSubfolderName()}.`;
    return;
  }

  try {
    const dirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
    selectedDirHandle = dirHandle;
    updateFolderBadge();
    await readFolderHistoryTxt(dirHandle);
    renderHistory();
    folderHint.textContent = `Linked "${dirHandle.name}" + history.txt`;
  } catch (err) {
    if (err.name === "AbortError") return;
    folderHint.textContent = `Side panel blocked picker (${err.name}) — saving to Downloads/${getSubfolderName()}.`;
  }
});

openFolderBtn.addEventListener("click", () => {
  if (lastDownloadId !== null) {
    chrome.downloads.show(lastDownloadId);
  } else {
    chrome.downloads.showDefaultFolder();
  }
});

exportBtn.addEventListener("click", () => {
  const text = currentHistory.map((i) => i.pinUrl).join("\n") + (currentHistory.length ? "\n" : "");
  const blob = new Blob([text], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const subfolder = getSubfolderName();
  chrome.downloads.download(
    {
      url,
      filename: `${subfolder}/history.txt`,
      conflictAction: "overwrite",
    },
    () => {
      if (chrome.runtime.lastError) {
        folderHint.textContent = `Export error: ${chrome.runtime.lastError.message}`;
      } else {
        folderHint.textContent = `Saved Downloads/${subfolder}/history.txt`;
      }
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
  );
});

clearBtn.addEventListener("click", async () => {
  if (isBatchDownloading) return;
  currentHistory = [];
  await chrome.storage.local.set({ history: [] });
  folderHint.textContent = "Queue cleared.";
  renderHistory();
});

selectAllToggle.addEventListener("change", async () => {
  const checked = selectAllToggle.checked;
  currentHistory = currentHistory.map((item) =>
    item.status === "downloaded" ? { ...item, selected: false } : { ...item, selected: checked }
  );
  await chrome.storage.local.set({ history: currentHistory });
  renderHistory();
});

async function saveBytesToFolder(dirHandle, filename, data) {
  const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(data);
  await writable.close();
}

function downloadViaChromeDownloads(url, filename, saveAs = false) {
  return new Promise((resolve, reject) => {
    chrome.downloads.download(
      {
        url,
        filename,
        saveAs,
        conflictAction: "uniquify",
      },
      (downloadId) => {
        if (chrome.runtime.lastError || !downloadId) {
          reject(new Error(chrome.runtime.lastError?.message || "Download failed"));
        } else {
          resolve(downloadId);
        }
      }
    );
  });
}

downloadSelectedBtn.addEventListener("click", async () => {
  if (isBatchDownloading) return;

  const targets = currentHistory.filter(
    (item) =>
      item.selected &&
      item.status !== "downloaded" &&
      !knownFolderPinIds.has(item.pinId)
  );

  if (targets.length === 0) return;

  // Try opening the native folder picker first if no PC folder is linked yet
  if (!selectedDirHandle && typeof window.showDirectoryPicker === "function") {
    try {
      const dirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
      selectedDirHandle = dirHandle;
      updateFolderBadge();
      await readFolderHistoryTxt(dirHandle);
      renderHistory();
      folderHint.textContent = `Linked "${dirHandle.name}" + history.txt`;
    } catch (err) {
      if (err.name === "AbortError") return;
      // Side panel blocked showDirectoryPicker; continue with Chrome Downloads / Save As
    }
  }

  isBatchDownloading = true;
  downloadSelectedBtn.disabled = true;
  const subfolder = getSubfolderName();
  const useSaveAs = !selectedDirHandle && saveAsToggle.checked;

  for (let i = 0; i < targets.length; i++) {
    const item = targets[i];

    if (knownFolderPinIds.has(item.pinId)) {
      item.status = "downloaded";
      item.selected = false;
      continue;
    }

    item.status = "downloading";
    renderHistory();
    progressText.textContent = `Downloading ${i + 1}/${targets.length}: Pin ${item.pinId}...`;

    try {
      const media = await resolvePinterestVideo(item.pinUrl, item.directVideoUrl);
      if (!media) {
        item.status = "error";
        continue;
      }

      const baseName = sanitizeFilename(item.title || `pinterest_${item.pinId}`) || `pinterest_${item.pinId}`;

      if (selectedDirHandle) {
        // Save directly into user's chosen PC folder
        if (media.type === "mp4") {
          const res = await fetch(media.url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const buffer = await res.arrayBuffer();
          await saveBytesToFolder(selectedDirHandle, `${baseName}_${item.pinId}.mp4`, buffer);
        } else {
          const { bytes, ext } = await downloadHlsAsBytes(media.url, (done, total) => {
            progressText.textContent = `Pin ${item.pinId} (${i + 1}/${targets.length}): HLS ${done}/${total}`;
          });
          await saveBytesToFolder(selectedDirHandle, `${baseName}_${item.pinId}.${ext}`, bytes);
        }
      } else {
        // Save via Chrome Downloads (with Save As dialog if enabled)
        if (media.type === "mp4") {
          lastDownloadId = await downloadViaChromeDownloads(
            media.url,
            `${subfolder}/${baseName}_${item.pinId}.mp4`,
            useSaveAs
          );
        } else {
          const { bytes, ext } = await downloadHlsAsBytes(media.url, (done, total) => {
            progressText.textContent = `Pin ${item.pinId} (${i + 1}/${targets.length}): HLS ${done}/${total}`;
          });
          const blob = new Blob([bytes], { type: ext === "mp4" ? "video/mp4" : "video/mp2t" });
          const blobUrl = URL.createObjectURL(blob);
          lastDownloadId = await downloadViaChromeDownloads(
            blobUrl,
            `${subfolder}/${baseName}_${item.pinId}.${ext}`,
            useSaveAs
          );
          setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
        }
      }

      item.status = "downloaded";
      item.selected = false;
      knownFolderPinIds.add(item.pinId);
      if (selectedDirHandle) {
        await writeFolderHistoryTxt(selectedDirHandle);
      }
    } catch (err) {
      console.error(`Failed downloading ${item.pinId}:`, err);
      item.status = "error";
    }

    await chrome.storage.local.set({ history: currentHistory });
    renderHistory();
  }

  const destLabel = selectedDirHandle ? selectedDirHandle.name : `Downloads/${subfolder}`;
  progressText.textContent = `Done! Saved to "${destLabel}".`;
  setTimeout(() => {
    if (!isBatchDownloading) progressText.textContent = "";
  }, 4000);

  isBatchDownloading = false;
  renderHistory();
});

function renderHistory() {
  const queuedCount = currentHistory.filter((i) => i.status !== "downloaded").length;
  countBadge.textContent = `${queuedCount} queued / ${currentHistory.length} total`;

  const selectableItems = currentHistory.filter((i) => i.status !== "downloaded");
  const selectedTargets = selectableItems.filter((i) => i.selected);

  selectAllToggle.checked =
    selectableItems.length > 0 && selectedTargets.length === selectableItems.length;
  downloadSelectedBtn.textContent = `Download Selected (${selectedTargets.length})`;
  downloadSelectedBtn.disabled = isBatchDownloading || selectedTargets.length === 0;

  historyList.innerHTML = "";

  if (!currentHistory.length) {
    const li = document.createElement("li");
    li.className = "empty-state";
    li.textContent = "Turn on Click-to-Grab Mode and click Pinterest videos to queue them!";
    historyList.appendChild(li);
    return;
  }

  for (const item of currentHistory) {
    const li = document.createElement("li");
    li.className = "history-item";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "item-check";
    checkbox.checked = Boolean(item.selected) && item.status !== "downloaded";
    checkbox.disabled = item.status === "downloaded" || isBatchDownloading;
    checkbox.addEventListener("change", async () => {
      item.selected = checkbox.checked;
      await chrome.storage.local.set({ history: currentHistory });
      renderHistory();
    });

    const body = document.createElement("div");
    body.className = "item-body";

    const top = document.createElement("div");
    top.className = "item-top";

    const title = document.createElement("span");
    title.className = "item-title";
    title.textContent = item.title || `Pin ${item.pinId}`;

    const pill = document.createElement("span");
    const status = item.status || "queued";
    pill.className = `status-pill status-${status}`;
    pill.textContent = status;

    top.appendChild(title);
    top.appendChild(pill);

    const link = document.createElement("a");
    link.className = "item-link";
    link.href = item.pinUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = item.pinUrl;

    body.appendChild(top);
    body.appendChild(link);

    li.appendChild(checkbox);
    li.appendChild(body);
    historyList.appendChild(li);
  }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "HISTORY_UPDATED" || msg.type === "HISTORY_LIST_REFRESH") {
    currentHistory = Array.isArray(msg.history) ? msg.history : [];
    if (knownFolderPinIds.size > 0) {
      currentHistory = currentHistory.map((item) =>
        knownFolderPinIds.has(item.pinId)
          ? { ...item, status: "downloaded", selected: false }
          : item
      );
    }
    renderHistory();
  }
});
