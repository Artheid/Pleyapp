/**
 * config.js — Sob config ekhane.
 *
 * Logo: assets/ folder e file rakhun, ekhane path likhun. Jemon:
 *   logo: "assets/logo.png",
 * Logo na thakle null rakhun, built-in logo dekhabe.
 */
window.Pley = {
  config: {

    site: {
      name: "PleyApp",
      siteUrl: "https://pleyapp.artheid.workers.dev",
      version: "1.0.0",
      developer: "Artheid Studio",
      logo: "data/pleyapp-logo.jpg",               
      accent: "#0b57d0",
      accentEnd: "#4285f4",
      splashMs: 1300,
      carouselMs: 4200,
      newAppsCount: 5,
      updatedDays: 14,
      adminEmails: ["artheidstudio@gmail.com"],
      email: "artheidstudio@gmail.com",
      supportUrl: "https://support.artheid.workers.dev/",
      youtubeUrl: "https://www.youtube.com/@ArtheidStudio",
      telegramUrl: "https://t.me/artheidstudio",
      tiktokUrl: "https://tiktok.com/@artheidstudio"
    },

    // App icon er colour pair (naam diye auto pick hoy)
    palette: [
      ["#01875f", "#00b4d8"],
      ["#ff7a18", "#af002d"],
      ["#1a73e8", "#0b3d91"],
      ["#8e24aa", "#4a148c"],
      ["#34a853", "#0b6b3a"],
      ["#ffb300", "#ff6f00"]
    ],

    categories: ["All", "Emergency", "Entertainment", "Tools"],

    // Push notification: Firebase Console > Project settings > Cloud Messaging > Web Push certificates theke key
    push: { vapidKey: "" },

    /*
     * Ads / sponsor banner.
     * placement:
     *   "home-top" -> Home e carousel er niche (1st ta dekhabe)
     *   "list"     -> App list er moddhe, protek "everyNApps" ta app por
     *   "preview"  -> App details page er niche (1st ta dekhabe)
     * image: null hole gradient banner, na hole assets/ er image.
     * Ekhon sob sample. Pore apnar real ad diye replace korben.
     */
     
     
  /*-------Ads sponsor application */
 /*   ads: {
      everyNApps: 6,
      items: [
        {
          id: "sponsor-home",
          placement: "home-top",
          label: "Sponsored",
          title: "Play The Button",
          text: "Play The Button. Win and Earn Gems",
          image: "/assets/artheid-weather.jpg",
          url: null,
          colors: ["#ff7a18", "#af002d"]
        },
      ]
    }, */
    
    
    /* All Application Text info */

    text: {
      searchPlaceholder: "Search apps & games",
      searchHint: "Search by app name, category, or feature",
      searchNoMatch: 'No match found for "{q}"',
      sortRelevance: "Relevance",

      newApps: "New apps",
      recent: "Recently opened",
      allApps: "All apps",

      sortLatest: "Latest update",
      sortName: "A–Z",
      sortRating: "Top rated",
      sortDownloads: "Most downloaded",

      emptyNoApps: "No app here",
      emptyNoCategory: "No app in this category.",

      download: "Download",
      open: "Open",
      save: "Save",
      share: "Share",
      back: "Back",

      screenshots: "Screenshots",
      about: "About this app",
      whatsNew: "What's new",
      appInfo: "App info",
      similar: "You might also like",

      developer: "Developer",
      category: "Category",
      version: "Version",
      updated: "Updated",
      size: "Size",
      ageRating: "Age rating",
      rating: "Rating",
      age: "Age",
      reviews: "reviews",
      reviewSingle: "review",
      ratings: "ratings",
      ratingSingle: "rating",
      downloads: "Downloads",
      views: "Views",
      saved: "Saved",
      rateThis: "Rate this app",
      tapToRate: "Tap a star to rate",
      thanksRated: "Thanks for your rating!",
      alreadyRated: "You already rated this app",
      android: "Android",
      price: "Price",
      tags: "Tags",

      sponsored: "Sponsored",
      shareTitle: "Share",
      shareCopy: "Copy this link",
      shareClose: "Close",

      toastSaved: "Saved",
      toastRemoved: "Removed from saved list",
      toastCopied: "Link copied",
      toastNoLink: "No link available",
      tabApps: "Apps",
      tabHome: "Apps",
      tabGames: "Games",
      tabSearch: "Search",
      tabProfile: "Profile",
      tabSaved: "Saved",
      emptyGames: "No games published yet. Check back soon!",
      emptySaved: "Nothing saved yet",
      trending: "Trending now",
      reviewsTitle: "Ratings & reviews",
      reviewsLoading: "Loading reviews...",
      noReviews: "No reviews yet. Be the first!",
      writeReview: "Write a review",
      reviewName: "Your name (optional)",
      reviewText: "Share your experience",
      reviewSubmit: "Post review",
      reviewThanks: "Review posted. Thank you!",
      reviewAlready: "You already reviewed this app",
      reviewEmpty: "Please write something first",
      anonymous: "Anonymous",
      notifyTitle: "Get notified",
      notifyText: "Know when new apps and updates arrive.",
      notifyOn: "Turn on",
      notifyLater: "Later",
      notifyDone: "Notifications enabled",
      pullRefresh: "Refreshed",
      offline: "You are offline. Showing last data.",
      notifyOff: "Notifications are blocked in browser settings",

      errAuth: "Still signing in. Try again in a moment.",
      wasHelpful: "Was this review helpful?",
      yes: "Yes",
      no: "No",
      helpfulSingle: "1 person found this review helpful",
      helpfulCount: "{n} people found this review helpful",
      readMore: "Read more",
      reviewYou: "You",
      devReply: "Developer response",
      tellOthers: "Tell others what you think",
      menuReport: "Report review",
      menuEdit: "Edit your review",
      menuDelete: "Delete",
      deleteTitle: "Delete your review?",
      deleteText: "Your rating and review will be removed from this app.",
      reviewDeleted: "Review deleted",
      rvCancel: "Cancel",
      reportTitle: "Report this review",
      reportSpam: "Spam or fake",
      reportOffensive: "Offensive or abusive",
      reportIrrelevant: "Not about this app",
      reportOther: "Other",
      reportThanks: "Thanks. We will check this review.",
      reportAlready: "You already reported this review",
      sortHelpful: "Most helpful",
      writeNote: "Reviews are public and show your name",
      reviewPlaceholder: "Describe your experience (optional)",
      postBtn: "Post",
      posting: "Posting...",
      recentSearches: "Recent searches",
      clear: "Clear",
      statusLive: "Live",
      statusConnecting: "",
      statusOffline: "Offline",
      errSave: "Could not save. Check your internet.",
      errPermission: "Blocked by Firebase rules. Check database rules.",
      reviewsPage: "Ratings & reviews",
      seeAllReviews: "See all reviews",
      filterAll: "All",
      filterEmpty: "No reviews with this rating",
      sortNewest: "Newest",
      sortHighest: "Highest rated",
      sortLowest: "Lowest rated",
      alreadyReviewedNote: "You already reviewed this app. Thank you!"
    }
  }
};
