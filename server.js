const express = require("express");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

function loadDotEnv() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;
  try {
    const raw = fs.readFileSync(envPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env) || process.env[key] === "") {
        process.env[key] = val;
      }
    }
  } catch (err) {
    console.warn("Could not read .env file:", err.message);
  }
}

loadDotEnv();

const app = express();
app.set("trust proxy", 1);

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");
const INDEX_HTML = path.join(PUBLIC_DIR, "index.html");
const APPS_JS = path.join(PUBLIC_DIR, "data", "apps.js");

let cachedAppsMtime = 0;
let cachedApps = [];
const ADMIN_PATH_RE = /^\/dash(?:\/|$)|^\/admin(?:\/|$)|^\/js\/admin\.js$|^\/css\/admin\.css$/i;
const ADMIN_PAGE_RE = /^\/dash\/admin\/?$|^\/dash(?:\/|$)|^\/admin\/?$/i;
const BOT_AI_UA_RE = /\b(?:[a-z0-9_-]*bot|crawler|spider|slurp|chatgpt-user|oai-searchbot|claude-web|anthropic-ai|google-extended|applebot-extended|meta-externalagent|cohere-ai|facebookexternalhit|facebot|adsbot-google|mediapartners-google|ia_archiver|diffbot|omgili)\b/i;

function mergeCatalog(baseApps, remoteObj) {
  const map = new Map();
  for (const item of Array.isArray(baseApps) ? baseApps : []) {
    if (item && item.id) map.set(item.id, item);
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

let remoteCatalogCache = { at: 0, data: null };
async function loadLiveCatalogApps() {
  const baseApps = loadCatalogApps();
  const dbUrl = String(process.env.FIREBASE_DATABASE_URL || "").trim().replace(/^(['"])(.*)\1$/, "$2").replace(/\/+$/, "");
  if (!dbUrl || typeof fetch !== "function") return baseApps;
  const now = Date.now();
  if (now - remoteCatalogCache.at < 30000 && remoteCatalogCache.data) {
    return mergeCatalog(baseApps, remoteCatalogCache.data);
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 1200);
  try {
    const res = await fetch(`${dbUrl}/catalog/apps.json`, { signal: ctrl.signal });
    if (res.ok) {
      const json = await res.json();
      remoteCatalogCache = { at: now, data: json };
      return mergeCatalog(baseApps, json);
    }
  } catch (_err) {
    // Fall back silently to static catalog when offline or unreachable.
  } finally {
    clearTimeout(timer);
  }
  return remoteCatalogCache.data ? mergeCatalog(baseApps, remoteCatalogCache.data) : baseApps;
}

function loadCatalogApps() {
  try {
    const stat = fs.statSync(APPS_JS);
    if (stat.mtimeMs !== cachedAppsMtime) {
      const code = fs.readFileSync(APPS_JS, "utf8");
      const sandbox = { window: {} };
      vm.runInNewContext(code, sandbox, { timeout: 1000 });
      cachedApps = Array.isArray(sandbox.window.PLEY_APPS) ? sandbox.window.PLEY_APPS : [];
      cachedAppsMtime = stat.mtimeMs;
    }
  } catch (err) {
    console.warn("Could not parse catalog apps.js:", err.message);
  }
  return cachedApps;
}

let cachedTemplateMtime = 0;
let cachedTemplate = "";
function loadIndexTemplate() {
  const stat = fs.statSync(INDEX_HTML);
  if (stat.mtimeMs !== cachedTemplateMtime) {
    cachedTemplate = fs.readFileSync(INDEX_HTML, "utf8");
    cachedTemplateMtime = stat.mtimeMs;
  }
  return cachedTemplate;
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

function originOf(req) {
  if (process.env.SITE_URL) {
    let raw = String(process.env.SITE_URL).trim().replace(/^(['"])(.*)\1$/, "$2").replace(/\/+$/, "");
    if (raw && !/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
    return raw;
  }
  const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
  const host = String(req.headers["x-forwarded-host"] || req.get("host") || `localhost:${PORT}`).split(",")[0].trim();
  return `${proto}://${host}`;
}

function safeHref(url) {
  const s = String(url || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s) || s.startsWith("/")) return s;
  return "";
}

function absUrl(origin, relOrAbs) {
  const safe = safeHref(relOrAbs);
  if (!safe) return `${origin}/data/pleyapp-logo.jpg`;
  if (/^https?:\/\//i.test(safe)) return safe;
  return `${origin}${safe}`;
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

function buildSsrPayload(req, apps) {
  const origin = originOf(req);
  const reqPath = req.path === "/" || req.path === "/index.html" ? "/" : (req.path.endsWith("/") ? req.path : `${req.path}/`);
  const canonicalUrl = `${origin}${reqPath}`;
  const defaultTitle = "PleyApp \u2013 Android Apps & Tools Directory";
  const defaultDesc = "Explore Android apps, emergency directories, utilities, and streaming tools by Artheid Studio in the PleyApp directory.";
  const defaultImg = `${origin}/data/pleyapp-logo.jpg`;

  const appMatch = req.path.match(/^\/(apps|games)\/([^/]+)\/?(reviews\/?)?$/i);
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
      "downloadUrl": item.downloadUrl || undefined,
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
      <h1>${escHtml(item.name)}${isReviews ? " – Ratings &amp; Reviews" : ""}</h1>
      <p><b>${escHtml(item.developer || "Artheid Studio")}</b> · ${escHtml(item.category || "App")}${item.version ? ` · ${escHtml(item.version)}` : ""}${item.size ? ` · ${escHtml(item.size)}` : ""}</p>
      <p>${escHtml(item.description || item.shortDescription || "")}</p>
      ${item.whatsNew ? `<h2>What's new</h2><p>${escHtml(item.whatsNew)}</p>` : ""}
      <p><a href="/" data-action="go-home">Browse all apps on PleyApp</a> · <a href="/apps/${encodeURIComponent(item.slug || item.id)}/reviews/">Reviews</a></p>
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
        "description": defaultDesc,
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
          <small>${escHtml(a.developer || "Artheid Studio")} · ${escHtml(a.category || "App")}${a.size ? ` · ${escHtml(a.size)}` : ""}</small>
          <p style="margin:4px 0 0;font-size:13px;color:var(--muted)">${escHtml(a.shortDescription || a.description || "")}</p>
        </div>
      </article>`;
    }).join("");

    const mainHtml = `<section style="padding-top:16px">
      <div class="section"><h1 style="font-size:22px;font-weight:700">PleyApp – Android Apps &amp; Tools Directory</h1></div>
      <p style="color:var(--muted);font-size:14px;margin-bottom:16px">${escHtml(defaultDesc)}</p>
      <div class="app-list">${listHtml}</div>
    </section>`;

    return {
      status: 200,
      title: defaultTitle,
      description: defaultDesc,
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
      "description": "About PleyApp by Artheid Studio — Android app discovery, details, reviews, and direct APK releases."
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
      mainHtml: `<article class="ac-legal" style="padding:24px 0"><h1>About PleyApp</h1><p>PleyApp is an app and games directory developed by Artheid Studio. Discover Android apps, inspect metadata and screenshots, compare ratings, read user reviews, and save favorites.</p><h2>Developer &amp; Support</h2><p><a href="https://support.artheid.workers.dev/" target="_blank" rel="noopener noreferrer">Support Portal</a> · <a href="mailto:artheidstudio@gmail.com">artheidstudio@gmail.com</a></p><h2>Social Media</h2><p><a href="https://www.youtube.com/@ArtheidStudio" target="_blank" rel="noopener noreferrer">YouTube</a> · <a href="https://t.me/artheidstudio" target="_blank" rel="noopener noreferrer">Telegram</a> · <a href="https://tiktok.com/@artheidstudio" target="_blank" rel="noopener noreferrer">TikTok</a></p></article>`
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

  if (/^\/account(?:\/(?:login|signup|reset|settings|reviews))?\/?$/i.test(req.path) || ADMIN_PAGE_RE.test(req.path)) {
    const isAdminRoute = ADMIN_PAGE_RE.test(req.path);
    return {
      status: 200,
      noStore: true,
      isAdmin: isAdminRoute,
      title: isAdminRoute ? "Studio Admin - PleyApp" : "Account - PleyApp",
      description: defaultDesc,
      robots: isAdminRoute ? "noindex, nofollow, noarchive, nosnippet" : "noindex, nofollow",
      canonical: canonicalUrl,
      ogType: "website",
      image: defaultImg,
      jsonLd: "",
      mainHtml: ""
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

async function renderHtml(req) {
  const isProtected = ADMIN_PAGE_RE.test(req.path) || /^\/account(?:\/|$)/i.test(req.path);
  const apps = isProtected ? [] : await loadLiveCatalogApps();
  const payload = buildSsrPayload(req, apps);
  let html = loadIndexTemplate();
  html = html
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
  return { status: payload.status, noStore: !!payload.noStore, isAdmin: !!payload.isAdmin, html };
}

app.disable("x-powered-by");

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  if (ADMIN_PATH_RE.test(req.path)) {
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet");
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    const ua = req.get("user-agent") || "";
    if (BOT_AI_UA_RE.test(ua)) {
      return res.status(403).type("text/plain").send("Access denied");
    }
  }
  next();
});

app.get("/robots.txt", (req, res) => {
  const origin = originOf(req);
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

  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.send(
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
});

app.get("/sitemap.xml", async (req, res) => {
  const origin = originOf(req);
  const apps = await loadLiveCatalogApps();
  const staticUrls = [
    { loc: `${origin}/`, changefreq: "daily", priority: "1.0" },
    { loc: `${origin}/about/`, changefreq: "monthly", priority: "0.6" },
    { loc: `${origin}/privacy/`, changefreq: "monthly", priority: "0.5" },
    { loc: `${origin}/data-safety/`, changefreq: "monthly", priority: "0.5" }
  ];
  const appUrls = apps.map((item) => {
    const section = String(item.type || "app").toLowerCase() === "game" ? "games" : "apps";
    return {
      loc: `${origin}/${section}/${encodeURIComponent(item.slug || item.id)}/`,
      lastmod: item.updated || undefined,
      changefreq: "weekly",
      priority: "0.9"
    };
  });

  const allUrls = [...staticUrls, ...appUrls];
  const body = allUrls.map((u) => {
    return `  <url>\n    <loc>${escHtml(u.loc)}</loc>${u.lastmod ? `\n    <lastmod>${escHtml(u.lastmod)}</lastmod>` : ""}\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`;
  }).join("\n");

  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
});

app.get("/js/firebase-config.js", (_req, res) => {
  const projectId = process.env.FIREBASE_PROJECT_ID || "";
  const config = {
    apiKey: process.env.FIREBASE_API_KEY || "",
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || (projectId ? `${projectId}.firebaseapp.com` : ""),
    databaseURL: process.env.FIREBASE_DATABASE_URL || "",
    projectId: projectId,
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || "",
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || "",
    appId: process.env.FIREBASE_APP_ID || "",
    vapidKey: process.env.FIREBASE_VAPID_KEY || ""
  };
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.send(
    `(typeof self !== "undefined" ? self : window).__PLEY_FIREBASE_CONFIG__ = ${JSON.stringify(config)};\n`
  );
});

app.get("/index.html", async (req, res, next) => {
  try {
    const { status, html } = await renderHtml(req);
    res.status(status).setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(html);
  } catch (err) {
    next(err);
  }
});

app.use(
  express.static(PUBLIC_DIR, {
    extensions: ["html"],
    index: false
  })
);

app.get("*", async (req, res, next) => {
  if ((req.method !== "GET" && req.method !== "HEAD") || path.extname(req.path)) {
    return next();
  }
  try {
    const { status, noStore, isAdmin, html } = await renderHtml(req);
    if (isAdmin) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
      res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet");
    } else if (noStore) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
    }
    res.status(status).setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(html);
  } catch (err) {
    next(err);
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`PleyApp server listening on http://0.0.0.0:${PORT}`);
});
