const express = require("express");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");
const INDEX_HTML = path.join(PUBLIC_DIR, "index.html");

app.disable("x-powered-by");

app.get("/js/firebase-config.js", (_req, res) => {
  const config = {
    apiKey: process.env.FIREBASE_API_KEY || "",
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || "",
    databaseURL: process.env.FIREBASE_DATABASE_URL || "",
    projectId: process.env.FIREBASE_PROJECT_ID || "",
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || "",
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || "",
    appId: process.env.FIREBASE_APP_ID || ""
  };
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.send(
    `(typeof self !== "undefined" ? self : window).__PLEY_FIREBASE_CONFIG__ = ${JSON.stringify(config)};\n`
  );
});

app.use(
  express.static(PUBLIC_DIR, {
    extensions: ["html"]
  })
);

app.get("*", (req, res, next) => {
  if (req.method !== "GET" || path.extname(req.path)) {
    return next();
  }
  res.sendFile(INDEX_HTML);
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`PleyApp server listening on http://0.0.0.0:${PORT}`);
});
