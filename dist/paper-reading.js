(() => {
  "use strict";

  const VIEW_KEY = `kugai-paper-view:${location.pathname}`;

  function applyView(reading, view) {
    const isWide = view === "wide";
    reading.classList.toggle("atp-wide-mode", isWide);
    reading.querySelectorAll(".atp-view-btn").forEach((item) => {
      const active = (item.dataset.view === "wide") === isWide;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    window.dispatchEvent(new Event("resize"));
  }

  const root = document.getElementById("atp-reading-root") || document.querySelector(".atp-reading");
  if (root) {
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      if (saved === "wide" || saved === "split") applyView(root, saved);
    } catch {
      // Ignore storage access errors in private mode.
    }

    document.addEventListener("click", (event) => {
      const button = event.target.closest(".atp-view-btn");
      if (!button) return;
      const view = button.dataset.view === "wide" ? "wide" : "split";
      applyView(root, view);
      try {
        localStorage.setItem(VIEW_KEY, view);
      } catch {
        // Ignore storage errors.
      }
    });
  }

  // Enhanced lightweight controls for embedded motion videos (e.g. Ensō animations)
  const videos = [...document.querySelectorAll(".enso-motion video")];
  if (videos.length) {
    const formatTime = (seconds) =>
      `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

    videos.forEach((video) => {
      if (video.nextElementSibling?.classList.contains("enso-video-controls")) return;
      const controls = document.createElement("div");
      controls.className = "enso-video-controls";
      controls.innerHTML =
        '<button type="button" class="enso-play" aria-label="播放动画" aria-pressed="false">▶</button>' +
        '<input type="range" min="0" max="1" step="0.01" value="0" aria-label="动画播放进度">' +
        "<output>0:00 / 0:00</output>" +
        '<button type="button" class="enso-fullscreen" aria-label="全屏查看动画">⛶</button>';
      video.insertAdjacentElement("afterend", controls);
      video.controls = false;

      const play = controls.querySelector(".enso-play");
      const progress = controls.querySelector("input");
      const output = controls.querySelector("output");

      const update = () => {
        const duration = Number.isFinite(video.duration) ? video.duration : 0;
        progress.max = String(duration || 1);
        progress.value = String(video.currentTime);
        output.value = `${formatTime(video.currentTime)} / ${formatTime(duration)}`;
        play.textContent = video.paused ? "▶" : "Ⅱ";
        play.setAttribute("aria-label", video.paused ? "播放动画" : "暂停动画");
        play.setAttribute("aria-pressed", String(!video.paused));
      };

      play.addEventListener("click", async () => {
        if (!video.paused) video.pause();
        else {
          if (video.ended) video.currentTime = 0;
          try {
            await video.play();
          } catch {
            video.controls = true;
            controls.hidden = true;
          }
        }
      });

      progress.addEventListener("input", () => {
        video.currentTime = Number(progress.value);
        update();
      });

      controls.querySelector(".enso-fullscreen").addEventListener("click", async () => {
        video.controls = true;
        try {
          if (video.requestFullscreen) await video.requestFullscreen();
          else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
        } catch {
          video.controls = false;
        }
      });

      ["loadedmetadata", "timeupdate", "play", "pause", "ended", "seeked"].forEach((name) =>
        video.addEventListener(name, update),
      );
      video.addEventListener("play", () =>
        videos.forEach((other) => {
          if (other !== video) other.pause();
        }),
      );
      video.addEventListener("webkitendfullscreen", () => {
        video.controls = false;
      });
      update();
    });

    document.addEventListener("fullscreenchange", () =>
      videos.forEach((video) => {
        video.controls = document.fullscreenElement === video;
      }),
    );
  }
})();
