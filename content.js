(() => {
  if (window.__pvgInjected) return;
  window.__pvgInjected = true;

  let grabModeEnabled = false;
  let videosOnly = true;

  chrome.storage.local.get(["grabModeEnabled", "videosOnly"], (res) => {
    grabModeEnabled = Boolean(res.grabModeEnabled);
    videosOnly = res.videosOnly !== undefined ? Boolean(res.videosOnly) : true;
    syncBodyClass();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.grabModeEnabled) {
      grabModeEnabled = Boolean(changes.grabModeEnabled.newValue);
      syncBodyClass();
    }
    if (changes.videosOnly) {
      videosOnly = Boolean(changes.videosOnly.newValue);
    }
  });

  function syncBodyClass() {
    if (!document.body) return;
    document.body.classList.toggle("pvg-grab-active", grabModeEnabled);
  }

  function showToast(message, variant = "info") {
    if (!document.body) return;
    let container = document.getElementById("pvg-toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "pvg-toast-container";
      document.body.appendChild(container);
    }
    const toast = document.createElement("div");
    toast.className = `pvg-toast pvg-${variant}`;
    toast.textContent = message;
    container.appendChild(toast);

    requestAnimationFrame(() => toast.classList.add("pvg-show"));
    setTimeout(() => {
      toast.classList.remove("pvg-show");
      setTimeout(() => toast.remove(), 220);
    }, 3000);
  }

  function extractPinIdFromHref(href) {
    if (!href) return null;
    // Matches /pin/123456789/ or /pin/title-slug--123456789/
    const match = href.match(/\/pin\/(?:[^/?#]+--)?(\d+)/);
    return match ? match[1] : null;
  }

  function extractPinInfo(target) {
    if (!target || typeof target.closest !== "function") return null;

    const pinContainer =
      target.closest('[data-test-id="pin"]') ||
      target.closest('[data-grid-item="true"]') ||
      target.closest('[data-test-id="pinWrapper"]') ||
      target.closest('[role="listitem"]');

    const linkEl =
      target.closest('a[href*="/pin/"]') ||
      (pinContainer ? pinContainer.querySelector('a[href*="/pin/"]') : null);

    let pinId = linkEl ? extractPinIdFromHref(linkEl.getAttribute("href")) : null;
    let pinUrl = pinId ? `${location.origin}/pin/${pinId}/` : null;

    // Fallback: user is already on a /pin/<id>/ page and clicked the video
    if (!pinId) {
      pinId = extractPinIdFromHref(location.pathname);
      if (
        pinId &&
        target.closest("video, [data-test-id='story-pin-video-container'], [data-test-id='pin-visual-wrapper']")
      ) {
        pinUrl = `${location.origin}/pin/${pinId}/`;
      } else {
        pinId = null;
      }
    }

    if (!pinId) return null;

    const scope = pinContainer || document;
    const videoEl = scope.querySelector("video");
    const hasVideoBadge =
      Boolean(videoEl) ||
      Boolean(scope.querySelector('[data-test-id*="video" i], [aria-label*="video" i]')) ||
      Array.from(scope.querySelectorAll("div, span")).some((el) =>
        /^\d{1,2}:\d{2}$/.test((el.textContent || "").trim())
      );

    let directVideoUrl = null;
    if (videoEl) {
      const src = videoEl.currentSrc || videoEl.src || videoEl.querySelector("source")?.src;
      if (src && src.startsWith("http")) {
        directVideoUrl = src;
      }
    }

    const imgEl = scope.querySelector("img[alt]");
    const title = (imgEl?.alt || linkEl?.getAttribute("aria-label") || `pinterest_${pinId}`).trim();

    return { pinId, pinUrl, title, hasVideoBadge, directVideoUrl };
  }

  document.addEventListener(
    "click",
    (e) => {
      if (!grabModeEnabled) return;
      if (e.button !== 0) return;

      const info = extractPinInfo(e.target);
      if (!info) return;

      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      showToast(`Checking pin ${info.pinId}...`, "info");

      chrome.runtime.sendMessage(
        {
          type: "GRAB_PIN",
          pinId: info.pinId,
          pinUrl: info.pinUrl,
          title: info.title,
          directVideoUrl: info.directVideoUrl,
          hasVideoBadge: info.hasVideoBadge,
          videosOnly,
        },
        (resp) => {
          if (chrome.runtime.lastError) {
            showToast(`Extension error: ${chrome.runtime.lastError.message}`, "error");
            return;
          }
          if (!resp) return;
          if (resp.status === "duplicate") {
            showToast(`Skipped duplicate: ${info.pinId}`, "warn");
          } else if (resp.status === "queued") {
            showToast(`Queued: ${info.pinId}`, "success");
          } else if (resp.status === "not_video") {
            showToast(`Skipped (not a video): ${info.pinId}`, "warn");
          } else if (resp.status === "error") {
            showToast(`Failed: ${resp.error}`, "error");
          }
        }
      );
    },
    true
  );

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "PIN_STATUS_TOAST") {
      showToast(msg.message, msg.variant || "info");
    }
  });
})();
