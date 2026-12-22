// 우리집 가계부 서비스 워커: 설치 가능(PWA) + 웹 푸시 수신
const SHELL_CACHE = "budget-shell-v2";
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((c) => c.add(new Request(OFFLINE_URL, { cache: "reload" })))
      // 오프라인 화면을 못 받아도 설치는 끝낸다. 설치가 실패하면 푸시를 켤 수 없다
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// 화면 요청은 항상 네트워크에서 받는다 (가계부 데이터를 기기에 캐시하지 않음). 실패하면 오프라인 안내
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.mode !== "navigate") return;
  event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
});

// 서버(app/api) 푸시 페이로드: { title, body, url, tag? }
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration
      .showNotification(data.title || "우리집 가계부", {
        body: data.body || "",
        icon: "/icon/192",
        badge: "/icon/192",
        data: { url: data.url || "/" },
        ...(data.tag ? { tag: data.tag } : {}),
      })
      // 열려 있는 알림 설정 화면에 도착을 알린다 (시험 알림 확인용)
      .then(() => self.clients.matchAll({ type: "window", includeUncontrolled: true }))
      .then((wins) => wins.forEach((w) => w.postMessage({ type: "push-received", id: data.id }))),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if ("focus" in w) {
          w.navigate(url);
          return w.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
