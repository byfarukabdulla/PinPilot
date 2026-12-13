export function sanitizeFilename(name) {
  return name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

function unescapeUrl(raw) {
  return raw
    .replace(/\\u002F/gi, "/")
    .replace(/\\\//g, "/");
}

function scoreMp4Url(url) {
  if (/1080p/i.test(url)) return 1080;
  if (/720p/i.test(url)) return 720;
  if (/540p/i.test(url)) return 540;
  if (/480p/i.test(url)) return 480;
  if (/360p/i.test(url)) return 360;
  if (/exp7/i.test(url)) return 700;
  return 100;
}

/**
 * Fetches a Pinterest pin page HTML and extracts the best .mp4 or .m3u8 URL.
 */
export async function resolvePinterestVideo(pinUrl, directVideoUrl) {
  try {
    const res = await fetch(pinUrl, { credentials: "include" });
    if (res.ok) {
      const html = await res.text();

      // 1. Collect all pinimg video .mp4 URLs from embedded JSON/HTML
      const mp4Matches =
        html.match(/https?:\\?\/\\?\/[^"'\s<>]+\.pinimg\.com\\?\/videos\\?\/[^"'\s<>]+\.mp4/gi) || [];
      const uniqueMp4s = [...new Set(mp4Matches.map(unescapeUrl))];

      if (uniqueMp4s.length > 0) {
        uniqueMp4s.sort((a, b) => scoreMp4Url(b) - scoreMp4Url(a));
        return { url: uniqueMp4s[0], type: "mp4" };
      }

      // 2. Fallback: collect .m3u8 HLS URLs
      const hlsMatches =
        html.match(/https?:\\?\/\\?\/[^"'\s<>]+\.pinimg\.com\\?\/videos\\?\/[^"'\s<>]+\.m3u8/gi) || [];
      const uniqueHls = [...new Set(hlsMatches.map(unescapeUrl))];
      if (uniqueHls.length > 0) {
        return { url: uniqueHls[0], type: "m3u8" };
      }
    }
  } catch (err) {
    console.warn("Failed to fetch pin page, falling back to DOM url:", err);
  }

  if (directVideoUrl && directVideoUrl.startsWith("http")) {
    return {
      url: directVideoUrl,
      type: directVideoUrl.includes(".m3u8") ? "m3u8" : "mp4",
    };
  }

  return null;
}
