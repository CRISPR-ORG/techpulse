import { useEffect, useRef, useState } from "react";

/**
 * "Sign in with Google" button, rendered by Google Identity Services.
 *
 * The GSI script is loaded once per page (module-level promise) no matter how
 * many buttons mount. On success Google hands back a signed ID token
 * (`credential`) which the caller posts to the backend — the email is only
 * trusted after the backend verifies that token's signature.
 */

const GSI_SRC = "https://accounts.google.com/gsi/client";

let gsiPromise = null;

function loadGoogleIdentity() {
  if (window.google?.accounts?.id) return Promise.resolve();

  if (!gsiPromise) {
    gsiPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = GSI_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gsiPromise = null; // allow a retry on the next mount
        reject(new Error("Could not load Google sign-in."));
      };
      document.head.appendChild(script);
    });
  }

  return gsiPromise;
}

function getCurrentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export default function GoogleSignInButton({
  clientId,
  onCredential,
  onError,
  text = "signup_with",
  width = 260,
}) {
  const containerRef = useRef(null);
  const [siteTheme, setSiteTheme] = useState(getCurrentTheme);
  // Kept in refs so a new callback identity doesn't re-initialize GSI.
  const onCredentialRef = useRef(onCredential);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onCredentialRef.current = onCredential;
    onErrorRef.current = onError;
  });

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setSiteTheme(getCurrentTheme());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!clientId) return undefined;

    let cancelled = false;

    loadGoogleIdentity()
      .then(() => {
        if (cancelled || !containerRef.current) return;

        try {
          window.google.accounts.id.initialize({
            client_id: clientId,
            auto_select: false,
            cancel_on_tap_outside: true,
            callback: (response) => {
              if (response?.credential) {
                onCredentialRef.current?.(response.credential);
              } else {
                onErrorRef.current?.(
                  "Google sign-in was cancelled or blocked. If a popup opened " +
                    `and closed with an error, add ${window.location.origin} to ` +
                    "this client ID's Authorized JavaScript origins.",
                );
              }
            },
          });

          containerRef.current.innerHTML = "";
          window.google.accounts.id.renderButton(containerRef.current, {
            type: "standard",
            theme: siteTheme === "dark" ? "filled_black" : "outline",
            size: "large",
            shape: "pill",
            text,
            logo_alignment: "left",
            width,
          });
        } catch (err) {
          // initialize() throws when the client ID is rejected, which is the
          // usual symptom of an origin that is not authorized for this client.
          onErrorRef.current?.(
            `Google sign-in could not start (${err.message || err}). ` +
              `Add ${window.location.origin} to the client ID's Authorized ` +
              "JavaScript origins in Google Cloud Console.",
          );
        }
      })
      .catch((err) => {
        if (!cancelled) {
          onErrorRef.current?.(err.message || "Could not load Google sign-in.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [clientId, text, width, siteTheme]);

  return <div className="google-signin" ref={containerRef} />;
}
