"use client";

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray.buffer;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration("/sw.js");
  if (!registration) return null;
  return registration.pushManager.getSubscription();
}

export async function subscribeToWebPush(): Promise<
  { ok: true } | { ok: false; reason: string }
> {
  if (!isWebPushSupported()) {
    return { ok: false, reason: "Push notifications are not supported in this browser." };
  }

  const keyRes = await fetch("/api/push/public-key", {
    headers: { "x-skip-loader": "1" },
  });
  if (!keyRes.ok) {
    return { ok: false, reason: "Unable to load push configuration." };
  }
  const keyData = await keyRes.json().catch(() => ({}));
  if (!keyData?.enabled || !keyData?.publicKey) {
    return { ok: false, reason: "Push notifications are not configured on the server yet." };
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return {
      ok: false,
      reason:
        permission === "denied"
          ? "Notifications are blocked in your browser settings."
          : "Notification permission was dismissed.",
    };
  }

  let subscription: PushSubscription;
  try {
    const registration = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;

    const existing = await registration.pushManager.getSubscription();
    subscription =
      existing ||
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      }));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (/push service error|AbortError|registration failed/i.test(msg)) {
      return {
        ok: false,
        reason:
          "Push service blocked. In Brave, enable 'Use Google services for push messaging' at brave://settings/privacy and retry.",
      };
    }
    return {
      ok: false,
      reason: msg || "Could not register push notifications in this browser.",
    };
  }

  const json = subscription.toJSON();
  const res = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-skip-loader": "1" },
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: {
        p256dh: json.keys?.p256dh ?? "",
        auth: json.keys?.auth ?? "",
      },
      userAgent: navigator.userAgent.slice(0, 512),
    }),
  });

  if (!res.ok) {
    return { ok: false, reason: "Failed to save push subscription." };
  }
  return { ok: true };
}

export async function unsubscribeFromWebPush(): Promise<void> {
  try {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem("reqly:push-prompt-dismissed");
      window.sessionStorage.removeItem("reqly:push-prompt-next-at");
    }
  } catch {
    // Ignore storage errors
  }
  if (!isWebPushSupported()) return;
  try {
    const subscription = await getCurrentPushSubscription();
    if (!subscription) return;
    await fetch("/api/push/unsubscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json", "x-skip-loader": "1" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    }).catch(() => {});
    await subscription.unsubscribe().catch(() => {});
  } catch {
    // Best-effort cleanup
  }
}
