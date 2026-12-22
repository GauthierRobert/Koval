import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../services/auth.service';
import { CorosSyncService } from '../../../services/coros-sync.service';
import { ErrorToastService } from '../../../services/error-toast.service';
import { GarminSyncService } from '../../../services/garmin-sync.service';
import { NolioSyncService } from '../../../services/nolio-sync.service';
import { PolarSyncService } from '../../../services/polar-sync.service';
import { SuuntoSyncService } from '../../../services/suunto-sync.service';
import { WahooSyncService } from '../../../services/wahoo-sync.service';
import { ConfirmDialogService } from '../confirm-dialog/confirm-dialog.service';
import { ConnectedAppsActions } from './connected-apps.actions';

describe('ConnectedAppsActions', () => {
  const ask = vi.fn();
  const toast = { show: vi.fn(), dismissMessage: vi.fn() };
  const garmin = { disconnect: vi.fn(), setAutoPush: vi.fn() };
  const polar = { importHistory: vi.fn() };
  const auth = { unlinkGoogle: vi.fn() };
  let actions: ConnectedAppsActions;

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [
        ConnectedAppsActions,
        { provide: AuthService, useValue: auth },
        { provide: GarminSyncService, useValue: garmin },
        { provide: PolarSyncService, useValue: polar },
        { provide: SuuntoSyncService, useValue: {} },
        { provide: CorosSyncService, useValue: {} },
        { provide: WahooSyncService, useValue: {} },
        { provide: NolioSyncService, useValue: {} },
        { provide: ConfirmDialogService, useValue: { ask } },
        { provide: ErrorToastService, useValue: toast },
        {
          provide: TranslateService,
          useValue: {
            currentLang: signal('en'),
            instant: (key: string, p?: { count?: number }) => key + (p?.count ?? ''),
          },
        },
      ],
    });
    actions = TestBed.inject(ConnectedAppsActions);
  });

  it('disconnects only after a yes, and says what is lost for a sign-in app', async () => {
    ask.mockResolvedValue(false);
    await actions.disconnect('garmin');
    expect(garmin.disconnect).not.toHaveBeenCalled();
    expect(ask.mock.calls[0][0].message).toBe('SETTINGS.UNLINK_SIGN_IN_CONFIRM_MESSAGE');

    ask.mockResolvedValue(true);
    garmin.disconnect.mockReturnValue(of(undefined));
    await actions.disconnect('garmin');
    expect(toast.show).toHaveBeenCalledWith('SETTINGS.UNLINKED_TOAST', 'success');
    expect(actions.disconnecting()).toBe(false);
  });

  it('names the app when a request fails, and can be used again', async () => {
    ask.mockResolvedValue(true);
    auth.unlinkGoogle.mockReturnValue(throwError(() => ({ status: 409, error: { detail: 'No' } })));
    await actions.disconnect('google');
    expect(toast.show).toHaveBeenCalledWith('Google: No', 'error');
    expect(actions.disconnecting()).toBe(false);
  });

  it('saves one switch at a time', () => {
    const saved = new Subject<void>();
    garmin.setAutoPush.mockReturnValue(saved);
    actions.setSwitch('garmin', true);
    actions.setSwitch('garmin', false);
    expect(garmin.setAutoPush).toHaveBeenCalledTimes(1);
    expect(actions.savingSwitch()).toBe('garmin');
    saved.next();
    expect(actions.savingSwitch()).toBeNull();
  });

  it('sums up an import without its zeros', () => {
    const result = { newlyImported: 3, skippedDuplicates: 0, skippedErrors: 0 };
    polar.importHistory.mockReturnValue(of(result));
    actions.importHistory('polar');
    expect(toast.show).toHaveBeenCalledWith('Polar: SETTINGS.IMPORT_NEW3', 'success', 8000);
  });
});
