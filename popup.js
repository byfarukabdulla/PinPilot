const infoBtn = document.getElementById("infoBtn");
const infoPanel = document.getElementById("infoPanel");
const viewChooser = document.getElementById("viewChooser");
const viewScroller = document.getElementById("viewScroller");
const chooseScrollerBtn = document.getElementById("chooseScrollerBtn");
const choosePinBtn = document.getElementById("choosePinBtn");
const backToChooserBtn = document.getElementById("backToChooserBtn");

const platformSquare = document.getElementById("platformSquare");
const platformStatusText = document.getElementById("platformStatusText");
const toggleAutoScrollBtn = document.getElementById("toggleAutoScrollBtn");
const pauseAutoScrollBtn = document.getElementById("pauseAutoScrollBtn");
const resetAutoScrollBtn = document.getElementById("resetAutoScrollBtn");
const autoEnableToggle = document.getElementById("autoEnableToggle");
const playbackSpeedSlider = document.getElementById("playbackSpeedSlider");
const speedValueBox = document.getElementById("speedValueBox");
const quickLinkButtons = Array.from(document.querySelectorAll(".quick-link-btn"));

let autoScrollEnabledState = false;
let autoScrollPausedState = false;

infoBtn.addEventListener("click", () => {
  const isHidden = infoPanel.classList.toggle("hidden");
  infoBtn.classList.toggle("active", !isHidden);
});

function showChooser() {
  viewChooser.classList.remove("hidden");
  viewScroller.classList.add("hidden");
}

function showScroller(canGoBack) {
  viewChooser.classList.add("hidden");
  viewScroller.classList.remove("hidden");
  backToChooserBtn.classList.toggle("hidden", !canGoBack);
}

chooseScrollerBtn.addEventListener("click", () => {
  showScroller(true);
});

choosePinBtn.addEventListener("click", () => {
  chrome.tabs.create({ url: "https://www.pinterest.com/" });
});

backToChooserBtn.addEventListener("click", () => {
  showChooser();
});

function renderControls() {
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
  return null;
}

async function initPlatformView() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const name = detectPlatformName(tab?.url || "");
    if (name) {
      platformSquare.classList.add("active");
      platformStatusText.textContent = `${name} – ${autoScrollEnabledState ? "Active" : "Ready"}`;
      showScroller(false);
    } else {
      platformSquare.classList.remove("active");
      platformStatusText.textContent = "Open Instagram, YouTube, TikTok or FB";
      showChooser();
    }
  } catch {
    platformSquare.classList.remove("active");
    platformStatusText.textContent = "No active tab";
    showChooser();
  }
}

async function refreshStatusTextOnly() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const name = detectPlatformName(tab?.url || "");
    if (name) {
      platformSquare.classList.add("active");
      platformStatusText.textContent = `${name} – ${autoScrollEnabledState ? "Active" : "Ready"}`;
    }
  } catch {
    // ignore
  }
}

chrome.storage.local.get(
  ["autoScrollEnabled", "autoScrollPaused", "autoEnableSupported", "playbackSpeed"],
  (res) => {
    autoScrollEnabledState = Boolean(res.autoScrollEnabled);
    autoScrollPausedState = Boolean(res.autoScrollPaused);
    autoEnableToggle.checked = Boolean(res.autoEnableSupported);

    const speed = typeof res.playbackSpeed === "number" ? res.playbackSpeed : 1.0;
    playbackSpeedSlider.value = speed.toFixed(1);
    speedValueBox.textContent = speed.toFixed(1);

    renderControls();
    initPlatformView();
  }
);

toggleAutoScrollBtn.addEventListener("click", () => {
  autoScrollEnabledState = !autoScrollEnabledState;
  if (!autoScrollEnabledState) {
    autoScrollPausedState = false;
  }
  chrome.storage.local.set({
    autoScrollEnabled: autoScrollEnabledState,
    autoScrollPaused: autoScrollPausedState,
  });
  renderControls();
  refreshStatusTextOnly();
});

pauseAutoScrollBtn.addEventListener("click", () => {
  if (!autoScrollEnabledState) return;
  autoScrollPausedState = !autoScrollPausedState;
  chrome.storage.local.set({ autoScrollPaused: autoScrollPausedState });
  renderControls();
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

  renderControls();
  refreshStatusTextOnly();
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
