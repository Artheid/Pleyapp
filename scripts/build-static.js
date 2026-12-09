/**
 * Generates public/data/apps.json (for Cloudflare Worker SSR without eval) and
 * optionally writes public/js/firebase-config.js + public/404.html during CI /
 * Cloudflare static builds while keeping local AI Studio builds clean without writing keys to disk.
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const outFile = path.join(root, "public", "js", "firebase-config.js");
const indexFile = path.join(root, "public", "index.html");
const notFoundFile = path.join(root, "public", "404.html");
const appsJsFile = path.join(root, "public", "data", "apps.js");
const appsJsonFile = path.join(root, "public", "data", "apps.json");
const strict = process.argv.includes("--strict");
const shouldWrite = !!(
  process.argv.includes("--write") ||
  process.env.CI ||
  process.env.WORKERS_CI ||
  process.env.CF_PAGES ||
  process.env.GITHUB_ACTIONS
);

if (!fs.existsSync(indexFile)) {
  console.error("Missing public/index.html");
  process.exit(1);
}

// Always sync non-secret static catalog JSON so Cloudflare Worker SSR stays current without eval.
if (fs.existsSync(appsJsFile)) {
  try {
    const code = fs.readFileSync(appsJsFile, "utf8");
    const sandbox = { window: {} };
    vm.runInNewContext(code, sandbox, { timeout: 1000 });
    const apps = Array.isArray(sandbox.window.PLEY_APPS) ? sandbox.window.PLEY_APPS : [];
    fs.writeFileSync(appsJsonFile, JSON.stringify(apps, null, 2) + "\n", "utf8");
    console.log(`Synced public/data/apps.json (${apps.length} items).`);
  } catch (err) {
    console.error("Failed to generate public/data/apps.json:", err.message);
    process.exit(1);
  }
}

function clean(v) {
  return String(v || "").trim().replace(/^(['"])(.*)\1$/, "$2").trim();
}

const projectId = clean(process.env.FIREBASE_PROJECT_ID);
const cfg = {
  apiKey: clean(process.env.FIREBASE_API_KEY),
  authDomain: clean(process.env.FIREBASE_AUTH_DOMAIN) || (projectId ? `${projectId}.firebaseapp.com` : ""),
  databaseURL: clean(process.env.FIREBASE_DATABASE_URL),
  projectId: projectId,
  storageBucket: clean(process.env.FIREBASE_STORAGE_BUCKET),
  messagingSenderId: clean(process.env.FIREBASE_MESSAGING_SENDER_ID),
  appId: clean(process.env.FIREBASE_APP_ID),
  vapidKey: clean(process.env.FIREBASE_VAPID_KEY)
};

if (!shouldWrite) {
  console.log("Static site ready");
  process.exit(0);
}

fs.copyFileSync(indexFile, notFoundFile);

if (!cfg.apiKey || !cfg.databaseURL || !cfg.projectId) {
  const msg = "FIREBASE_API_KEY, FIREBASE_DATABASE_URL, or FIREBASE_PROJECT_ID not set at build time; keeping fallback for runtime Worker injection.";
  if (strict) {
    console.error(msg);
    process.exit(1);
  }
  console.log(msg);
  process.exit(0);
}

fs.writeFileSync(
  outFile,
  `(typeof self !== "undefined" ? self : window).__PLEY_FIREBASE_CONFIG__ = ${JSON.stringify(cfg)};\n`,
  "utf8"
);

console.log("Generated public/js/firebase-config.js for static deployment.");
