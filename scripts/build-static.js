/**
 * Generates public/js/firebase-config.js from environment variables for static hosts
 * such as Cloudflare Workers (pleyapp.artheid.workers.dev) and GitHub Pages.
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const outFile = path.join(root, "public", "js", "firebase-config.js");
const indexFile = path.join(root, "public", "index.html");
const notFoundFile = path.join(root, "public", "404.html");

const cfg = {
  apiKey: process.env.FIREBASE_API_KEY || "",
  authDomain: process.env.FIREBASE_AUTH_DOMAIN || "",
  databaseURL: process.env.FIREBASE_DATABASE_URL || "",
  projectId: process.env.FIREBASE_PROJECT_ID || "",
  storageBucket: process.env.FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || "",
  appId: process.env.FIREBASE_APP_ID || "",
  vapidKey: process.env.FIREBASE_VAPID_KEY || ""
};

if (!cfg.apiKey || !cfg.databaseURL || !cfg.projectId) {
  console.error(
    "Missing required FIREBASE_API_KEY, FIREBASE_DATABASE_URL, or FIREBASE_PROJECT_ID environment variables."
  );
  process.exit(1);
}

fs.writeFileSync(
  outFile,
  `(typeof self !== "undefined" ? self : window).__PLEY_FIREBASE_CONFIG__ = ${JSON.stringify(cfg)};\n`,
  "utf8"
);

if (fs.existsSync(indexFile)) {
  fs.copyFileSync(indexFile, notFoundFile);
}

console.log("Generated public/js/firebase-config.js for static deployment.");
