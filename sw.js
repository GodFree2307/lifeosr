const CACHE_NAME = "lifeos-cache-v20";
const NETWORK_TIMEOUT_MS = 3500;
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./config.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png",
  "./icons/apple-touch-icon.png",
  "./js/constants.js",
  "./js/utils.js",
  "./js/csv.js",
  "./js/charts.js",
  "./js/state.js",
  "./js/selectors.js",
  "./js/ui.js",
  "./js/sync.js",
  "./js/pages/dashboard.js",
  "./js/pages/finance.js",
  "./js/pages/habits.js",
  "./js/pages/workouts.js",
  "./js/pages/sleep.js",
  "./js/pages/insights.js",
  "./js/actions/financeMetaActions.js",
  "./js/actions/financeAccountActions.js",
  "./js/actions/financeTxActions.js",
  "./js/actions/financePlanActions.js",
  "./js/actions/habitsActions.js",
  "./js/actions/workoutsActions.js",
  "./js/actions/sleepActions.js",
  "./js/actions/settingsActions.js",
  "./js/actions/searchActions.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Не кэшируем запросы к Firebase, Google API и API курсов валют
  if (
    url.hostname.includes("firebase") ||
    url.hostname.includes("googleapis.com") ||
    url.hostname.includes("gstatic.com") ||
    url.hostname.includes("er-api.com")
  ) {
    return;
  }

  // Сеть с таймаутом 3.5с (защита от «lie-fi»): если кэш есть, отдаём его при долгом ответе сети
  if (req.mode === "navigate" || url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const netPromise = fetch(req).then((res) => {
        if (res && res.status === 200) {
          cache.put(req, res.clone());
        }
        return res;
      });

      const cached = await cache.match(req);
      if (cached) {
        event.waitUntil(netPromise.catch(() => {}));
        let timerId;
        const timeoutPromise = new Promise((resolve) => {
          timerId = setTimeout(() => resolve(cached), NETWORK_TIMEOUT_MS);
        });
        const winner = await Promise.race([
          netPromise.then(
            (res) => { clearTimeout(timerId); return res; },
            () => { clearTimeout(timerId); return cached; }
          ),
          timeoutPromise
        ]);
        return winner || cached;
      }

      try {
        return await netPromise;
      } catch {
        return (await cache.match("./index.html")) || Response.error();
      }
    })());
  }
});
