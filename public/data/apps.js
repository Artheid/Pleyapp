/**
 * apps.js — App list (Artheid Studio er real info theke).
 *
 * Notun app add korte: ekta object copy kore value bodlan (ba /admin/ theke publish korun).
 * Je field er value nei, null rakhun. Page e dekhabe na.
 */
window.PLEY_APPS = [
  /* Artheid Besd App */
  {
    id: "besd",
    name: "BESD",
    developer: "Artheid Studio",
    category: "Emergency",
    collection: "Essential Utilities",
    verified: true,
    sha256: null,
    permissions: ["Phone dialer intent", "Offline local database", "No internet required"],
    downloadUrl: "https://github.com/Artheid/Pleyapp/releases/download/Besd/besd.apk",
    playUrl: null,
    size: "10 MB",
    version: "v2.0.0",
    updated: "2026-10-01",
    ageRating: "Ages 3+",
    android: "7.0+",
    price: "Free",
    iconUrl: "/assets/besd-logo.png",
    iconColors: ["#fb923c", "#dc2626"],
    screenshots: [
      "/assets/besd-1.jpg",
      "/assets/besd-2.jpg",
      "/assets/besd-3.jpg",
      "/assets/besd-4.jpg",
      "/assets/besd-5.jpg"
    ],
    shortDescription: "Bangladesh Emergency Service & Directory.",
    description: "Bangladesh Emergency Service & Directory (BESD) brings all Bangladesh government emergency hotline numbers, rescue services, and official contact emails together in one fast offline directory.",
    tags: ["emergency", "government", "phone"],
    whatsNew: "v2.0.0: Updated emergency directory numbers and improved offline lookup.",
    releases: [
      {
        version: "v2.0.0",
        date: "2026-10-01",
        size: "10 MB",
        notes: "Updated emergency directory numbers and improved offline lookup.",
        downloadUrl: "https://github.com/Artheid/Pleyapp/releases/download/Besd/besd.apk"
      }
    ]
  },

  /* Artheid PhotoLock App */
  {
    id: "photolock",
    name: "PhotoLock",
    developer: "Artheid Studio",
    category: "Tools",
    collection: "Essential Utilities",
    verified: true,
    sha256: null,
    permissions: ["Device storage access", "Offline encrypted vault", "No cloud upload"],
    downloadUrl: "https://github.com/Artheid/Pleyapp/releases/download/Lock/PhotoLock.apk",
    playUrl: null,
    size: "24 MB",
    version: "1.0",
    updated: "2026-09-30",
    ageRating: "Ages 5+",
    android: "7.0+",
    price: "Free",
    iconUrl: "/assets/photolock-logo.png",
    glyph: "M10 38V16l5 4v-8l5 4 4-6 4 6 5-4v8l5-4v22zM20 38v-8h8v8",
    iconColors: ["#c084fc", "#6d28d9"],
    screenshots: [
      "/assets/photolock-1.jpg",
      "/assets/photolock-2.jpg",
      "/assets/photolock-3.jpg"
    ],
    shortDescription: "Lock your photos with a password so no one else can see them.",
    description: "Keep your private photos safe on your device with PhotoLock. Protect personal albums behind a password lock that works completely offline without uploading your images.",
    tags: ["Lock", "photo", "Offline"],
    whatsNew: "v1.0: Initial release with offline password-protected photo vault.",
    releases: [
      {
        version: "1.0",
        date: "2026-09-30",
        size: "24 MB",
        notes: "Initial release with offline password-protected photo vault.",
        downloadUrl: "https://github.com/Artheid/Pleyapp/releases/download/Lock/PhotoLock.apk"
      }
    ]
  },

  /* Artheid Weather app */
  {
    id: "weather",
    name: "Artheid Weather",
    developer: "Artheid Studio",
    category: "Tools",
    collection: "Essential Utilities",
    verified: true,
    sha256: null,
    permissions: ["Approximate location", "Network access", "Notifications"],
    downloadUrl: "https://github.com/Artheid/Pleyapp/releases/download/Weather/ArtheidWeather.apk",
    playUrl: null,
    size: "20 MB",
    version: "1.0",
    updated: "2026-10-24",
    ageRating: "Ages 5+",
    android: "7.0+",
    price: "Free",
    iconUrl: "/assets/artheid-weather.jpg",
    glyph: "M14 34h20a7 7 0 0 0 0-14 10 10 0 0 0-19 3 6 6 0 0 0-1 11z",
    iconColors: ["#38bdf8", "#1d4ed8"],
    screenshots: [
      "/assets/weather-1.jpg",
      "/assets/weather-2.jpg",
      "/assets/weather-3.jpg",
      "/assets/weather-4.jpg",
      "/assets/weather-5.jpg"
    ],
    shortDescription: "Earthquake alerts, local AQI, and live temperature updates.",
    description: "Stay prepared with Artheid Weather. Get timely earthquake alerts, monitor air quality index (AQI) in your area, and check real-time local temperature conditions in a clean interface.",
    tags: ["Alert", "AQI", "Weather", "Earthquake"],
    whatsNew: "v1.0: Added earthquake alerts, local AQI monitoring, and live temperature updates.",
    releases: [
      {
        version: "1.0",
        date: "2026-10-24",
        size: "20 MB",
        notes: "Added earthquake alerts, local AQI monitoring, and live temperature updates.",
        downloadUrl: "https://github.com/Artheid/Pleyapp/releases/download/Weather/ArtheidWeather.apk"
      }
    ]
  },

  /* Artheid Qr Code app */
  {
    id: "qrcode",
    name: "QR & BR Code Scanner",
    developer: "Artheid Studio",
    category: "Tools",
    collection: "Essential Utilities",
    verified: true,
    sha256: null,
    permissions: ["Camera access", "Storage save for generated QR codes"],
    downloadUrl: "https://github.com/Artheid/Pleyapp/releases/download/Qr/QRScan.Convert.apk",
    playUrl: null,
    size: "22 MB",
    version: "1.0",
    updated: "2026-10-24",
    ageRating: "Ages 6+",
    android: "7.0+",
    price: "Free",
    iconUrl: "/assets/qr_scan_and_convert_logo.png",
    glyph: "M14 34h20a7 7 0 0 0 0-14 10 10 0 0 0-19 3 6 6 0 0 0-1 11z",
    iconColors: ["#38bdf8", "#1d4ed8"],
    screenshots: [
      "/assets/qrscanconvert-1.jpg",
      "/assets/qrscanconvert-2.jpg",
      "/assets/qrscanconvert-3.jpg",
      "/assets/qrscanconvert-4.jpg"
    ],
    shortDescription: "Scan QR and barcode labels easily and create custom QR codes.",
    description: "Scan QR codes and barcodes in seconds using your camera. Generate and customize QR codes for links, text, and contacts anytime.",
    tags: ["QR", "BR", "Make", "Scan"],
    whatsNew: "v1.0: Initial release with fast QR & barcode scanning and custom QR creation.",
    releases: [
      {
        version: "1.0",
        date: "2026-10-24",
        size: "22 MB",
        notes: "Initial release with fast QR & barcode scanning and custom QR creation.",
        downloadUrl: "https://github.com/Artheid/Pleyapp/releases/download/Qr/QRScan.Convert.apk"
      }
    ]
  },

  /* Artheid Streaming app */
  {
    id: "plusetv",
    name: "PluseTV",
    developer: "Artheid Studio",
    category: "Entertainment",
    collection: "Live & Media",
    verified: true,
    sha256: null,
    permissions: ["Full network access", "Playlist storage cache", "Media playback"],
    downloadUrl: "https://github.com/Artheid/Pleyapp/releases/download/StreamTv/PluseTv.apk",
    playUrl: null,
    size: "23 MB",
    version: "v26.916.72814",
    updated: "2026-11-16",
    ageRating: "Ages 10+",
    android: "7.0+",
    price: "Free",
    iconUrl: "/assets/plusetv-logo.jpg",
    glyph: "M14 34h20a7 7 0 0 0 0-14 10 10 0 0 0-19 3 6 6 0 0 0-1 11z",
    iconColors: ["#38bdf8", "#1d4ed8"],
    screenshots: [
      "/assets/plusetv-1.jpg",
      "/assets/plusetv-2.jpg",
      "/assets/plusetv-3.jpg",
      "/assets/plusetv-4.jpg",
      "/assets/plusetv-5.jpg"
    ],
    shortDescription: "Watch live TV channels from Bangladesh and around the world.",
    description: "Discover entertainment from around the world with PluseTV! Explore thousands of live TV channels, browse by country and category, save your favorite channels, and enjoy a personalized streaming experience. Discover news, movies, sports, kids' content, and much more in one place. Customize your experience with multiple app languages and playlist sources.",
    tags: ["Live TV", "Streaming", "Entertainment"],
    whatsNew: "v26.916.72814: Improved playlist loading, multi-language support, and channel browsing.",
    releases: [
      {
        version: "v26.916.72814",
        date: "2026-11-16",
        size: "23 MB",
        notes: "Improved playlist loading, multi-language support, and channel browsing.",
        downloadUrl: "https://github.com/Artheid/Pleyapp/releases/download/StreamTv/PluseTv.apk"
      }
    ]
  }
];
