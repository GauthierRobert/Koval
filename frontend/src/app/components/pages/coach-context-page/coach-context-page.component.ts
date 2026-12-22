import { ChangeDetectionStrategy, Component, inject, OnInit, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { ContextService } from '../../../services/context.service';
import {
  COACH_PHILOSOPHY_SECTIONS,
  COACH_PHILOSOPHY_SECTION_GUIDANCE,
  ContextSections,
} from '../../../models/context.model';
import { ConfirmLeave } from '../../../guards/confirm-leave.guard';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { ContextEditorComponent } from '../../shared/context-editor/context-editor.component';

/**
 * Standalone page for the coach's own coaching philosophy. Reached from the Coaching nav dropdown
 * (coach-only). The athlete self-context — which a coach also has, since they train themselves —
 * lives on the separate Training → Context page. Reuses {@link ContextEditorComponent} and the
 * shared {@link ContextService}.
 */
@Component({
  selector: 'app-coach-context-page',
  standalone: true,
  imports: [CommonModule, TranslatePipe, ContextEditorComponent, LoadErrorComponent],
  templateUrl: './coach-context-page.component.html',
  styleUrl: './coach-context-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoachContextPageComponent implements OnInit, ConfirmLeave {
  private contextService = inject(ContextService);
  private readonly translate = inject(TranslateService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly editor = viewChild(ContextEditorComponent);

  readonly coachSections = COACH_PHILOSOPHY_SECTIONS;
  readonly coachGuidance = COACH_PHILOSOPHY_SECTION_GUIDANCE;

  myCoachContext$ = this.contextService.myCoachContext$;
  loading$ = this.contextService.coachLoading$;

  private savingSubject = new BehaviorSubject<boolean>(false);
  saving$ = this.savingSubject.asObservable();

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.contextService.loadMyCoachContext();
  }

  /** Asked by the route before leaving: typed text is only stored with "Save". */
  confirmLeave(): boolean | Promise<boolean> {
    if (!this.editor()?.dirty) return true;
    return this.confirmDialog.ask({
      message: this.translate.instant('BUILDER.LEAVE_CONFIRM') as string,
      confirmLabel: this.translate.instant('COMMON.LEAVE') as string,
      danger: true,
    });
  }

  onSaveContext(sections: ContextSections): void {
    this.savingSubject.next(true);
    this.contextService.saveMyCoachContext(sections).subscribe({
      next: () => this.savingSubject.next(false),
      error: () => this.savingSubject.next(false),
    });
  }
}
