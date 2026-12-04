import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { SetMark } from '../set-brackets.util';

/**
 * One bar's slice of a set bracket in the workout chart. Rendered inside a bar wrapper; the first
 * bar of a set also carries the set's label, clipped before the next bracket on its row.
 */
@Component({
  selector: 'app-set-mark',
  standalone: true,
  templateUrl: './set-mark.component.html',
  styleUrl: './set-mark.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SetMarkComponent {
  @Input({ required: true }) mark!: SetMark;

  get labelMaxWidth(): string | null {
    return this.mark.labelRoomPct === null ? null : `calc(${this.mark.labelRoomPct}% - 8px)`;
  }
}
