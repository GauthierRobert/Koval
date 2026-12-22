import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClubTrainingSession } from '../../../../../../services/club.service';
import { ClubSessionService } from '../../../../../../services/club-session.service';
import { ErrorToastService } from '../../../../../../services/error-toast.service';
import { SessionQuickActions } from './session-quick-actions.service';

const ride = { id: 's1', title: 'Long ride' } as ClubTrainingSession;

describe('SessionQuickActions: copying to next week', () => {
  let answer: Subject<ClubTrainingSession>;
  const duplicateSession = vi.fn(() => answer);
  const showWithAction = vi.fn();
  const nothing = () => undefined;
  let actions: SessionQuickActions;

  beforeEach(() => {
    vi.clearAllMocks();
    answer = new Subject();
    TestBed.configureTestingModule({
      providers: [
        SessionQuickActions,
        { provide: ClubSessionService, useValue: { duplicateSession } },
        { provide: ErrorToastService, useValue: { showWithAction } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
      ],
    });
    actions = TestBed.inject(SessionQuickActions);
  });

  it('makes one copy, however often it is asked for while the first is on its way', () => {
    actions.duplicate('c1', ride, nothing, nothing);
    actions.duplicate('c1', ride, nothing, nothing);
    expect(duplicateSession).toHaveBeenCalledTimes(1);
    expect(actions.isCopying(ride)).toBe(true);

    answer.next({ ...ride, id: 's2', scheduledAt: '2026-12-26T09:00:00' });
    expect(actions.isCopying(ride)).toBe(false);
    expect(showWithAction).toHaveBeenCalledTimes(1);
  });

  it('can be asked again after a failure', () => {
    actions.duplicate('c1', ride, nothing, nothing);
    answer.error(new Error('down'));
    expect(actions.isCopying(ride)).toBe(false);
    answer = new Subject();
    actions.duplicate('c1', ride, nothing, nothing);
    expect(duplicateSession).toHaveBeenCalledTimes(2);
  });
});
