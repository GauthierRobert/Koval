import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  inject,
  Input,
  OnInit,
  Output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import {
  ClubMember,
  ClubService,
  CreateSpotlightData,
  SpotlightBadge,
} from '../../../../../../../services/club.service';
import { KovalMentionInputComponent } from '../../../../../../shared/koval-mention-input/koval-mention-input.component';

import { IconComponent } from '../../../../../../shared/icon/icon.component';

const BADGES: SpotlightBadge[] = ['MILESTONE', 'COMEBACK', 'NEW_MEMBER', 'PR', 'GRIT', 'CUSTOM'];
const EXPIRY_OPTIONS = [3, 7, 14];

@Component({
  selector: 'app-spotlight-composer',
  standalone: true,
  imports: [IconComponent, CommonModule, FormsModule, TranslatePipe, KovalMentionInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="composer" data-testid="spotlight-composer" aria-labelledby="spotlight-title">
      <header class="head">
        <h3 id="spotlight-title">{{ 'CLUB_FEED.SPOTLIGHT_COMPOSER_TITLE' | translate }}</h3>
        <button
          type="button"
          class="btn-icon btn-icon--sm"
          (click)="cancelled.emit()"
          [attr.aria-label]="'COMMON.CANCEL' | translate"
        >
          <svg appIcon="close" width="14" height="14" stroke-width="2.5" aria-hidden="true"></svg>
        </button>
      </header>

      <div class="grid">
        <label class="field">
          <span class="label">{{ 'CLUB_FEED.SPOTLIGHT_MEMBER' | translate }}</span>
          <select data-testid="spotlight-member-select" [(ngModel)]="spotlightedUserId">
            <option value="" disabled>{{ 'CLUB_FEED.SPOTLIGHT_PICK_MEMBER' | translate }}</option>
            @for (m of members$ | async; track m.userId) {
              <option [value]="m.userId">{{ m.displayName }}</option>
            }
          </select>
        </label>

        <label class="field">
          <span class="label">{{ 'CLUB_FEED.SPOTLIGHT_TITLE' | translate }}</span>
          <input
            type="text"
            data-testid="spotlight-title-input"
            [placeholder]="'CLUB_FEED.SPOTLIGHT_TITLE_PLACEHOLDER' | translate"
            [(ngModel)]="title"
            maxlength="120"
          />
        </label>
      </div>

      <div class="field">
        <span class="label" id="spotlight-badge-label">{{
          'CLUB_FEED.SPOTLIGHT_BADGE' | translate
        }}</span>
        <div class="options" role="radiogroup" aria-labelledby="spotlight-badge-label">
          @for (b of badges; track b) {
            <button
              type="button"
              class="option"
              role="radio"
              [attr.aria-checked]="badge === b"
              (click)="badge = b"
            >
              {{ 'CLUB_FEED.SPOTLIGHT_BADGE_' + b | translate }}
            </button>
          }
        </div>
      </div>

      <div class="field">
        <span class="label">{{ 'CLUB_FEED.SPOTLIGHT_MESSAGE' | translate }}</span>
        <app-koval-mention-input
          [clubId]="clubId"
          [multiline]="true"
          [rows]="3"
          [placeholder]="'CLUB_FEED.SPOTLIGHT_MESSAGE_PLACEHOLDER' | translate"
          [value]="message"
          (textChange)="message = $event"
          (mentionsChange)="mentionUserIds = $event"
        />
      </div>

      <footer class="foot">
        <div class="expiry">
          <span class="label" id="spotlight-expiry-label">{{
            'CLUB_FEED.SPOTLIGHT_EXPIRES_IN' | translate
          }}</span>
          <div class="ui-seg" role="radiogroup" aria-labelledby="spotlight-expiry-label">
            @for (d of expiryOptions; track d) {
              <button
                type="button"
                class="ui-seg__btn"
                role="radio"
                [attr.aria-checked]="expiresInDays === d"
                [class.is-active]="expiresInDays === d"
                (click)="expiresInDays = d"
              >
                {{ 'CLUB_FEED.SPOTLIGHT_DAYS' | translate: { days: d } }}
              </button>
            }
          </div>
        </div>
        <div class="actions">
          <button type="button" class="btn-ghost" (click)="cancelled.emit()">
            {{ 'COMMON.CANCEL' | translate }}
          </button>
          <button
            type="button"
            data-testid="spotlight-publish-btn"
            class="btn-primary"
            [disabled]="!canSubmit"
            (click)="onSubmit()"
          >
            {{ 'CLUB_FEED.SPOTLIGHT_PUBLISH' | translate }}
          </button>
        </div>
      </footer>
    </section>
  `,
  styles: `
    .composer {
      display: flex;
      flex-direction: column;
      gap: var(--space-md);
      padding: var(--card-padding);
      background: var(--card-bg);
      border: var(--card-border);
      border-radius: var(--card-radius);
      backdrop-filter: var(--card-backdrop-filter);
      -webkit-backdrop-filter: var(--card-backdrop-filter);
      box-shadow: var(--shadow-glass);
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .head h3 {
      margin: 0;
      font-size: var(--text-lg);
      font-weight: var(--weight-semibold);
      color: var(--text-color);
    }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--space-md);
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
      min-width: 0;
    }
    .label {
      font-size: var(--text-sm);
      font-weight: var(--weight-semibold);
      color: var(--text-color);
    }
    .field select,
    .field input {
      width: 100%;
      box-sizing: border-box;
    }
    .options {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-sm);
    }
    .option {
      padding: var(--space-xs) var(--space-md);
      min-height: 32px;
      background: none;
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-pill);
      font: inherit;
      font-size: var(--text-sm);
      font-weight: var(--weight-medium);
      color: var(--text-muted);
      cursor: pointer;
      transition:
        border-color var(--transition-fast),
        color var(--transition-fast);
    }
    .option:hover {
      color: var(--text-color);
      border-color: var(--overlay-25);
    }
    .option[aria-checked='true'] {
      color: var(--text-color);
      border-color: var(--accent-color);
      background: var(--accent-subtle);
    }
    .foot {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: var(--space-md);
      flex-wrap: wrap;
      padding-top: var(--space-md);
      border-top: 1px solid var(--glass-border);
    }
    .expiry {
      display: flex;
      flex-direction: column;
      gap: var(--space-sm);
    }
    .actions {
      display: flex;
      gap: var(--space-sm);
      margin-left: auto;
    }
    @media (max-width: 480px) {
      .grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class SpotlightComposerComponent implements OnInit {
  @Input({ required: true }) clubId!: string;
  @Output() submitted = new EventEmitter<CreateSpotlightData>();
  @Output() cancelled = new EventEmitter<void>();

  private clubService = inject(ClubService);

  members$: Observable<ClubMember[]> = this.clubService.allMembers$;

  spotlightedUserId = '';
  title = '';
  message = '';
  badge: SpotlightBadge = 'MILESTONE';
  expiresInDays = 7;
  mentionUserIds: string[] = [];

  badges = BADGES;
  expiryOptions = EXPIRY_OPTIONS;

  ngOnInit(): void {
    this.clubService.loadAllMembers(this.clubId);
  }

  get canSubmit(): boolean {
    return !!this.spotlightedUserId && this.title.trim().length > 0;
  }

  onSubmit(): void {
    if (!this.canSubmit) return;
    this.submitted.emit({
      spotlightedUserId: this.spotlightedUserId,
      title: this.title.trim(),
      message: this.message.trim(),
      badge: this.badge,
      mediaIds: [],
      expiresInDays: this.expiresInDays,
      mentionUserIds: this.mentionUserIds,
    });
  }
}
