const http = require("node:http");
const https = require("node:https");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");

const PORT = Number(process.env.PORT || 4173);
const PUBLIC_DIR = path.join(__dirname, "public");

const allowedPageHosts = new Set([
  "twihub.me",
  "www.twidouga.net",
  "twivideo.net",
  "twiigle.com",
  "twicoco.com",
  "www.twidou.link",
  "erozine.jp",
]);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function fetchUrl(targetUrl, options = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const client = parsed.protocol === "https:" ? https : http;
    const req = client.request(
      parsed,
      {
        method: options.method || "GET",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
          Accept: options.accept || "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          Referer: parsed.origin + "/",
        },
      },
      (response) => {
        if (
          response.statusCode >= 300 &&
          response.statusCode < 400 &&
          response.headers.location
        ) {
          const redirected = new URL(response.headers.location, parsed).href;
          response.resume();
          fetchUrl(redirected, options).then(resolve, reject);
          return;
        }

        resolve(response);
      }
    );

    req.on("error", reject);
    req.setTimeout(20000, () => {
      req.destroy(new Error("Request timed out"));
    });
    req.end();
  });
}

function readResponseText(response) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    response.on("data", (chunk) => chunks.push(chunk));
    response.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    response.on("error", reject);
  });
}

function decodeHtml(value) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function absolutize(url, baseUrl) {
  try {
    return new URL(decodeHtml(url), baseUrl).href;
  } catch {
    return "";
  }
}

function findNearbyImage(html, index, baseUrl) {
  const start = Math.max(0, index - 1600);
  const end = Math.min(html.length, index + 1600);
  const area = html.slice(start, end);
  const images = Array.from(area.matchAll(/<img\b[^>]*(?:src|data-src)=["']([^"']+)["'][^>]*>/gi));
  const last = images.at(-1);
  return last ? absolutize(last[1], baseUrl) : "";
}

function findNearbyPostUrl(html, index) {
  const start = Math.max(0, index - 2400);
  const end = Math.min(html.length, index + 2400);
  const area = html.slice(start, end);
  const match = area.match(/https?:\/\/(?:twitter\.com|x\.com)\/[^"'<>\s]+\/status\/\d+[^"'<>\s]*/i);
  return match ? decodeHtml(match[0]) : "";
}

function extractItems(html, baseUrl) {
  const items = [];
  const seen = new Set();
  const videoMatches = html.matchAll(/https:(?:\\\/\\\/|\/\/)video\.twimg\.com(?:\\\/|\/)[^"'<>\s]+/gi);

  for (const match of videoMatches) {
    const videoUrl = decodeHtml(match[0]).replace(/\\\//g, "/");
    if (seen.has(videoUrl)) continue;
    seen.add(videoUrl);

    items.push({
      videoUrl,
      posterUrl: findNearbyImage(html, match.index || 0, baseUrl),
      postUrl: findNearbyPostUrl(html, match.index || 0),
    });
  }

  return items;
}

function isAllowedPageUrl(url) {
  try {
    const parsed = new URL(url);
    return (parsed.protocol === "https:" || parsed.protocol === "http:") && allowedPageHosts.has(parsed.hostname);
  } catch {
    return false;
  }
}

function isAllowedVideoUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "video.twimg.com";
  } catch {
    return false;
  }
}

async function handleExtract(req, res, requestUrl) {
  const target = requestUrl.searchParams.get("url") || "";
  if (!isAllowedPageUrl(target)) {
    sendJson(res, 400, {
      error: "対応サイトのURLを入れてください。",
    });
    return;
  }

  try {
    const response = await fetchUrl(target);
    const html = await readResponseText(response);
    sendJson(res, 200, {
      sourceUrl: target,
      count: extractItems(html, target).length,
      items: extractItems(html, target),
    });
  } catch (error) {
    sendJson(res, 502, {
      error: "このサイトはサーバー取得できませんでした。動画URL貼り付けモードを使ってください。",
      detail: error.message,
    });
  }
}

async function handleDownload(req, res, requestUrl) {
  const videoUrl = requestUrl.searchParams.get("url") || "";
  if (!isAllowedVideoUrl(videoUrl)) {
    sendJson(res, 400, { error: "video.twimg.com の動画URLだけ保存できます。" });
    return;
  }

  try {
    const upstream = await fetchUrl(videoUrl, { accept: "video/*,*/*" });
    const extension = path.extname(new URL(videoUrl).pathname) || ".mp4";
    res.writeHead(upstream.statusCode || 200, {
      "Content-Type": upstream.headers["content-type"] || "video/mp4",
      "Content-Disposition": `attachment; filename="twitter-video${extension}"`,
    });
    upstream.pipe(res);
  } catch (error) {
    sendJson(res, 502, {
      error: "動画の保存準備に失敗しました。",
      detail: error.message,
    });
  }
}

function serveStatic(req, res, requestUrl) {
  if (requestUrl.pathname === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }

  const pathname = requestUrl.pathname === "/" ? "/index.html" : requestUrl.pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, pathname));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath);
    res.writeHead(200, {
      "Content-Type": mimeTypes[ext] || "application/octet-stream",
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const requestUrl = new URL(req.url, `http://${req.headers.host}`);

  if (requestUrl.pathname === "/api/extract") {
    handleExtract(req, res, requestUrl);
    return;
  }

  if (requestUrl.pathname === "/api/download") {
    handleDownload(req, res, requestUrl);
    return;
  }

  serveStatic(req, res, requestUrl);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Twitter ranking mobile viewer: http://localhost:${PORT}`);
});
