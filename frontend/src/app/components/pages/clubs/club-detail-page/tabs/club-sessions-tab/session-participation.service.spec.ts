import { TestBed } from '@angular/core/testing';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../../../../services/auth.service';
import { ClubTrainingSession } from '../../../../../../services/club.service';
import { ClubSessionService } from '../../../../../../services/club-session.service';
import { ErrorToastService } from '../../../../../../services/error-toast.service';
import { ConfirmDialogService } from '../../../../../shared/confirm-dialog/confirm-dialog.service';
import { SessionParticipation } from './session-participation.service';

const session = (over: Partial<ClubTrainingSession>) =>
  ({
    id: 's1',
    title: 'Long ride',
    participantIds: ['a', 'b'],
    waitingList: [],
    maxParticipants: 2,
    ...over,
  }) as unknown as ClubTrainingSession;

describe('SessionParticipation', () => {
  const cancelSession = vi.fn(() => of({}));
  const joinSession = vi.fn(() => of({}));
  const ask = vi.fn(() => Promise.resolve(true));
  const announce = vi.fn();
  const showWithAction = vi.fn();
  let participation: SessionParticipation;

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        SessionParticipation,
        { provide: ClubSessionService, useValue: { cancelSession, joinSession } },
        { provide: ConfirmDialogService, useValue: { ask } },
        { provide: ErrorToastService, useValue: { showWithAction } },
        { provide: LiveAnnouncer, useValue: { announce } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: AuthService, useValue: { currentUser: { id: 'me' } } },
      ],
    });
    participation = TestBed.inject(SessionParticipation);
  });

  it('leaves a waiting list without a question: there is no place to lose', async () => {
    await participation.leave('c1', session({}), () => undefined);
    expect(ask).not.toHaveBeenCalled();
    expect(cancelSession).toHaveBeenCalledWith('c1', 's1');
    expect(announce).toHaveBeenCalledWith('CLUB_SESSIONS.LEFT_WAITLIST_SAID');
  });

  it('asks before giving up a place in a full session', async () => {
    ask.mockResolvedValueOnce(false);
    await participation.leave('c1', session({ participantIds: ['me', 'b'] }), () => undefined);
    expect(ask).toHaveBeenCalled();
    expect(cancelSession).not.toHaveBeenCalled();
  });

  it('offers to undo when there is still room', async () => {
    await participation.leave('c1', session({ participantIds: ['me'] }), () => undefined);
    expect(ask).not.toHaveBeenCalled();
    expect(showWithAction).toHaveBeenCalled();
  });

  it('says that joining a full session means waiting', () => {
    participation.join('c1', session({}), () => undefined);
    expect(announce).toHaveBeenCalledWith('CLUB_SESSIONS.ON_WAITLIST_SAID');
  });

  it('keeps the button waiting until the reloaded list replaces the session', () => {
    const before = session({ participantIds: [] });
    participation.join('c1', before, () => undefined);
    expect(participation.isBusy(before)).toBe(true);
    expect(participation.isBusy(session({ participantIds: ['me'] }))).toBe(false);
  });
});
