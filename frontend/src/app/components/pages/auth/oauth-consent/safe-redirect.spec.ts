import { describe, expect, it } from 'vitest';
import { safeRedirectUrl } from './oauth-consent.component';

describe('safeRedirectUrl', () => {
  it('accepts https, loopback http and native app schemes', () => {
    expect(safeRedirectUrl('https://claude.ai/api/mcp/auth_callback?code=x')).not.toBeNull();
    expect(safeRedirectUrl('http://localhost:6274/cb')).not.toBeNull();
    expect(safeRedirectUrl('http://127.0.0.1:3000/cb')).not.toBeNull();
    expect(safeRedirectUrl('cursor://anysphere.cursor-retrieval/oauth/cb')).not.toBeNull();
  });

  it('rejects script-executing and remote plain-http URLs', () => {
    expect(safeRedirectUrl('javascript:alert(1)//?code=x')).toBeNull();
    expect(safeRedirectUrl('JAVASCRIPT:alert(1)')).toBeNull();
    expect(safeRedirectUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeRedirectUrl('vbscript:msgbox')).toBeNull();
    expect(safeRedirectUrl('http://evil.example/cb')).toBeNull();
    expect(safeRedirectUrl('not a url')).toBeNull();
    expect(safeRedirectUrl(undefined)).toBeNull();
  });
});
