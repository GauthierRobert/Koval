import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ClubRaceGoalResponse } from '../../../../../../models/club.model';

type Participant = ClubRaceGoalResponse['participants'][number];

/** Overlapping member avatars with a "+n" overflow count. Decorative: callers label the group. */
@Component({
  selector: 'app-participant-stack',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="stack" aria-hidden="true">
      @for (p of participants().slice(0, max()); track p.userId) {
        @if (p.profilePicture) {
          <img class="av" [src]="p.profilePicture" alt="" [title]="p.displayName" />
        } @else {
          <span class="av av--initial" [title]="p.displayName">{{
            p.displayName.charAt(0).toUpperCase()
          }}</span>
        }
      }
      @if (participants().length > max()) {
        <span class="more">+{{ participants().length - max() }}</span>
      }
    </span>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
      }
      .stack {
        display: inline-flex;
        align-items: center;
      }
      .av {
        width: 22px;
        height: 22px;
        border-radius: 50%;
        object-fit: cover;
        box-shadow: 0 0 0 2px var(--surface-color);
        background: var(--surface-color);
      }
      .av + .av {
        margin-left: -6px;
      }
      .av--initial {
        display: grid;
        place-items: center;
        background: var(--overlay-10);
        color: var(--text-muted);
        font-size: var(--text-xs);
        font-weight: var(--weight-semibold);
      }
      .more {
        margin-left: var(--space-sm);
        font-size: var(--text-xs);
        font-weight: var(--weight-semibold);
        color: var(--text-dim);
        font-variant-numeric: tabular-nums;
      }
    `,
  ],
})
export class ParticipantStackComponent {
  readonly participants = input.required<Participant[]>();
  readonly max = input(4);
}
