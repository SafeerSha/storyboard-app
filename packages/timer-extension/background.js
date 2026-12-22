const DEFAULT_BASE_URL = "http://localhost:3000";
const ALARM_NAME = "reqly-timer-sync";

async function getBaseUrl() {
  const { baseUrl } = await chrome.storage.local.get({ baseUrl: DEFAULT_BASE_URL });
  return String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
}

function formatBadge(startedAt) {
  const secs = Math.max(0, Math.floor((Date.now() - Date.parse(startedAt)) / 1000));
  const mins = Math.floor(secs / 60);
  if (mins >= 60) return `${Math.floor(mins / 60)}h`;
  if (mins >= 1) return `${mins}m`;
  return `${secs}s`;
}

async function syncTimerState() {
  const baseUrl = await getBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/tasks/timer/active`, {
      credentials: "include",
      cache: "no-store",
    });
    if (!res.ok) {
      await chrome.action.setBadgeText({ text: "" });
      await chrome.storage.local.set({ activeTimer: null });
      return;
    }

    const data = await res.json();
    const activeTimer = data?.activeTimer ?? null;
    await chrome.storage.local.set({ activeTimer });

    if (!activeTimer) {
      await chrome.action.setBadgeText({ text: "" });
      const { floatingWindowId } = await chrome.storage.session.get({ floatingWindowId: null });
      if (floatingWindowId) {
        chrome.windows.remove(floatingWindowId).catch(() => {});
        await chrome.storage.session.set({ floatingWindowId: null });
      }
      return;
    }

    await chrome.action.setBadgeBackgroundColor({ color: "#CCA038" });
    await chrome.action.setBadgeText({ text: formatBadge(activeTimer.startedAt) });

    // Auto-open compact floating popup window if not already open or dismissed for this timer
    const { floatingWindowId, dismissedTimerId } = await chrome.storage.session.get({
      floatingWindowId: null,
      dismissedTimerId: null,
    });

    if (dismissedTimerId === activeTimer.id) return;

    if (floatingWindowId) {
      try {
        await chrome.windows.get(floatingWindowId);
        return; // Already open
      } catch {
        await chrome.storage.session.set({ floatingWindowId: null });
      }
    }

    const win = await chrome.windows.create({
      url: chrome.runtime.getURL("widget.html?floating=1"),
      type: "popup",
      width: 330,
      height: 135,
      focused: false,
    });
    if (win?.id) {
      await chrome.storage.session.set({ floatingWindowId: win.id });
    }
  } catch {
    // Ignore transient offline/localhost-stopped errors
  }
}

chrome.windows.onRemoved.addListener(async (windowId) => {
  const { floatingWindowId } = await chrome.storage.session.get({ floatingWindowId: null });
  if (floatingWindowId === windowId) {
    const { activeTimer } = await chrome.storage.local.get({ activeTimer: null });
    await chrome.storage.session.set({
      floatingWindowId: null,
      dismissedTimerId: activeTimer?.id ?? null,
    });
  }
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.25 });
  syncTimerState();
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.25 });
  syncTimerState();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    syncTimerState();
  }
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (
    changeInfo.status === "complete" &&
    tab.url &&
    (tab.url.startsWith("http://localhost:3000") ||
      tab.url.startsWith("https://reqly.xmiravo.com"))
  ) {
    syncTimerState();
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "SYNC_NOW") {
    syncTimerState().then(() => sendResponse({ ok: true }));
    return true;
  }
});
