/**
 * Cloudflare Worker entry for PleyApp (pleyapp.artheid.workers.dev).
 * Dynamically injects public Firebase web config from Worker Variables/Secrets
 * on /js/firebase-config.js and adds security/no-store headers on /dash/admin/.
 */
function cleanEnv(v) {
  return String(v || "").trim().replace(/^(['"])(.*)\1$/, "$2").trim();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/js/firebase-config.js") {
      const apiKey = cleanEnv(env.FIREBASE_API_KEY);
      const databaseURL = cleanEnv(env.FIREBASE_DATABASE_URL);
      const projectId = cleanEnv(env.FIREBASE_PROJECT_ID);

      if (apiKey && databaseURL && projectId) {
        const config = {
          apiKey: apiKey,
          authDomain: cleanEnv(env.FIREBASE_AUTH_DOMAIN) || `${projectId}.firebaseapp.com`,
          databaseURL: databaseURL,
          projectId: projectId,
          storageBucket: cleanEnv(env.FIREBASE_STORAGE_BUCKET),
          messagingSenderId: cleanEnv(env.FIREBASE_MESSAGING_SENDER_ID),
          appId: cleanEnv(env.FIREBASE_APP_ID),
          vapidKey: cleanEnv(env.FIREBASE_VAPID_KEY)
        };
        return new Response(
          `(typeof self !== "undefined" ? self : window).__PLEY_FIREBASE_CONFIG__ = ${JSON.stringify(config)};\n`,
          {
            status: 200,
            headers: {
              "Content-Type": "application/javascript; charset=utf-8",
              "Cache-Control": "no-store, no-cache, must-revalidate",
              "X-Content-Type-Options": "nosniff"
            }
          }
        );
      }

      const missing = [
        !apiKey && "FIREBASE_API_KEY",
        !databaseURL && "FIREBASE_DATABASE_URL",
        !projectId && "FIREBASE_PROJECT_ID"
      ].filter(Boolean);

      const assetRes = await env.ASSETS.fetch(request);
      const bodyText = await assetRes.text();
      const headers = new Headers(assetRes.headers);
      headers.set("Content-Type", "application/javascript; charset=utf-8");
      headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
      headers.set("X-Content-Type-Options", "nosniff");
      if (missing.length) {
        headers.set("X-Firebase-Config-Missing", missing.join(", "));
      }
      const isEmptyFallback = bodyText.indexOf("|| {}") !== -1;
      const outBody = isEmptyFallback && missing.length
        ? `/* Missing Cloudflare Worker Runtime Vars: ${missing.join(", ")} */\n` + bodyText
        : bodyText;
      return new Response(outBody, { status: assetRes.status, headers });
    }

    const res = await env.ASSETS.fetch(request);
    if (/^\/dash\/admin\/?$/i.test(url.pathname)) {
      const headers = new Headers(res.headers);
      headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
      headers.set("X-Robots-Tag", "noindex, nofollow");
      headers.set("X-Content-Type-Options", "nosniff");
      return new Response(res.body, { status: res.status, headers });
    }

    return res;
  }
};
