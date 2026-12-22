import { ChangeDetectionStrategy, Component, inject, OnInit, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { ContextService } from '../../../services/context.service';
import {
  ATHLETE_CONTEXT_SECTIONS,
  ATHLETE_CONTEXT_SECTION_GUIDANCE,
  ContextSections,
} from '../../../models/context.model';
import { ConfirmLeave } from '../../../guards/confirm-leave.guard';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';
import { ContextEditorComponent } from '../../shared/context-editor/context-editor.component';

/**
 * Standalone page for the caller's own athlete self-context. Reached from the Training nav
 * dropdown. Always shows the athlete context regardless of role — a coach is also an athlete who
 * trains themselves; their coaching philosophy lives on the separate Coach Context page. Reuses
 * {@link ContextEditorComponent} and the shared {@link ContextService}.
 */
@Component({
  selector: 'app-context-page',
  standalone: true,
  imports: [CommonModule, TranslatePipe, ContextEditorComponent, LoadErrorComponent],
  templateUrl: './context-page.component.html',
  styleUrl: './context-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContextPageComponent implements OnInit, ConfirmLeave {
  private contextService = inject(ContextService);
  private readonly translate = inject(TranslateService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly editor = viewChild(ContextEditorComponent);

  readonly athleteSections = ATHLETE_CONTEXT_SECTIONS;
  readonly athleteGuidance = ATHLETE_CONTEXT_SECTION_GUIDANCE;

  myContext$ = this.contextService.myContext$;
  loading$ = this.contextService.loading$;

  private savingSubject = new BehaviorSubject<boolean>(false);
  saving$ = this.savingSubject.asObservable();

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.contextService.loadMyContext();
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
    this.contextService.saveMyContext(sections).subscribe({
      next: () => this.savingSubject.next(false),
      error: () => this.savingSubject.next(false),
    });
  }
}
