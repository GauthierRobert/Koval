import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { SessionAnalysisStore } from '../session-analysis.store';
import { DecouplingPanelComponent } from './decoupling-panel.component';
import { CadencePanelComponent } from './cadence-panel.component';

/** Endurance deep-dive: aerobic decoupling and cadence distribution. */
@Component({
  selector: 'app-endurance-tab',
  standalone: true,
  imports: [AsyncPipe, DecouplingPanelComponent, CadencePanelComponent],
  template: `
    @if (store.decoupling$ | async; as d) {
      <app-decoupling-panel [data]="d" />
    }
    @if (store.cadence$ | async; as c) {
      <app-cadence-panel [data]="c" />
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-md);
      container: endurance / inline-size;
    }
    @container endurance (min-width: 960px) {
      :host {
        grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
        align-items: start;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnduranceTabComponent {
  readonly store = inject(SessionAnalysisStore);
  readonly sport = input<string>('CYCLING');
}
