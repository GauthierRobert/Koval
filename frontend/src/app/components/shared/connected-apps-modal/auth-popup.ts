const POPUP_FEATURES = 'width=600,height=700';

export interface AuthPopup {
  /** Sends the popup to the provider's page. False when the URL is not http(s) or no window could open. */
  navigate(url: string): boolean;
  close(): void;
}

/**
 * Opens the OAuth link popup right away, while the click's user gesture is still valid, so
 * browsers do not block it; the provider URL is filled in once the backend returns it. The
 * callback page reports back to this window through `window.opener` (`ACCOUNT_LINKED`).
 */
export function openAuthPopup(): AuthPopup {
  let popup: Window | null = window.open('', '_blank', POPUP_FEATURES);

  return {
    navigate(url: string): boolean {
      if (!/^https?:\/\//i.test(url)) {
        popup?.close();
        return false;
      }
      if (popup && !popup.closed) {
        popup.location.href = url;
        return true;
      }
      // Blocked anyway (or closed by the user): try again; some browsers allow it.
      popup = window.open(url, '_blank', POPUP_FEATURES);
      return popup !== null;
    },
    close(): void {
      if (popup && !popup.closed) popup.close();
    },
  };
}
