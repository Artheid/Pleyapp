/**
 * Cloudflare Worker entry for PleyApp (pleyapp.artheid.workers.dev).
 * Dynamically injects public Firebase web config from Worker Variables/Secrets
 * on /js/firebase-config.js and adds security/no-store headers on /dash/admin/.
 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/js/firebase-config.js") {
      const hasRuntimeEnv = !!(
        env.FIREBASE_API_KEY &&
        env.FIREBASE_DATABASE_URL &&
        env.FIREBASE_PROJECT_ID
      );

      if (hasRuntimeEnv) {
        const config = {
          apiKey: env.FIREBASE_API_KEY || "",
          authDomain: env.FIREBASE_AUTH_DOMAIN || "",
          databaseURL: env.FIREBASE_DATABASE_URL || "",
          projectId: env.FIREBASE_PROJECT_ID || "",
          storageBucket: env.FIREBASE_STORAGE_BUCKET || "",
          messagingSenderId: env.FIREBASE_MESSAGING_SENDER_ID || "",
          appId: env.FIREBASE_APP_ID || "",
          vapidKey: env.FIREBASE_VAPID_KEY || ""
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

      const assetRes = await env.ASSETS.fetch(request);
      const headers = new Headers(assetRes.headers);
      headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
      return new Response(assetRes.body, { status: assetRes.status, headers });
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
