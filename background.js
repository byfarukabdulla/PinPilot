import { resolvePinterestVideo } from "./pinterest-resolver.js";

function isPinterestUrl(url) {
  return Boolean(url && /:\/\/([^/]+\.)?pinterest\./i.test(url));
}

async function updateActionForTab(tabId, url) {
  if (!tabId) return;
  try {
    if (isPinterestUrl(url)) {
      await chrome.action.setPopup({ tabId, popup: "" });
      await chrome.sidePanel.setOptions({ tabId, path: "sidepanel.html", enabled: true });
    } else {
      await chrome.action.setPopup({ tabId, popup: "popup.html" });
      await chrome.sidePanel.setOptions({ tabId, enabled: false });
    }
  } catch (err) {
    console.warn("updateActionForTab error:", err);
  }
}

// When popup is cleared (on Pinterest), clicking extension icon opens Side Panel
chrome.action.onClicked.addListener((tab) => {
  if (tab?.id && isPinterestUrl(tab.url)) {
    chrome.sidePanel.open({ tabId: tab.id }).catch((err) => {
      console.error("Failed to open sidePanel:", err);
    });
  }
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    await updateActionForTab(tabId, tab.url);
  } catch {
    // ignore
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.status === "complete") {
    updateActionForTab(tabId, changeInfo.url || tab.url);
  }
});

async function injectIntoOpenSupportedTabs() {
  try {
    const allTabs = await chrome.tabs.query({});
    for (const tab of allTabs) {
      if (tab.id) {
        updateActionForTab(tab.id, tab.url);
      }
    }

    const pTabs = await chrome.tabs.query({ url: "*://*.pinterest.*/*" });
    for (const tab of pTabs) {
      if (!tab.id) continue;
      chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ["content.css"] }).catch(() => {});
      chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] }).catch(() => {});
    }

    const scrollTabs = await chrome.tabs.query({
      url: [
        "*://*.instagram.com/*",
        "*://*.youtube.com/*",
        "*://*.tiktok.com/*",
        "*://*.facebook.com/*",
        "*://*.pinterest.*/*",
      ],
    });
    for (const tab of scrollTabs) {
      if (!tab.id) continue;
      chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["autoscroller.js"] }).catch(() => {});
    }
  } catch (err) {
    console.warn("Tab injection failed:", err);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  injectIntoOpenSupportedTabs();
});

chrome.runtime.onStartup.addListener(() => {
  injectIntoOpenSupportedTabs();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (
    area === "local" &&
    (changes.grabModeEnabled?.newValue === true ||
      changes.autoScrollEnabled?.newValue === true ||
      changes.playbackSpeed)
  ) {
    injectIntoOpenSupportedTabs();
  }
});

async function getHistory() {
  const data = await chrome.storage.local.get(["history"]);
  return Array.isArray(data.history) ? data.history : [];
}

function broadcastToSidePanel(message) {
  chrome.runtime.sendMessage(message).catch(() => {
    // Side panel might be closed; ignore
  });
}

async function handleGrabPin(msg) {
  const { pinId, pinUrl, title, directVideoUrl, hasVideoBadge, videosOnly } = msg;
  const history = await getHistory();

  if (history.some((item) => item.pinId === pinId)) {
    return { status: "duplicate" };
  }

  if (videosOnly && !hasVideoBadge && !directVideoUrl) {
    const media = await resolvePinterestVideo(pinUrl, directVideoUrl);
    if (!media) {
      return { status: "not_video" };
    }
  }

  const entry = {
    pinId,
    pinUrl,
    title: title || `pinterest_${pinId}`,
    directVideoUrl: directVideoUrl || "",
    status: "queued",
    selected: true,
    timestamp: new Date().toISOString(),
  };

  const updated = [entry, ...history];
  await chrome.storage.local.set({ history: updated });
  broadcastToSidePanel({ type: "HISTORY_UPDATED", entry, history: updated });

  return { status: "queued" };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "GRAB_PIN") {
    handleGrabPin(msg)
      .then(sendResponse)
      .catch((err) => sendResponse({ status: "error", error: err.message }));
    return true;
  }
});
