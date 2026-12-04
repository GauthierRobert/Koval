import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { FriLevel } from '../power-profile.utils';

export interface FtpSuggestion {
  ftp: number;
  twentyMinWatts: number;
  date: string;
}

/** What the curve says: a better FTP when the data shows one, CP and W′, fatigue resistance. */
@Component({
  selector: 'app-power-insights',
  standalone: true,
  imports: [DecimalPipe, RouterLink, TranslatePipe],
  templateUrl: './power-insights.component.html',
  styleUrl: './power-insights.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PowerInsightsComponent {
  readonly suggestion = input<FtpSuggestion | null>(null);
  readonly currentFtp = input<number | null>(null);
  readonly criticalPower = input<{ cp: number; wPrimeKj: number } | null>(null);
  readonly fri = input<{ ratio: number; level: FriLevel } | null>(null);
}
