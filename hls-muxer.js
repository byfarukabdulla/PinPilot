/**
 * Lightweight HLS (.m3u8) fetcher & assembler for Chrome MV3.
 * Handles master playlists, media playlists, fMP4 (.m4s + EXT-X-MAP -> .mp4),
 * and MPEG-TS (.ts -> .ts) segments without external dependencies.
 */

function resolveUrl(base, relative) {
  try {
    return new URL(relative, base).href;
  } catch {
    return relative;
  }
}

function parseAttributes(attrStr) {
  const attrs = {};
  const regex = /([A-Z0-9-]+)=("([^"]*)"|([^,]*))/g;
  let match;
  while ((match = regex.exec(attrStr)) !== null) {
    attrs[match[1]] = match[3] !== undefined ? match[3] : match[4];
  }
  return attrs;
}

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return res.text();
}

async function fetchBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching segment`);
  return new Uint8Array(await res.arrayBuffer());
}

function parseMasterPlaylist(text, baseUrl) {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const variants = [];

  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith("#EXT-X-STREAM-INF:")) {
      const attrs = parseAttributes(lines[i].slice("#EXT-X-STREAM-INF:".length));
      const bandwidth = parseInt(attrs.BANDWIDTH || "0", 10);
      // Next non-empty, non-comment line is the stream URL
      for (let j = i + 1; j < lines.length; j++) {
        if (lines[j] && !lines[j].startsWith("#")) {
          variants.push({ bandwidth, url: resolveUrl(baseUrl, lines[j]) });
          break;
        }
      }
    }
  }

  variants.sort((a, b) => b.bandwidth - a.bandwidth);
  return variants;
}

function parseMediaPlaylist(text, baseUrl) {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  let initUrl = null;
  const segments = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;

    if (line.startsWith("#EXT-X-MAP:")) {
      const attrs = parseAttributes(line.slice("#EXT-X-MAP:".length));
      if (attrs.URI) {
        initUrl = resolveUrl(baseUrl, attrs.URI);
      }
    } else if (!line.startsWith("#")) {
      segments.push(resolveUrl(baseUrl, line));
    }
  }

  return { initUrl, segments };
}

function concatBuffers(chunks) {
  const totalLength = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function uint8ToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

/**
 * Downloads an HLS .m3u8 playlist and returns { bytes: Uint8Array, ext }
 * so the Side Panel can write directly to the user's chosen folder.
 */
export async function downloadHlsAsBytes(m3u8Url, onProgress) {
  let playlistText = await fetchText(m3u8Url);
  let activeUrl = m3u8Url;

  if (playlistText.includes("#EXT-X-STREAM-INF:")) {
    const variants = parseMasterPlaylist(playlistText, m3u8Url);
    if (variants.length === 0) {
      throw new Error("No video streams found in master playlist");
    }
    activeUrl = variants[0].url;
    playlistText = await fetchText(activeUrl);
  }

  const { initUrl, segments } = parseMediaPlaylist(playlistText, activeUrl);
  if (segments.length === 0) {
    throw new Error("No media segments found in playlist");
  }

  const chunks = [];
  if (initUrl) {
    chunks.push(await fetchBuffer(initUrl));
  }

  const results = new Array(segments.length);
  let nextIdx = 0;
  let completed = 0;
  const concurrency = 4;

  async function worker() {
    while (nextIdx < segments.length) {
      const idx = nextIdx++;
      results[idx] = await fetchBuffer(segments[idx]);
      completed++;
      if (onProgress) {
        onProgress(completed, segments.length);
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, segments.length) }, () => worker())
  );

  for (const buf of results) {
    chunks.push(buf);
  }

  const merged = concatBuffers(chunks);
  const isFmp4 = Boolean(initUrl) || segments[0].includes(".m4s") || segments[0].includes(".mp4");
  const ext = isFmp4 ? "mp4" : "ts";

  return { bytes: merged, ext };
}

export async function downloadHlsAsDataUrl(m3u8Url, onProgress) {
  const { bytes, ext } = await downloadHlsAsBytes(m3u8Url, onProgress);
  const mime = ext === "mp4" ? "video/mp4" : "video/mp2t";
  return {
    dataUrl: `data:${mime};base64,${uint8ToBase64(bytes)}`,
    ext,
  };
}
