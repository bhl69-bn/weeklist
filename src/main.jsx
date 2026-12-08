import React from "react";
import ReactDOM from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import { registerSW } from "virtual:pwa-register";
import "@fontsource/roboto/latin-400.css";
import "@fontsource/roboto/latin-500.css";
import "@fontsource/roboto/latin-700.css";
import "@fontsource/roboto/latin-900.css";
import "./styles.css";
import App from "./App";

// The Android app already ships every asset inside the APK, so it does not
// need a service worker. Register one only for the web/PWA build.
if (!Capacitor.isNativePlatform()) {
  registerSW({ immediate: true });

  // Netlify injects a fixed "Powered by Netlify" badge in the bottom-right
  // corner of free sites. Mark the page so the footer and toast can move above
  // it instead of being covered by it. Nothing is hidden.
  const markBadge = () => {
    if (document.getElementById("nl-badge-frame")) {
      document.documentElement.classList.add("has-netlify-badge");
      return true;
    }
    return false;
  };

  if (!markBadge()) {
    const observer = new MutationObserver(() => {
      if (markBadge()) observer.disconnect();
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  }
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
