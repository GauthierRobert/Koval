import {
  ChangeDetectionStrategy,
  Component,
  inject,
  Input,
  OnChanges,
  output,
} from '@angular/core';
import { AsyncPipe, DatePipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, combineLatest, filter, map, Observable, of, switchMap } from 'rxjs';
import { AuthService } from '../../../../../../../services/auth.service';
import { ClubSessionService } from '../../../../../../../services/club-session.service';
import { goalDate, RaceGoalService } from '../../../../../../../services/race-goal.service';
import { GazettePostType } from '../../../../../../../models/club-gazette.model';
import { buildLinkOptions, LinkOption } from './gazette-link-options';

interface PickerQuery {
  type: GazettePostType;
  clubId: string;
  periodStart: string;
  periodEnd: string;
}

/**
 * Required link for session-recap and race-result posts. Lists only what the backend will
 * accept: club sessions the member joined, or their own race goals, inside the edition period.
 */
@Component({
  selector: 'gazette-link-picker',
  standalone: true,
  imports: [AsyncPipe, DatePipe, TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (options$ | async; as options) {
      <div class="field">
        <label class="field-lbl" for="gazette-link">
          {{
            (type === 'SESSION_RECAP'
              ? 'CLUB_GAZETTE.FIELD_LINKED_SESSION'
              : 'CLUB_GAZETTE.FIELD_LINKED_RACE_GOAL'
            ) | translate
          }}
        </label>
        @if (options.length > 0) {
          <select
            id="gazette-link"
            class="gz-input"
            [value]="value"
            (change)="valueChange.emit($any($event.target).value)"
          >
            <option value="" disabled>{{ 'CLUB_GAZETTE.LINK_PLACEHOLDER' | translate }}</option>
            @for (o of options; track o.id) {
              <option [value]="o.id" [selected]="o.id === value">
                {{ o.title }} · {{ o.date | date: 'mediumDate' }}
              </option>
            }
          </select>
        } @else {
          <p class="link-empty" role="status">
            {{
              (type === 'SESSION_RECAP'
                ? 'CLUB_GAZETTE.LINK_EMPTY_SESSION'
                : 'CLUB_GAZETTE.LINK_EMPTY_RACE_GOAL'
              ) | translate
            }}
          </p>
        }
      </div>
    }
  `,
  styles: [
    `
      .field {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .field-lbl {
        font-family: var(--font-display);
        font-size: var(--text-xs);
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: var(--text-dim);
        font-weight: 700;
      }
      .gz-input {
        width: 100%;
        box-sizing: border-box;
        padding: 10px 12px;
        border: 1px solid var(--glass-border);
        border-radius: var(--radius-sm);
        background-color: var(--surface-elevated);
        color: var(--text-color);
        font-family: inherit;
        font-size: var(--text-sm);
      }
      .gz-input:focus-visible {
        border-color: var(--accent-color);
      }
      .link-empty {
        margin: 0;
        padding: var(--space-sm) var(--space-md);
        border-radius: var(--radius-md);
        background: var(--overlay-5);
        color: var(--text-muted);
        font-size: var(--text-sm);
      }
    `,
  ],
})
export class GazetteLinkPickerComponent implements OnChanges {
  @Input({ required: true }) type!: GazettePostType;
  @Input({ required: true }) clubId!: string;
  @Input({ required: true }) periodStart!: string;
  @Input({ required: true }) periodEnd!: string;
  @Input() value = '';
  readonly valueChange = output<string>();

  private readonly auth = inject(AuthService);
  private readonly sessions = inject(ClubSessionService);
  private readonly goals = inject(RaceGoalService);
  private readonly query$ = new BehaviorSubject<PickerQuery | null>(null);

  readonly options$: Observable<LinkOption[]> = combineLatest([
    this.query$.pipe(filter((q): q is PickerQuery => !!q)),
    this.auth.user$,
  ]).pipe(
    switchMap(([q, user]) => {
      const userId = user?.id ?? '';
      if (q.type === 'SESSION_RECAP') {
        const from = new Date(q.periodStart).toISOString();
        const to = new Date(q.periodEnd).toISOString();
        return this.sessions.getSessionsForClub(q.clubId, from, to).pipe(
          map((list) =>
            buildLinkOptions(
              list
                .filter((s) => !s.cancelled && s.participantIds?.includes(userId))
                .map((s) => ({ id: s.id, title: s.title, date: s.scheduledAt })),
              q.periodStart,
              q.periodEnd,
            ),
          ),
        );
      }
      if (q.type === 'RACE_RESULT') {
        return this.goals.goals$.pipe(
          map((list) =>
            buildLinkOptions(
              list.map((g) => ({ id: g.id, title: g.title, date: goalDate(g) })),
              q.periodStart,
              q.periodEnd,
            ),
          ),
        );
      }
      return of([]);
    }),
  );

  ngOnChanges(): void {
    const q = this.query$.value;
    if (
      !q ||
      q.type !== this.type ||
      q.clubId !== this.clubId ||
      q.periodStart !== this.periodStart ||
      q.periodEnd !== this.periodEnd
    ) {
      this.query$.next({
        type: this.type,
        clubId: this.clubId,
        periodStart: this.periodStart,
        periodEnd: this.periodEnd,
      });
    }
  }
}
