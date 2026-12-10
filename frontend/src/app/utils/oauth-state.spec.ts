import { beforeEach, describe, expect, it } from 'vitest';
import {
  consumeOAuthState,
  issueOAuthState,
  rememberOAuthState,
  withOAuthState,
} from './oauth-state';

describe('oauth-state', () => {
  beforeEach(() => localStorage.clear());

  it('accepts the state it issued, once', () => {
    const state = issueOAuthState('login');
    expect(consumeOAuthState(state)).toBe('login');
    expect(consumeOAuthState(state)).toBeNull();
  });

  it('rejects a state this browser did not issue', () => {
    issueOAuthState('link');
    expect(consumeOAuthState('link.attacker')).toBeNull();
    expect(consumeOAuthState('link')).toBeNull();
  });

  it('rejects a missing state', () => {
    issueOAuthState('login');
    expect(consumeOAuthState(undefined)).toBeNull();
  });

  it('puts the state on the authorization URL', () => {
    const url = new URL(withOAuthState('https://accounts.example/auth?client_id=x', 'link'));
    expect(url.searchParams.get('client_id')).toBe('x');
    expect(consumeOAuthState(url.searchParams.get('state'))).toBe('link');
  });

  it('remembers a state the backend put on the URL, unchanged', () => {
    const authUrl = 'https://connect.example/oauth?state=login.abc123&code_challenge=c';
    expect(rememberOAuthState(authUrl)).toBe(authUrl);
    expect(consumeOAuthState('login.abc123')).toBe('login');
  });
});
