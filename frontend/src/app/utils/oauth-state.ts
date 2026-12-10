/**
 * OAuth `state` handling for provider sign-in and account linking (Strava, Google).
 *
 * Before sending the browser to a provider we store a random nonce and put it in the
 * authorization URL's `state`; the callback page only proceeds when the provider sends the same
 * value back. Without this, an attacker could make a victim's browser complete the attacker's
 * authorization (login CSRF: the victim ends up signed in to the attacker's account and feeds it
 * data, or links the attacker's provider account to their own).
 *
 * localStorage (not sessionStorage) because linking completes in a popup window.
 */
export type OAuthFlow = 'login' | 'link';

const STORAGE_KEY = 'oauth_pending_state';
const MAX_AGE_MS = 15 * 60 * 1000;

interface PendingState {
  value: string;
  createdAt: number;
}

/** Create, remember and return a fresh state value for `flow`. */
export function issueOAuthState(flow: OAuthFlow): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const nonce = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const value = `${flow}.${nonce}`;
  rememberState(value);
  return value;
}

/**
 * Remember the `state` the backend already put in `authUrl` (Garmin: its PKCE verifier is derived
 * from the state, so the URL cannot be given a client state). Same single-use check on return.
 */
export function rememberOAuthState(authUrl: string): string {
  const state = new URL(authUrl).searchParams.get('state');
  if (state) rememberState(state);
  return authUrl;
}

function rememberState(value: string): void {
  const pending: PendingState = { value, createdAt: Date.now() };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(pending));
}

/** Return `authUrl` with a fresh `state` for `flow`. */
export function withOAuthState(authUrl: string, flow: OAuthFlow): string {
  const url = new URL(authUrl);
  url.searchParams.set('state', issueOAuthState(flow));
  return url.toString();
}

/**
 * Check the `state` a provider sent back. Returns the flow it was issued for, or null when it is
 * missing, unknown or expired. The stored value is single-use.
 */
export function consumeOAuthState(received: string | null | undefined): OAuthFlow | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  localStorage.removeItem(STORAGE_KEY);
  if (!raw || !received) return null;
  let pending: PendingState;
  try {
    pending = JSON.parse(raw) as PendingState;
  } catch {
    return null;
  }
  if (pending.value !== received || Date.now() - pending.createdAt > MAX_AGE_MS) return null;
  const flow = received.split('.')[0];
  return flow === 'login' || flow === 'link' ? flow : null;
}
