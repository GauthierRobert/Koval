import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SavedChart } from '../../../../../services/performance-analytics.service';

/**
 * The charts the athlete kept: one click re-opens a chart, and the current one can be saved
 * under a name.
 */
@Component({
  selector: 'app-explorer-saved-charts',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './explorer-saved-charts.component.html',
  styleUrl: './explorer-saved-charts.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExplorerSavedChartsComponent {
  readonly charts = input<SavedChart[]>([]);
  /** Name proposed when saving the current chart. */
  readonly suggestedName = input('');
  readonly saving = input(false);
  readonly apply = output<SavedChart>();
  readonly remove = output<SavedChart>();
  readonly save = output<string>();

  /** Local UI state: the name field is open. */
  readonly naming = signal(false);

  startSaving(): void {
    this.naming.set(true);
  }

  submit(name: string): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    this.save.emit(trimmed.slice(0, 80));
    this.naming.set(false);
  }
}
