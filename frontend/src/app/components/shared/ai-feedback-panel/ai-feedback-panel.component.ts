import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { toObservable } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { of } from 'rxjs';
import { catchError, startWith, switchMap } from 'rxjs/operators';
import { AiAnalysis } from '../../../models/ai-analysis.model';
import { AiAnalysisService } from '../../../services/ai-analysis.service';
import { DayTimePipe } from '../format/when.pipes';

/** From this length the text is folded under its summary and highlights. */
const LONG_BODY = 280;

/**
 * What the athlete's (or coach's) connected AI assistant wrote about a session. Most sessions
 * have nothing, so it takes no room while loading, when empty or when loading fails.
 */
@Component({
  selector: 'app-ai-feedback-panel',
  standalone: true,
  imports: [AsyncPipe, DayTimePipe, TranslatePipe],
  templateUrl: './ai-feedback-panel.component.html',
  styleUrl: './ai-feedback-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiFeedbackPanelComponent {
  private readonly analyses = inject(AiAnalysisService);

  readonly sessionId = input.required<string>();
  readonly longBody = LONG_BODY;

  readonly items$ = toObservable(this.sessionId).pipe(
    switchMap((id) =>
      (id ? this.analyses.listForSession$(id) : of<AiAnalysis[]>([])).pipe(
        startWith<AiAnalysis[]>([]),
        catchError(() => of<AiAnalysis[]>([])),
      ),
    ),
  );
}
