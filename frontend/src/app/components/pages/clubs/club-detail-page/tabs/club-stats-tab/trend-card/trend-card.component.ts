import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TrendCard } from './trend-cards';

/** One club figure with its last four weeks as bars. */
@Component({
  selector: 'app-trend-card',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './trend-card.component.html',
  styleUrl: './trend-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrendCardComponent {
  readonly card = input.required<TrendCard>();
}
