/**
 * Cloudflare Worker entry for PleyApp (pleyapp.artheid.workers.dev / custom domains).
 * - Injects public Firebase web config on /js/firebase-config.js
 * - Server-side renders catalog, app details, JSON-LD, /robots.txt, and /sitemap.xml
 * - Blocks search engines and AI crawlers from /dash/admin/ and admin scripts
 */
const DEFAULT_TITLE = "PleyApp \u2013 Android Apps & Tools Directory";
const DEFAULT_DESC = "Explore Android apps, emergency directories, utilities, and streaming tools by Artheid Studio in the PleyApp directory.";
const ADMIN_PATH_RE = /^\/dash(?:\/|$)|^\/admin(?:\/|$)|^\/js\/admin\.js$|^\/css\/admin\.css$/i;
const ADMIN_PAGE_RE = /^\/dash\/admin\/?$|^\/dash(?:\/|$)|^\/admin\/?$/i;
const BOT_AI_UA_RE = /\b(?:[a-z0-9_-]*bot|crawler|spider|slurp|chatgpt-user|oai-searchbot|claude-web|anthropic-ai|google-extended|applebot-extended|meta-externalagent|cohere-ai|facebookexternalhit|facebot|adsbot-google|mediapartners-google|ia_archiver|diffbot|omgili)\b/i;

function cleanEnv(v) {
  return String(v || "").trim().replace(/^(['"])(.*)\1$/, "$2").trim();
}

function escHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

function safeJsonLd(data) {
  const serialized = JSON.stringify(data).replace(/</g, "\\u003c");
  return `<script type="application/ld+json">${serialized}</script>`;
}

function safeHref(url) {
  const s = String(url || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith("/")) return s;
  return "";
}

function absUrl(origin, relOrAbs) {
  const safe = safeHref(relOrAbs);
  if (!safe) return `${origin}/data/pleyapp-logo.jpg`;
  if (/^https?:\/\//i.test(safe)) return safe;
  return `${origin}${safe}`;
}

function buildRobotsTxt(origin) {
  const aiAgents = [
    "GPTBot",
    "ChatGPT-User",
    "OAI-SearchBot",
    "Google-Extended",
    "ClaudeBot",
    "anthropic-ai",
    "PerplexityBot",
    "CCBot",
    "Bytespider",
    "Applebot-Extended",
    "Meta-ExternalAgent",
    "cohere-ai"
  ];
  const aiBlocks = aiAgents.map((ua) => (
    `User-agent: ${ua}\nDisallow: /dash/\nDisallow: /admin/\nDisallow: /js/admin.js\nDisallow: /account/`
  )).join("\n\n");

  return (
`User-agent: *
Allow: /
Disallow: /account/
Disallow: /dash/
Disallow: /admin/
Disallow: /js/admin.js

User-agent: Googlebot
Allow: /
Disallow: /account/
Disallow: /dash/
Disallow: /admin/
Disallow: /js/admin.js

${aiBlocks}

User-agent: Mediapartners-Google
Allow: /
Disallow: /dash/
Disallow: /admin/

User-agent: AdsBot-Google
Allow: /
Disallow: /dash/
Disallow: /admin/

Sitemap: ${origin}/sitemap.xml
`
  );
}

function mergeCatalog(baseApps, remoteObj) {
  const map = new Map();
  for (const app of Array.isArray(baseApps) ? baseApps : []) {
    if (app && app.id) map.set(app.id, app);
  }
  if (remoteObj && typeof remoteObj === "object") {
    for (const id of Object.keys(remoteObj)) {
      const row = remoteObj[id];
      if (!row || typeof row !== "object") continue;
      if (row.deleted === true || row.published === false) {
        map.delete(id);
        continue;
      }
      map.set(id, Object.assign({}, map.get(id) || {}, row, { id }));
    }
  }
  return Array.from(map.values());
}

async function loadCatalogApps(env, origin) {
  let baseApps = [];
  try {
    const assetRes = await env.ASSETS.fetch(new Request(new URL("/data/apps.json", origin)));
    if (assetRes.ok) {
      const parsed = await assetRes.json();
      if (Array.isArray(parsed)) baseApps = parsed;
    }
  } catch (_err) {
    baseApps = [];
  }

  const dbUrl = cleanEnv(env.FIREBASE_DATABASE_URL).replace(/\/+$/, "");
  if (!dbUrl) return baseApps;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 1200);
  try {
    const remoteRes = await fetch(`${dbUrl}/catalog/apps.json`, {
      signal: ctrl.signal,
      cf: { cacheTtl: 30, cacheEverything: true }
    });
    if (remoteRes.ok) {
      const remoteObj = await remoteRes.json();
      return mergeCatalog(baseApps, remoteObj);
    }
  } catch (_err) {
    // Keep static catalog when RTDB is unreachable or times out.
  } finally {
    clearTimeout(timer);
  }
  return baseApps;
}

function findApp(apps, slugOrId, wantGame) {
  for (const item of apps) {
    const isGame = String(item.type || "app").toLowerCase() === "game";
    if ((item.slug || item.id) === slugOrId && isGame === wantGame) {
      return item;
    }
  }
  return null;
}

function buildSsrPayload(pathname, origin, apps) {
  const reqPath = pathname === "/" || pathname === "/index.html"
    ? "/"
    : (pathname.endsWith("/") ? pathname : `${pathname}/`);
  const canonicalUrl = `${origin}${reqPath}`;
  const defaultImg = `${origin}/data/pleyapp-logo.jpg`;

  if (ADMIN_PAGE_RE.test(pathname)) {
    return {
      status: 200,
      noStore: true,
      isAdmin: true,
      title: "Studio Admin - PleyApp",
      description: DEFAULT_DESC,
      robots: "noindex, nofollow, noarchive, nosnippet",
      canonical: canonicalUrl,
      ogType: "website",
      image: defaultImg,
      jsonLd: "",
      mainHtml: ""
    };
  }

  if (/^\/account(?:\/(?:login|signup|reset|settings|reviews))?\/?$/i.test(pathname)) {
    return {
      status: 200,
      noStore: true,
      title: "Account - PleyApp",
      description: DEFAULT_DESC,
      robots: "noindex, nofollow",
      canonical: canonicalUrl,
      ogType: "website",
      image: defaultImg,
      jsonLd: "",
      mainHtml: ""
    };
  }

  const appMatch = pathname.match(/^\/(apps|games)\/([^/]+)\/?(reviews\/?)?$/i);
  if (appMatch) {
    let slug = appMatch[2];
    try { slug = decodeURIComponent(slug); } catch (_e) {}
    const wantGame = appMatch[1].toLowerCase() === "games";
    const isReviews = !!appMatch[3];
    const item = findApp(apps, slug, wantGame);
    if (!item) {
      return {
        status: 404,
        title: "App Not Found - PleyApp",
        description: "The requested application could not be found on PleyApp.",
        robots: "noindex, nofollow",
        canonical: canonicalUrl,
        ogType: "website",
        image: defaultImg,
        jsonLd: "",
        mainHtml: `<section class="empty"><h1>App not found</h1><p>This app may have been removed or moved.</p><p><a href="/" data-action="go-home">Browse all apps on PleyApp</a></p></section>`
      };
    }

    const appUrl = `${origin}/${wantGame ? "games" : "apps"}/${encodeURIComponent(item.slug || item.id)}/`;
    const iconAbs = absUrl(origin, item.iconUrl);
    const title = isReviews
      ? `${item.name} Reviews & Ratings - PleyApp`
      : `${item.name}${item.version ? ` (${item.version})` : ""} - PleyApp`;
    const desc = (item.shortDescription || item.description || `Download ${item.name} by ${item.developer || "Artheid Studio"} on PleyApp.`).slice(0, 155);
    const downloadAbs = safeHref(item.downloadUrl);

    const schema = {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      "name": item.name,
      "operatingSystem": item.android ? `Android ${item.android}` : "ANDROID",
      "applicationCategory": item.category || "UtilitiesApplication",
      "softwareVersion": item.version || "1.0",
      "fileSize": item.size || undefined,
      "dateModified": item.updated || undefined,
      "description": item.description || item.shortDescription || "",
      "url": appUrl,
      "image": iconAbs,
      "downloadUrl": downloadAbs || undefined,
      "author": {
        "@type": "Organization",
        "name": item.developer || "Artheid Studio"
      },
      "offers": {
        "@type": "Offer",
        "price": "0",
        "priceCurrency": "USD"
      }
    };

    const mainHtml = `<article class="pv" style="padding:20px 0">
      <h1>${escHtml(item.name)}${isReviews ? " \u2013 Ratings &amp; Reviews" : ""}</h1>
      <p><b>${escHtml(item.developer || "Artheid Studio")}</b> &middot; ${escHtml(item.category || "App")}${item.version ? ` &middot; ${escHtml(item.version)}` : ""}${item.size ? ` &middot; ${escHtml(item.size)}` : ""}</p>
      <p>${escHtml(item.description || item.shortDescription || "")}</p>
      ${item.whatsNew ? `<h2>What's new</h2><p>${escHtml(item.whatsNew)}</p>` : ""}
      <p><a href="/" data-action="go-home">Browse all apps on PleyApp</a> &middot; <a href="/apps/${encodeURIComponent(item.slug || item.id)}/reviews/">Reviews</a></p>
    </article>`;

    return {
      status: 200,
      title,
      description: desc,
      robots: "index, follow, max-image-preview:large",
      canonical: isReviews ? `${appUrl}reviews/` : appUrl,
      ogType: "article",
      image: iconAbs,
      jsonLd: safeJsonLd(schema),
      mainHtml
    };
  }

  if (reqPath === "/") {
    const schema = [
      {
        "@context": "https://schema.org",
        "@type": "WebSite",
        "name": "PleyApp",
        "url": `${origin}/`,
        "description": DEFAULT_DESC,
        "publisher": {
          "@type": "Organization",
          "name": "Artheid Studio",
          "logo": { "@type": "ImageObject", "url": defaultImg }
        }
      },
      {
        "@context": "https://schema.org",
        "@type": "ItemList",
        "name": "PleyApp Android Apps Directory",
        "itemListElement": apps.map((a, idx) => ({
          "@type": "ListItem",
          "position": idx + 1,
          "url": `${origin}/${String(a.type || "app").toLowerCase() === "game" ? "games" : "apps"}/${encodeURIComponent(a.slug || a.id)}/`,
          "name": a.name
        }))
      }
    ];

    const listHtml = apps.map((a) => {
      const href = `/${String(a.type || "app").toLowerCase() === "game" ? "games" : "apps"}/${encodeURIComponent(a.slug || a.id)}/`;
      return `<article class="app-row" data-action="open-app" data-id="${escHtml(a.id)}">
        <div class="app-row__text">
          <b><a href="${escHtml(href)}" style="color:inherit;text-decoration:none">${escHtml(a.name)}</a></b>
          <small>${escHtml(a.developer || "Artheid Studio")} &middot; ${escHtml(a.category || "App")}${a.size ? ` &middot; ${escHtml(a.size)}` : ""}</small>
          <p style="margin:4px 0 0;font-size:13px;color:var(--muted)">${escHtml(a.shortDescription || a.description || "")}</p>
        </div>
      </article>`;
    }).join("");

    const mainHtml = `<section style="padding-top:16px">
      <div class="section"><h1 style="font-size:22px;font-weight:700">PleyApp &ndash; Android Apps &amp; Tools Directory</h1></div>
      <p style="color:var(--muted);font-size:14px;margin-bottom:16px">${escHtml(DEFAULT_DESC)}</p>
      <div class="app-list">${listHtml}</div>
    </section>`;

    return {
      status: 200,
      title: DEFAULT_TITLE,
      description: DEFAULT_DESC,
      robots: "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1",
      canonical: `${origin}/`,
      ogType: "website",
      image: defaultImg,
      jsonLd: safeJsonLd(schema),
      mainHtml
    };
  }

  if (reqPath === "/about/") {
    const schema = {
      "@context": "https://schema.org",
      "@type": "AboutPage",
      "name": "About PleyApp",
      "url": canonicalUrl,
      "description": "About PleyApp by Artheid Studio \u2014 Android app discovery, details, reviews, and direct APK releases."
    };
    return {
      status: 200,
      title: "About PleyApp - Artheid Studio",
      description: schema.description,
      robots: "index, follow",
      canonical: canonicalUrl,
      ogType: "website",
      image: defaultImg,
      jsonLd: safeJsonLd(schema),
      mainHtml: `<article class="ac-legal" style="padding:24px 0"><h1>About PleyApp</h1><p>PleyApp is an app and games directory developed by Artheid Studio. Discover Android apps, inspect metadata and screenshots, compare ratings, read user reviews, and save favorites.</p><h2>Developer &amp; Support</h2><p><a href="https://support.artheid.workers.dev/" target="_blank" rel="noopener noreferrer">Support Portal</a> &middot; <a href="mailto:artheidstudio@gmail.com">artheidstudio@gmail.com</a></p><h2>Social Media</h2><p><a href="https://www.youtube.com/@ArtheidStudio" target="_blank" rel="noopener noreferrer">YouTube</a> &middot; <a href="https://t.me/artheidstudio" target="_blank" rel="noopener noreferrer">Telegram</a> &middot; <a href="https://tiktok.com/@artheidstudio" target="_blank" rel="noopener noreferrer">TikTok</a></p></article>`
    };
  }

  if (reqPath === "/privacy/") {
    const schema = {
      "@context": "https://schema.org",
      "@type": "WebPage",
      "name": "Privacy Policy - PleyApp",
      "url": canonicalUrl
    };
    return {
      status: 200,
      title: "Privacy Policy - PleyApp",
      description: "Read the PleyApp Privacy Policy operated by Artheid Studio, including account handling, usage data, and advertising disclosures.",
      robots: "index, follow",
      canonical: canonicalUrl,
      ogType: "website",
      image: defaultImg,
      jsonLd: safeJsonLd(schema),
      mainHtml: `<article class="ac-legal" style="padding:24px 0"><h1>Privacy Policy</h1><p>Last updated: 26 November 2026. PleyApp is an app and games discovery platform operated by Artheid Studio.</p><h2>Information You Provide</h2><p>When signing in, Firebase Authentication processes your email address, display name, and profile photo. Saved apps and reviews are linked to your account.</p><h2>Usage &amp; Advertising</h2><p>PleyApp counts public app views and download selections. Third-party ad partners such as Google AdSense may use cookies to display relevant advertisements.</p><h2>Contact</h2><p>Privacy inquiries: <a href="mailto:artheidstudio@gmail.com">artheidstudio@gmail.com</a></p></article>`
    };
  }

  if (reqPath === "/data-safety/") {
    const schema = {
      "@context": "https://schema.org",
      "@type": "WebPage",
      "name": "Data Safety - PleyApp",
      "url": canonicalUrl
    };
    return {
      status: 200,
      title: "Data Safety - PleyApp",
      description: "Learn what data PleyApp collects, how saved apps and reviews are stored, and your privacy controls.",
      robots: "index, follow",
      canonical: canonicalUrl,
      ogType: "website",
      image: defaultImg,
      jsonLd: safeJsonLd(schema),
      mainHtml: `<article class="ac-legal" style="padding:24px 0"><h1>Data Safety</h1><p>PleyApp collects minimal data needed to power app discovery, user accounts, saved apps, and ratings &amp; reviews. You may browse as a guest or delete your account at any time from your Profile.</p></article>`
    };
  }

  return {
    status: 404,
    title: "Page Not Found - PleyApp",
    description: "The requested page could not be found on PleyApp.",
    robots: "noindex, nofollow",
    canonical: canonicalUrl,
    ogType: "website",
    image: defaultImg,
    jsonLd: "",
    mainHtml: `<section class="empty"><h1>Page not found</h1><p>The page you requested does not exist.</p><p><a href="/" data-action="go-home">Go back to PleyApp</a></p></section>`
  };
}

function injectHtml(template, payload) {
  return template
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escHtml(payload.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/i, `<meta name="description" content="${escHtml(payload.description)}">`)
    .replace(/<meta name="robots" content="[^"]*">/i, `<meta name="robots" content="${escHtml(payload.robots)}">`)
    .replace(/<meta property="og:type" content="[^"]*">/i, `<meta property="og:type" content="${escHtml(payload.ogType)}">`)
    .replace(/<meta property="og:title" content="[^"]*">/i, `<meta property="og:title" content="${escHtml(payload.title)}">`)
    .replace(/<meta property="og:description" content="[^"]*">/i, `<meta property="og:description" content="${escHtml(payload.description)}">`)
    .replace(/<meta property="og:image" content="[^"]*">/i, `<meta property="og:image" content="${escHtml(payload.image)}">`)
    .replace(/<meta name="twitter:title" content="[^"]*">/i, `<meta name="twitter:title" content="${escHtml(payload.title)}">`)
    .replace(/<meta name="twitter:description" content="[^"]*">/i, `<meta name="twitter:description" content="${escHtml(payload.description)}">`)
    .replace(/<meta name="twitter:image" content="[^"]*">/i, `<meta name="twitter:image" content="${escHtml(payload.image)}">`)
    .replace(/<link rel="canonical" href="[^"]*">/i, `<link rel="canonical" href="${escHtml(payload.canonical)}">`)
    .replace("<!--SSR_JSONLD-->", payload.jsonLd)
    .replace("<!--SSR_MAIN-->", payload.mainHtml);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const ua = request.headers.get("User-Agent") || "";

    // Strictly block search engines and AI crawlers from Admin routes and scripts.
    if (ADMIN_PATH_RE.test(url.pathname) && BOT_AI_UA_RE.test(ua)) {
      return new Response("Access denied", {
        status: 403,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet",
          "Cache-Control": "no-store, no-cache, must-revalidate, private",
          "X-Content-Type-Options": "nosniff"
        }
      });
    }

    if (url.pathname === "/robots.txt") {
      return new Response(buildRobotsTxt(url.origin), {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
          "X-Content-Type-Options": "nosniff"
        }
      });
    }

    if (url.pathname === "/sitemap.xml") {
      const apps = await loadCatalogApps(env, url.origin);
      const staticUrls = [
        { loc: `${url.origin}/`, changefreq: "daily", priority: "1.0" },
        { loc: `${url.origin}/about/`, changefreq: "monthly", priority: "0.6" },
        { loc: `${url.origin}/privacy/`, changefreq: "monthly", priority: "0.5" },
        { loc: `${url.origin}/data-safety/`, changefreq: "monthly", priority: "0.5" }
      ];
      const appUrls = apps.map((item) => {
        const section = String(item.type || "app").toLowerCase() === "game" ? "games" : "apps";
        return {
          loc: `${url.origin}/${section}/${encodeURIComponent(item.slug || item.id)}/`,
          lastmod: item.updated || undefined,
          changefreq: "weekly",
          priority: "0.9"
        };
      });
      const body = [...staticUrls, ...appUrls].map((u) => (
        `  <url>\n    <loc>${escHtml(u.loc)}</loc>${u.lastmod ? `\n    <lastmod>${escHtml(u.lastmod)}</lastmod>` : ""}\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
      )).join("\n");

      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`,
        {
          status: 200,
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=1800",
            "X-Content-Type-Options": "nosniff"
          }
        }
      );
    }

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

    // Serve static files directly (except / and /index.html which receive SSR catalog HTML).
    const isHtmlRoute = (request.method === "GET" || request.method === "HEAD") &&
      (url.pathname === "/" || url.pathname === "/index.html" || !/\.[a-z0-9]+$/i.test(url.pathname));

    if (!isHtmlRoute) {
      return env.ASSETS.fetch(request);
    }

    const templateRes = await env.ASSETS.fetch(new Request(new URL("/index.html", url.origin)));
    if (!templateRes.ok) {
      return env.ASSETS.fetch(request);
    }

    const template = await templateRes.text();
    const isProtectedOrAccount = ADMIN_PAGE_RE.test(url.pathname) || /^\/account(?:\/|$)/i.test(url.pathname);
    const apps = isProtectedOrAccount ? [] : await loadCatalogApps(env, url.origin);
    const payload = buildSsrPayload(url.pathname, url.origin, apps);
    const html = injectHtml(template, payload);

    const headers = new Headers({
      "Content-Type": "text/html; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin"
    });
    if (payload.isAdmin) {
      headers.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
      headers.set("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet");
    } else if (payload.noStore) {
      headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
      headers.set("X-Robots-Tag", "noindex, nofollow");
    } else {
      headers.set("Cache-Control", "public, max-age=120");
    }

    return new Response(request.method === "HEAD" ? null : html, {
      status: payload.status,
      headers
    });
  }
};
