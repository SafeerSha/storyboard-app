const DEFAULT_BASE_URL = "http://localhost:3000";

function formatHms(startedAt) {
  const secs = Math.max(0, Math.floor((Date.now() - Date.parse(startedAt)) / 1000));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

async function getBaseUrl() {
  const { baseUrl } = await chrome.storage.local.get({ baseUrl: DEFAULT_BASE_URL });
  return String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
}

async function render() {
  const root = document.getElementById("app");
  if (!root) return;

  const baseUrl = await getBaseUrl();
  const { activeTimer } = await chrome.storage.local.get({ activeTimer: null });

  if (!activeTimer) {
    root.innerHTML = `
      <div class="empty">
        <span>No active task timer</span>
        <a class="open-link" href="${baseUrl}/tasks" target="_blank">Open Tasks</a>
      </div>
    `;
    return;
  }

  root.innerHTML = `
    <div class="row">
      <div style="min-width:0;flex:1;">
        <div class="time" id="timer-clock">${formatHms(activeTimer.startedAt)}</div>
        <div class="title" id="timer-title"></div>
        <div class="sub" id="timer-project"></div>
      </div>
      <button type="button" class="stop-btn" id="stop-btn">■ Stop</button>
    </div>
  `;

  document.getElementById("timer-title").textContent =
    activeTimer.task?.title || "Active Task";
  document.getElementById("timer-project").textContent =
    activeTimer.task?.project?.name || "REQly";

  const stopBtn = document.getElementById("stop-btn");
  stopBtn.addEventListener("click", async () => {
    stopBtn.disabled = true;
    stopBtn.textContent = "Stopping...";
    try {
      const taskId = activeTimer.taskId || activeTimer.task?.id;
      await fetch(`${baseUrl}/api/tasks/${encodeURIComponent(taskId)}/timer/stop`, {
        method: "POST",
        credentials: "include",
      });
      await chrome.runtime.sendMessage({ type: "SYNC_NOW" });
      window.close();
    } catch {
      stopBtn.disabled = false;
      stopBtn.textContent = "■ Stop";
    }
  });
}

let tickId = null;
async function init() {
  await chrome.runtime.sendMessage({ type: "SYNC_NOW" }).catch(() => {});
  await render();

  if (tickId) clearInterval(tickId);
  tickId = setInterval(async () => {
    const { activeTimer } = await chrome.storage.local.get({ activeTimer: null });
    const clock = document.getElementById("timer-clock");
    if (activeTimer && clock) {
      clock.textContent = formatHms(activeTimer.startedAt);
    } else if (!activeTimer && clock) {
      render();
    }
  }, 1000);
}

init();
