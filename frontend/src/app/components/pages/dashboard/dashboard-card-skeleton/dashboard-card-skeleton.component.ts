import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

export type DashboardCardSkeletonVariant =
  'focus' | 'readiness' | 'week' | 'load' | 'activity' | 'goal' | 'clubs';

/** Placeholder with the shape of a dashboard card, shown while that card's data loads. */
@Component({
  selector: 'app-dashboard-card-skeleton',
  standalone: true,
  template: `
    <div class="dsk glass" [attr.data-variant]="variant" aria-busy="true">
      <div class="dsk-head" aria-hidden="true">
        <span class="skeleton skeleton-cell--sm dsk-label"></span>
        <span class="skeleton skeleton-cell--sm dsk-link"></span>
      </div>
      @switch (variant) {
        @case ('focus') {
          <div class="dsk-stack" aria-hidden="true">
            <span class="skeleton dsk-title"></span>
            <span class="skeleton skeleton-cell--sm dsk-line"></span>
          </div>
          <span class="skeleton skeleton-block--md dsk-band" aria-hidden="true"></span>
          <div class="dsk-stats" aria-hidden="true">
            @for (i of four; track i) {
              <span class="skeleton skeleton-cell dsk-stat"></span>
            }
          </div>
          <div class="dsk-actions" aria-hidden="true">
            <span class="skeleton skeleton-block--md dsk-btn"></span>
            <span class="skeleton skeleton-block--md dsk-btn"></span>
          </div>
        }
        @case ('readiness') {
          <div class="dsk-gauge-row" aria-hidden="true">
            <span class="skeleton dsk-gauge"></span>
            <div class="dsk-stack dsk-grow">
              <span class="skeleton skeleton-cell dsk-w-60"></span>
              <span class="skeleton skeleton-cell--sm"></span>
              <span class="skeleton skeleton-cell--sm dsk-w-80"></span>
            </div>
          </div>
          <div class="dsk-tiles dsk-tiles--two" aria-hidden="true">
            @for (i of two; track i) {
              <span class="skeleton skeleton-block--md dsk-tile"></span>
            }
          </div>
        }
        @case ('week') {
          <span class="skeleton dsk-bar" aria-hidden="true"></span>
          <div class="dsk-days" aria-hidden="true">
            @for (i of seven; track i) {
              <span class="skeleton skeleton-block--md dsk-day"></span>
            }
          </div>
        }
        @case ('load') {
          <span class="skeleton skeleton-block--md dsk-chart" aria-hidden="true"></span>
        }
        @case ('activity') {
          <div class="dsk-gauge-row" aria-hidden="true">
            <span class="skeleton skeleton-block--md dsk-avatar"></span>
            <span class="skeleton skeleton-cell dsk-w-60"></span>
          </div>
          <span class="skeleton skeleton-block--md dsk-spark" aria-hidden="true"></span>
          <div class="dsk-tiles" aria-hidden="true">
            @for (i of three; track i) {
              <span class="skeleton skeleton-block--md dsk-tile"></span>
            }
          </div>
          <span class="skeleton skeleton-block--md dsk-btn dsk-btn--full" aria-hidden="true"></span>
        }
        @case ('goal') {
          <span class="skeleton dsk-count" aria-hidden="true"></span>
          <div class="dsk-stack" aria-hidden="true">
            <span class="skeleton skeleton-cell dsk-w-60"></span>
            <span class="skeleton skeleton-cell--sm dsk-w-80"></span>
          </div>
        }
        @case ('clubs') {
          @for (i of three; track i) {
            <div class="dsk-gauge-row" aria-hidden="true">
              <span class="skeleton dsk-avatar dsk-avatar--round"></span>
              <div class="dsk-stack dsk-grow">
                <span class="skeleton skeleton-cell--sm dsk-w-60"></span>
                <span class="skeleton skeleton-cell--sm dsk-w-40"></span>
              </div>
            </div>
          }
        }
      }
    </div>
  `,
  styleUrl: './dashboard-card-skeleton.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardCardSkeletonComponent {
  @Input({ required: true }) variant!: DashboardCardSkeletonVariant;

  readonly two = [0, 1];
  readonly three = [0, 1, 2];
  readonly four = [0, 1, 2, 3];
  readonly seven = [0, 1, 2, 3, 4, 5, 6];
}
