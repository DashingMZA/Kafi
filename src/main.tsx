import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/tokens.css";
import "./styles/app.css";
import { App } from "./App";
import { registerServiceWorker } from "./platform/register-sw";
import { AuthHandoff } from "./components/AuthHandoff";
import { appReturnUrl, isAppHandoff } from "./services/google-auth";

/** A Google sign-in the Android app started lands here in the phone's browser; send it back. */
function appHandoffUrl(): string | null {
  try {
    const here = new URL(window.location.href);
    return isAppHandoff(here) ? appReturnUrl(here) : null;
  } catch {
    return null;
  }
}

const rootEl = document.getElementById("root");
if (rootEl) {
  const handoff = appHandoffUrl();
  createRoot(rootEl).render(
    <StrictMode>{handoff ? <AuthHandoff appUrl={handoff} /> : <App />}</StrictMode>,
  );
}

void registerServiceWorker();
