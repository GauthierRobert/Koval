import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalShellComponent } from '../../../../../../shared/modal-shell/modal-shell.component';
import { SaveErrorComponent } from '../../../../../../shared/save-error/save-error.component';
import {
  ClubTestIteration,
  ClubTestResult,
  ReferenceUpdateRule,
} from '../../../../../../../services/club-test.service';
import { targetLabelKey } from '../test-display.utils';

@Component({
  selector: 'app-apply-references-confirm-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe, ModalShellComponent, SaveErrorComponent],
  templateUrl: './apply-references-confirm-modal.component.html',
  styleUrl: './apply-references-confirm-modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApplyReferencesConfirmModalComponent implements OnInit {
  @Input() iteration!: ClubTestIteration;
  @Input() result!: ClubTestResult;
  /** The athlete saves their own values (else a coach does, for someone else). */
  @Input() own = false;
  @Input() saving = false;
  @Input() saveError: unknown = null;
  @Output() cancelled = new EventEmitter<void>();
  @Output() confirm = new EventEmitter<string[]>();

  selected = new Set<string>();
  nothingPicked = false;

  ngOnInit(): void {
    // Default-select every rule that has a successfully computed reference.
    for (const r of this.iteration.referenceUpdates) {
      if (this.result.computedReferences[r.id] !== undefined) {
        this.selected.add(r.id);
      }
    }
  }

  isSelected(ruleId: string): boolean {
    return this.selected.has(ruleId);
  }

  toggle(ruleId: string): void {
    if (this.selected.has(ruleId)) this.selected.delete(ruleId);
    else this.selected.add(ruleId);
    this.nothingPicked = false;
  }

  computedFor(ruleId: string): number | undefined {
    return this.result.computedReferences[ruleId];
  }

  rules(): ReferenceUpdateRule[] {
    return this.iteration.referenceUpdates;
  }

  targetLabelKey(t: string): string {
    return targetLabelKey(t);
  }

  apply(): void {
    if (this.saving) return;
    this.nothingPicked = this.selected.size === 0;
    if (this.nothingPicked) return;
    this.confirm.emit(Array.from(this.selected));
  }
}
