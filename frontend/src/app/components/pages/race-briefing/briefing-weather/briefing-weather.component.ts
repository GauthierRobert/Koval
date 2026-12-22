import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { BriefingWeather } from '../../../../services/race.service';
import { raceHours, weatherKind, weatherSummary } from '../briefing-utils';
import { TimeOfDayPipe } from '../../../shared/format/when.pipes';
import { IconComponent } from '../../../shared/icon/icon.component';
import { WindArrowComponent } from '../../../shared/wind-arrow/wind-arrow.component';
import { UiIconName } from '../../../shared/icon/ui-icon.shapes';

/** Icon per weather kind; anything else (rain, showers…) falls back to `rain`. */
const WEATHER_ICONS: Partial<Record<string, UiIconName>> = {
  clear: 'sun',
  partly: 'cloud-sun',
  cloudy: 'cloud',
  fog: 'fog',
  snow: 'snow',
  storm: 'storm',
};

/** Race-day forecast: a three-figure summary, then the hour-by-hour strip. */
@Component({
  selector: 'app-briefing-weather',
  standalone: true,
  imports: [IconComponent, DecimalPipe, TimeOfDayPipe, TranslatePipe, WindArrowComponent],
  templateUrl: './briefing-weather.component.html',
  styleUrl: './briefing-weather.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BriefingWeatherComponent {
  readonly weather = input.required<BriefingWeather>();
  protected readonly weatherIcons = WEATHER_ICONS;

  readonly hours = computed(() =>
    raceHours(this.weather().hourly).map((h) => ({ ...h, kind: weatherKind(h.weatherCode) })),
  );
  readonly summary = computed(() => weatherSummary(this.hours()));
}
