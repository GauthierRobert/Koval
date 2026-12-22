import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { BehaviorSubject, of, throwError } from 'rxjs';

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
        { provide: ErrorToastService, useValue: { show: vi.fn(), dismissMessage: vi.fn() } },
        { provide: ConfirmDialogService, useValue: { ask } },
      ],
    });
    const fixture = TestBed.createComponent(NolioPersonalAppComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => TestBed.resetTestingModule());

  it('starts folded even when it is the only way to use Nolio', () => {
    expect(create(makeApp({ sharedAppAvailable: false })).expanded).toBe(false);
  });

  it('starts folded when an own app is in use', () => {
    expect(create(makeApp({ configured: true })).expanded).toBe(false);
  });

  it('requires a client secret the first time only', () => {
    const fresh = makeApp();
    const component = create(fresh);
    component.clientId.set('cid');
    expect(component.canSave(fresh)).toBe(false);
    component.clientSecret.set('secret');
    expect(component.canSave(fresh)).toBe(true);

    const stored = makeApp({ configured: true, clientId: 'cid' });
    component.clientSecret.set('');
    expect(component.canSave(stored)).toBe(true);
  });

  it('sends trimmed values and leaves blank secrets out', () => {
    const stored = makeApp({ configured: true, clientId: 'cid' });
    const component = create(stored);
    component.clientId.set('  cid2 ');
    component.webhookSecret.set(' whsec_1 ');

    component.save(stored);

    expect(save).toHaveBeenCalledWith({
      clientId: 'cid2',
      clientSecret: undefined,
      webhookSecret: 'whsec_1',
    });
    expect(component.webhookSecret()).toBe('');
  });

  it('says what is missing instead of saving', () => {
    const fresh = makeApp();
    const component = create(fresh);
    expect(component.unsaved()).toBe(false);
    component.clientId.set('cid');
    expect(component.unsaved()).toBe(true);
    component.save(fresh);
    expect(save).not.toHaveBeenCalled();
    expect(component.checked()).toBe(true);
    expect(component.clientSecretMissing(fresh)).toBe(true);
  });

  it('keeps what was typed when saving fails', () => {
    const stored = makeApp({ configured: true, clientId: 'cid' });
    const component = create(stored);
    save.mockReturnValue(throwError(() => ({ status: 503 })));
    component.clientId.set('cid2');
    component.save(stored);
    expect(component.saveError()).toBeTruthy();
    expect(component.saving()).toBe(false);
    expect(component.clientId()).toBe('cid2');
    expect(component.unsaved()).toBe(true);
  });

  it('removes the app only after the user confirms', async () => {
    const stored = makeApp({ configured: true, clientId: 'cid' });
    const component = create(stored, true);

    await component.remove();

    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ danger: true }));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(component.clientId()).toBe('');
  });

  it('keeps the app when the user cancels the removal', async () => {
    const stored = makeApp({ configured: true, clientId: 'cid' });
    const component = create(stored, false);

    await component.remove();

    expect(remove).not.toHaveBeenCalled();
    expect(component.clientId()).toBe('cid');
  });
});
