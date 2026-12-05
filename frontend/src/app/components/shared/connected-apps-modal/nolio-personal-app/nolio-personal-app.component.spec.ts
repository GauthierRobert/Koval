import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { BehaviorSubject, of } from 'rxjs';

import { NolioPersonalAppComponent } from './nolio-personal-app.component';
import {
  NolioPersonalApp,
  NolioPersonalAppService,
} from '../../../../services/nolio-personal-app.service';
import { ErrorToastService } from '../../../../services/error-toast.service';
import { ConfirmDialogService } from '../../confirm-dialog/confirm-dialog.service';

function makeApp(overrides: Partial<NolioPersonalApp> = {}): NolioPersonalApp {
  return {
    configured: false,
    clientId: null,
    hasWebhookSecret: false,
    webhookPath: null,
    redirectUri: 'https://app/auth/nolio/callback',
    scopes: 'real:read planned:read planned:write planned:delete',
    sharedAppAvailable: true,
    ...overrides,
  };
}

describe('NolioPersonalAppComponent', () => {
  let save: ReturnType<typeof vi.fn>;
  let remove: ReturnType<typeof vi.fn>;
  let ask: ReturnType<typeof vi.fn>;

  function create(app: NolioPersonalApp, confirmed = true): NolioPersonalAppComponent {
    save = vi.fn(() => of(app));
    remove = vi.fn(() => of(makeApp()));
    ask = vi.fn(() => Promise.resolve(confirmed));
    TestBed.configureTestingModule({
      imports: [NolioPersonalAppComponent],
      providers: [
        provideTranslateService(),
        {
          provide: NolioPersonalAppService,
          useValue: {
            app$: new BehaviorSubject(app),
            load: () => of(app),
            save,
            remove,
            webhookUrl: () => null,
          },
        },
        { provide: ErrorToastService, useValue: { show: vi.fn() } },
        { provide: ConfirmDialogService, useValue: { ask } },
      ],
    });
    const fixture = TestBed.createComponent(NolioPersonalAppComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => TestBed.resetTestingModule());

  it('opens by default when the shared app is unavailable', () => {
    expect(create(makeApp({ sharedAppAvailable: false })).expanded).toBe(true);
  });

  it('stays folded when the shared app works and no own app is set', () => {
    expect(create(makeApp()).expanded).toBe(false);
  });

  it('requires a client secret the first time only', () => {
    const fresh = makeApp();
    const component = create(fresh);
    component.clientId = 'cid';
    expect(component.canSave(fresh)).toBe(false);
    component.clientSecret = 'secret';
    expect(component.canSave(fresh)).toBe(true);

    const stored = makeApp({ configured: true, clientId: 'cid' });
    component.clientSecret = '';
    expect(component.canSave(stored)).toBe(true);
  });

  it('sends trimmed values and leaves blank secrets out', () => {
    const stored = makeApp({ configured: true, clientId: 'cid' });
    const component = create(stored);
    component.clientId = '  cid2 ';
    component.webhookSecret = ' whsec_1 ';

    component.save(stored);

    expect(save).toHaveBeenCalledWith({
      clientId: 'cid2',
      clientSecret: undefined,
      webhookSecret: 'whsec_1',
    });
    expect(component.webhookSecret).toBe('');
  });

  it('removes the app only after the user confirms', async () => {
    const stored = makeApp({ configured: true, clientId: 'cid' });
    const component = create(stored, true);

    await component.remove();

    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ danger: true }));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(component.clientId).toBe('');
  });

  it('keeps the app when the user cancels the removal', async () => {
    const stored = makeApp({ configured: true, clientId: 'cid' });
    const component = create(stored, false);

    await component.remove();

    expect(remove).not.toHaveBeenCalled();
    expect(component.clientId).toBe('cid');
  });
});
