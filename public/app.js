const form = document.getElementById("urlForm");
const sourceUrlInput = document.getElementById("sourceUrl");
const pasteForm = document.getElementById("pasteForm");
const videoUrlsInput = document.getElementById("videoUrls");
const statusText = document.getElementById("statusText");
const loaderScreen = document.getElementById("loaderScreen");
const viewer = document.getElementById("viewer");
const feed = document.getElementById("feed");
const counter = document.getElementById("counter");
const backButton = document.getElementById("backButton");

let items = [];
let currentIndex = 0;
let scrollTicking = false;

function icon(path) {
  return `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="${path}"></path>
    </svg>
  `;
}

function setStatus(message) {
  statusText.textContent = message;
}

function setCounter() {
  counter.textContent = items.length ? `${currentIndex + 1} / ${items.length}` : "0 / 0";
}

function pauseOtherVideos(activeVideo) {
  feed.querySelectorAll("video").forEach((video) => {
    if (video !== activeVideo) video.pause();
  });
}

function playActiveVideo() {
  const active = feed.querySelector(`[data-index="${currentIndex}"] video`);
  if (!active) return;
  pauseOtherVideos(active);
  active.play().catch(() => {});
}

function updateActiveFromScroll() {
  const index = Math.round(feed.scrollTop / Math.max(1, window.innerHeight));
  currentIndex = Math.min(Math.max(index, 0), Math.max(0, items.length - 1));
  setCounter();
  playActiveVideo();
}

function makeAction({ href, label, path, download }) {
  const action = document.createElement("a");
  action.className = "action-button";
  action.href = href;
  action.setAttribute("aria-label", label);
  action.title = label;
  action.rel = "noopener noreferrer";
  action.target = "_blank";
  if (download) action.download = "";
  action.innerHTML = icon(path);
  return action;
}

function makeSlide(item, index) {
  const slide = document.createElement("section");
  slide.className = "slide";
  slide.dataset.index = String(index);

  const video = document.createElement("video");
  video.controls = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = index < 2 ? "metadata" : "none";
  if (item.posterUrl) video.poster = item.posterUrl;

  const source = document.createElement("source");
  source.src = item.videoUrl + "#t=0.1";
  source.type = "video/" + getExtension(item.videoUrl);
  video.append(source);

  const actions = document.createElement("div");
  actions.className = "actions";

  if (item.postUrl) {
    actions.append(
      makeAction({
        href: item.postUrl,
        label: "投稿を開く",
        path: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6 M15 3h6v6 M10 14 21 3",
      })
    );
  }

  actions.append(
    makeAction({
      href: `/api/download?url=${encodeURIComponent(item.videoUrl)}`,
      label: "動画を保存",
      download: true,
      path: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3",
    })
  );

  slide.append(video, actions);
  return slide;
}

function getExtension(url) {
  const pathname = new URL(url).pathname;
  const extension = pathname.split(".").pop();
  return extension || "mp4";
}

function renderFeed() {
  feed.innerHTML = "";

  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "slide empty-slide";
    empty.textContent = "このページでは動画を見つけられませんでした。別のランキングページURLを試してください。";
    feed.append(empty);
    return;
  }

  items.forEach((item, index) => feed.append(makeSlide(item, index)));
}

function parsePastedVideos(value) {
  const seen = new Set();
  const matches = value.match(/https:\/\/video\.twimg\.com\/[^\s"'<>]+/gi) || [];

  return matches
    .map((videoUrl) => videoUrl.replace(/[),.;]+$/, ""))
    .filter((videoUrl) => {
      if (seen.has(videoUrl)) return false;
      seen.add(videoUrl);
      return true;
    })
    .map((videoUrl) => ({
      videoUrl,
      posterUrl: "",
      postUrl: "",
    }));
}

function openViewer() {
  currentIndex = 0;
  renderFeed();
  setCounter();
  viewer.classList.add("is-open");
  loaderScreen.setAttribute("aria-hidden", "true");
  feed.scrollTo({ top: 0, behavior: "instant" });
  window.setTimeout(playActiveVideo, 120);
}

function closeViewer() {
  feed.querySelectorAll("video").forEach((video) => video.pause());
  viewer.classList.remove("is-open");
  loaderScreen.removeAttribute("aria-hidden");
}

async function loadUrl(url) {
  setStatus("ページを読み込んでいます...");

  const response = await fetch(`/api/extract?url=${encodeURIComponent(url)}`);
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "読み込みに失敗しました。");
  }

  items = payload.items || [];
  setStatus(`${items.length}件の動画を見つけました。`);
  openViewer();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const url = sourceUrlInput.value.trim();
  if (!url) return;

  try {
    await loadUrl(url);
  } catch (error) {
    setStatus(error.message);
  }
});

pasteForm.addEventListener("submit", (event) => {
  event.preventDefault();
  items = parsePastedVideos(videoUrlsInput.value);

  if (!items.length) {
    setStatus("video.twimg.com の動画URLを貼ってください。");
    return;
  }

  setStatus(`${items.length}件の動画を読み込みました。`);
  openViewer();
});

document.querySelectorAll("[data-url]").forEach((button) => {
  button.addEventListener("click", () => {
    sourceUrlInput.value = button.dataset.url;
    sourceUrlInput.focus();
  });
});

feed.addEventListener("scroll", () => {
  if (scrollTicking) return;
  scrollTicking = true;
  window.requestAnimationFrame(() => {
    updateActiveFromScroll();
    scrollTicking = false;
  });
});

backButton.addEventListener("click", closeViewer);

document.addEventListener("keydown", (event) => {
  if (!viewer.classList.contains("is-open")) return;

  if (event.key === "Escape") {
    closeViewer();
    return;
  }

  if (event.key === "ArrowDown" || event.key === "j") {
    event.preventDefault();
    feed.scrollTo({ top: (currentIndex + 1) * window.innerHeight, behavior: "smooth" });
  }

  if (event.key === "ArrowUp" || event.key === "k") {
    event.preventDefault();
    feed.scrollTo({ top: (currentIndex - 1) * window.innerHeight, behavior: "smooth" });
  }
});
