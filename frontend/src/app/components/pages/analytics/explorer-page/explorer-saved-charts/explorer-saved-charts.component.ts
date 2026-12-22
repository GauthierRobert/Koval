import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../../shared/icon/icon.component';
import { SavedChart } from '../../../../../services/performance-analytics.service';

/** The charts the athlete kept, on one row: a click re-opens a chart, the cross deletes it. */
@Component({
  selector: 'app-explorer-saved-charts',
  standalone: true,
  imports: [TranslatePipe, IconComponent],
  templateUrl: './explorer-saved-charts.component.html',
  styleUrl: './explorer-saved-charts.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExplorerSavedChartsComponent {
  readonly charts = input<SavedChart[]>([]);
  /** The saved chart currently on screen, if any. */
  readonly openId = input<string | null>(null);
  readonly apply = output<SavedChart>();
  readonly remove = output<SavedChart>();
}
