import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { ClubInviteCode, ClubService } from '../../../../../../services/club.service';
import { ErrorToastService } from '../../../../../../services/error-toast.service';
import { ClubInviteButtonComponent } from './club-invite-button.component';

describe('ClubInviteButtonComponent', () => {
  const inviteCodes$ = new BehaviorSubject<ClubInviteCode[]>([]);
  const inviteCodesFailed$ = new BehaviorSubject(false);
  const loadInviteCodes = vi.fn();
  const show = vi.fn();

  function button(): HTMLButtonElement | null {
    const fixture = TestBed.createComponent(ClubInviteButtonComponent);
    fixture.componentRef.setInput('clubId', 'c-1');
    fixture.componentRef.setInput('clubName', 'Riders');
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('button');
  }

  beforeEach(() => {
    vi.clearAllMocks();
    inviteCodes$.next([]);
    inviteCodesFailed$.next(false);
    TestBed.configureTestingModule({
      imports: [ClubInviteButtonComponent],
      providers: [
        provideTranslateService(),
        {
          provide: ClubService,
          useValue: { inviteCodes$, inviteCodesFailed$, loadInviteCodes },
        },
        { provide: ErrorToastService, useValue: { show } },
      ],
    });
  });

  it('offers the club-wide code, not the one of a group', () => {
    inviteCodes$.next([
      { code: 'GROUP1', active: true, clubGroupId: 'g-1' },
      { code: 'CLUB1', active: true },
    ] as ClubInviteCode[]);
    expect(button()?.textContent).toContain('CLUB1');
    expect(loadInviteCodes).toHaveBeenCalledWith('c-1');
  });

  it('stays in place when the codes cannot be loaded, and tries again', () => {
    inviteCodesFailed$.next(true);
    const retry = button();
    expect(retry?.dataset['testid']).toBe('btn-invite-retry');
    loadInviteCodes.mockImplementationOnce(() => {
      inviteCodesFailed$.next(false);
      inviteCodesFailed$.next(true);
    });
    retry?.click();
    expect(loadInviteCodes).toHaveBeenCalledTimes(2);
    expect(show).toHaveBeenCalledWith('CLUB_DETAIL.INVITE_FAILED', 'error');
  });

  it('shows nothing while loading, or without an active code', () => {
    expect(button()).toBeNull();
  });
});
