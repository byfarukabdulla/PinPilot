(() => {
  if (window.__pvgAutoScrollerInjected) return;
  window.__pvgAutoScrollerInjected = true;

  let enabled = false;
  let paused = false;
  let autoEnableSupported = false;
  let playbackSpeed = 1.0;

  let lastScrollAt = 0;
  const videoStates = new WeakMap();

  function detectPlatform() {
    const host = location.hostname;
    if (host.includes("instagram.com")) return "instagram";
    if (host.includes("youtube.com")) return "youtube";
    if (host.includes("tiktok.com")) return "tiktok";
    if (host.includes("facebook.com")) return "facebook";
    if (host.includes("pinterest.")) return "pinterest";
    return "unknown";
  }

  function isShortFormPage() {
    const platform = detectPlatform();
    const path = location.pathname;
    if (platform === "youtube") return path.startsWith("/shorts");
    if (platform === "instagram") return path.includes("/reels") || path.includes("/reel/");
    if (platform === "tiktok") return true;
    if (platform === "facebook") return path.includes("/reel");
    return false;
  }

  chrome.storage.local.get(
    ["autoScrollEnabled", "autoScrollPaused", "autoEnableSupported", "playbackSpeed"],
    (res) => {
      enabled = Boolean(res.autoScrollEnabled);
      paused = Boolean(res.autoScrollPaused);
      autoEnableSupported = Boolean(res.autoEnableSupported);
      playbackSpeed = typeof res.playbackSpeed === "number" ? res.playbackSpeed : 1.0;

      if (autoEnableSupported && isShortFormPage() && !enabled) {
        enabled = true;
        chrome.storage.local.set({ autoScrollEnabled: true });
      }
      applyPlaybackSpeed();
    }
  );

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.autoScrollEnabled) enabled = Boolean(changes.autoScrollEnabled.newValue);
    if (changes.autoScrollPaused) paused = Boolean(changes.autoScrollPaused.newValue);
    if (changes.autoEnableSupported) autoEnableSupported = Boolean(changes.autoEnableSupported.newValue);
    if (changes.playbackSpeed) {
      playbackSpeed = Number(changes.playbackSpeed.newValue) || 1.0;
      applyPlaybackSpeed();
    }
  });

  function isElementVisible(el) {
    const rect = el.getBoundingClientRect();
    return (
      rect.width > 120 &&
      rect.height > 120 &&
      rect.bottom > 0 &&
      rect.top < window.innerHeight
    );
  }

  function applyPlaybackSpeed() {
    const videos = document.querySelectorAll("video");
    for (const v of videos) {
      try {
        if (Math.abs(v.playbackRate - playbackSpeed) > 0.01) {
          v.playbackRate = playbackSpeed;
        }
      } catch {
        // ignore
      }
    }
  }

  function findScrollableContainer(startEl) {
    let el = startEl;
    while (el && el !== document.body && el !== document.documentElement) {
      const style = getComputedStyle(el);
      const canScroll =
        (style.overflowY === "auto" || style.overflowY === "scroll") &&
        el.scrollHeight > el.clientHeight + 30;
      if (canScroll) return el;
      el = el.parentElement;
    }
    return null;
  }

  function advanceToNextVideo(activeVideo) {
    const now = Date.now();
    if (now - lastScrollAt < 1300) return;
    lastScrollAt = now;

    const platform = detectPlatform();

    if (platform === "youtube") {
      const nextBtn =
        document.querySelector('#navigation-button-down button') ||
        document.querySelector('button[aria-label="Next video"]');
      if (nextBtn) {
        nextBtn.click();
        return;
      }
    }

    if (platform === "tiktok") {
      const nextBtn =
        document.querySelector('[data-e2e="arrow-right"]') ||
        document.querySelector('button[aria-label="Go to next video"]');
      if (nextBtn) {
        nextBtn.click();
        return;
      }
    }

    if (platform === "instagram") {
      const nextBtn =
        document.querySelector('button[aria-label="Next"]') ||
        document.querySelector('[aria-label="Next"][role="button"]');
      if (nextBtn) {
        nextBtn.click();
        return;
      }
    }

    // Scroll inner snap container if present (Instagram Reels / FB Reels / TikTok)
    const scrollContainer = findScrollableContainer(activeVideo);
    if (scrollContainer) {
      scrollContainer.scrollBy({
        top: Math.max(scrollContainer.clientHeight, Math.round(window.innerHeight * 0.85)),
        behavior: "smooth",
      });
    }

    // Also dispatch ArrowDown on activeElement/document + window scroll
    const target = document.activeElement || document.body || document;
    target.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        code: "ArrowDown",
        keyCode: 40,
        which: 40,
        bubbles: true,
        cancelable: true,
      })
    );

    window.scrollBy({ top: Math.round(window.innerHeight * 0.88), behavior: "smooth" });
  }

  function attachVideoWatcher(video) {
    if (videoStates.has(video)) return;
    videoStates.set(video, { lastTime: 0 });

    video.playbackRate = playbackSpeed;

    const enforceRate = () => {
      if (Math.abs(video.playbackRate - playbackSpeed) > 0.01) {
        video.playbackRate = playbackSpeed;
      }
    };

    video.addEventListener("ratechange", enforceRate);
    video.addEventListener("play", enforceRate);
    video.addEventListener("loadeddata", enforceRate);

    video.addEventListener("ended", () => {
      if (!enabled || paused) return;
      if (!isElementVisible(video)) return;
      advanceToNextVideo(video);
    });

    // Catch looped Reels/Shorts/TikTok videos at ANY playback speed (0.5x to 3.0x)
    video.addEventListener("timeupdate", () => {
      if (!enabled || paused) return;
      if (!isElementVisible(video)) return;

      const state = videoStates.get(video);
      const dur = video.duration;
      const cur = video.currentTime;

      if (Number.isFinite(dur) && dur > 1.0) {
        const wrappedAround = state.lastTime > dur * 0.5 && cur < 0.8 && state.lastTime - cur > 1.0;
        if (wrappedAround) {
          state.lastTime = cur;
          advanceToNextVideo(video);
          return;
        }
      }
      state.lastTime = cur;
    });
  }

  function scanVideos() {
    const videos = document.querySelectorAll("video");
    for (const v of videos) {
      attachVideoWatcher(v);
    }
    applyPlaybackSpeed();
  }

  scanVideos();
  const observer = new MutationObserver(() => scanVideos());
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
