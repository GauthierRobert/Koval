import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';

export interface SetCreateOptions {
  reps: number;
  noRest: boolean;
  restDuration: number;
  restIntensity: number;
  passiveRest: boolean;
}

/** Inline form that turns the ticked blocks into a repeating set. */
@Component({
  selector: 'app-set-create-form',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
  templateUrl: './set-create-form.component.html',
  styleUrl: './set-create-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SetCreateFormComponent {
  @Input() selectedCount = 0;
  @Output() create = new EventEmitter<SetCreateOptions>();
  @Output() cancelled = new EventEmitter<void>();

  reps = 3;
  noRest = false;
  restDuration = 120;
  restIntensity = 60;
  passiveRest = false;

  setMode(mode: 'none' | 'active' | 'passive'): void {
    this.noRest = mode === 'none';
    this.passiveRest = mode === 'passive';
  }

  submit(): void {
    this.create.emit({
      reps: Math.max(1, this.reps || 1),
      noRest: this.noRest,
      restDuration: this.restDuration,
      restIntensity: this.restIntensity,
      passiveRest: this.passiveRest,
    });
  }
}
