// Network utility module: detect whether the app is offline, whether the
// backend is reachable, and determine a human-friendly network quality label.
export const NETWORK_PROBE_URLS = [
  "https://www.gstatic.com/generate_204",
  "https://cloudflare.com/cdn-cgi/trace",
];

export function getQualityLabel(latency) {
  if (latency < 200) return "excellent";
  if (latency < 400) return "good";
  if (latency < 700) return "fair";
  return "weak";
}

async function fetchWithTimeout(fetchImpl, url, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    await fetchImpl(url, {
      method: "GET",
      mode: "no-cors",
      cache: "no-store",
      signal: controller.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function checkBackend(apiClient, timeoutMs) {
  if (!apiClient?.get) return false;

  try {
    await apiClient.get("/health", { timeout: timeoutMs });
    return true;
  } catch {
    return false;
  }
}

async function checkInternet(fetchImpl, probeUrls, timeoutMs) {
  if (!fetchImpl || probeUrls.length === 0) return false;

  const results = await Promise.allSettled(
    probeUrls.map((url) => fetchWithTimeout(fetchImpl, url, timeoutMs)),
  );

  return results.some(
    (result) => result.status === "fulfilled" && result.value,
  );
}

export async function getNetworkStatus({
  apiClient,
  fetchImpl = globalThis.fetch?.bind(globalThis),
  navigatorLike = globalThis.navigator,
  now = Date.now,
  probeUrls = NETWORK_PROBE_URLS,
  timeoutMs = 4000,
  requireBackend = false,
  internetOnly = false,
} = {}) {
  if (navigatorLike && "onLine" in navigatorLike && !navigatorLike.onLine) {
    return {
      isOnline: false,
      backendReachable: false,
      internetReachable: false,
      quality: "offline",
      latency: null,
    };
  }

  const startedAt = now();
  const [backendReachable, internetReachable] = requireBackend
    ? [await checkBackend(apiClient, timeoutMs), false]
    : await Promise.all([
        checkBackend(apiClient, timeoutMs),
        checkInternet(fetchImpl, probeUrls, timeoutMs),
      ]);

  const isOnline = internetOnly
    ? internetReachable || (!fetchImpl && navigatorLike?.onLine === true)
    : requireBackend
      ? backendReachable
      : internetReachable ||
        backendReachable ||
        (!apiClient?.get && !fetchImpl && navigatorLike?.onLine === true);

  if (!isOnline) {
    return {
      isOnline: false,
      backendReachable,
      internetReachable,
      quality: "offline",
      latency: null,
    };
  }

  const latency = Math.max(0, now() - startedAt);

  return {
    isOnline: true,
    backendReachable,
    internetReachable,
    quality: getQualityLabel(latency),
    latency,
  };
}
