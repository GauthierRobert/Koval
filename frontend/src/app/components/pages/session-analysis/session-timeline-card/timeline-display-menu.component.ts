import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { TranslatePipe } from '@ngx-translate/core';
import { IconComponent } from '../../../shared/icon/icon.component';

export type RibbonSource = 'laps' | 'auto' | 'off';
export type XMode = 'time' | 'distance';

const POSITIONS: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
  { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -6 },
];

const RIBBON_LABEL: Record<RibbonSource, string> = {
  laps: 'ANALYSIS.CHART.SEG_LAPS',
  auto: 'ANALYSIS.CHART.SEG_AUTO',
  off: 'ANALYSIS.CHART.SEG_OFF',
};

/**
 * The timeline's rarely changed view settings (smoothing, x axis, sections) behind one button
 * that also names the current choices, so they don't take a row of the card.
 */
@Component({
  selector: 'app-timeline-display-menu',
  standalone: true,
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, CdkTrapFocus, TranslatePipe, IconComponent],
  template: `
    <button
      type="button"
      class="display-btn"
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      aria-haspopup="dialog"
      [attr.aria-expanded]="open()"
      (click)="open.set(!open())"
    >
      <svg appIcon="sliders" aria-hidden="true"></svg>
      <span>{{ 'ANALYSIS.CHART.DISPLAY' | translate }}</span>
      <span class="display-summary">
        · {{ smoothing() === 0 ? ('ANALYSIS.CHART.RAW' | translate) : smoothing() + ' s' }}
        @if (hasDistance()) {
          ·
          {{
            (xMode() === 'time' ? 'ANALYSIS.CHART.X_TIME' : 'ANALYSIS.CHART.X_DISTANCE') | translate
          }}
        }
        @if (hasSections() && ribbon() !== 'off') {
          · {{ ribbonLabel() | translate }}
        }
      </span>
    </button>

    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayHasBackdrop]="true"
      cdkConnectedOverlayBackdropClass="cdk-overlay-transparent-backdrop"
      (backdropClick)="open.set(false)"
      (overlayKeydown)="$event.key === 'Escape' && open.set(false)"
      (detach)="open.set(false)"
    >
      <div
        class="ui-menu display-menu"
        role="dialog"
        cdkTrapFocus
        cdkTrapFocusAutoCapture
        [attr.aria-label]="'ANALYSIS.CHART.DISPLAY' | translate"
      >
        <div class="display-group">
          <span class="display-label">{{ 'ANALYSIS.CHART.SMOOTHING' | translate }}</span>
          <div
            class="ui-seg"
            role="group"
            [attr.aria-label]="'ANALYSIS.CHART.SMOOTHING' | translate"
          >
            @for (s of smoothingSteps(); track s) {
              <button
                type="button"
                class="ui-seg__btn"
                [attr.aria-pressed]="smoothing() === s"
                (click)="smoothingChange.emit(s)"
              >
                {{ s === 0 ? ('ANALYSIS.CHART.RAW' | translate) : s + ' s' }}
              </button>
            }
          </div>
        </div>

        @if (hasDistance()) {
          <div class="display-group">
            <span class="display-label">{{ 'ANALYSIS.CHART.X_AXIS' | translate }}</span>
            <div
              class="ui-seg"
              role="group"
              [attr.aria-label]="'ANALYSIS.CHART.X_AXIS' | translate"
            >
              <button
                type="button"
                class="ui-seg__btn"
                [attr.aria-pressed]="xMode() === 'time'"
                (click)="xModeChange.emit('time')"
              >
                {{ 'ANALYSIS.CHART.X_TIME' | translate }}
              </button>
              <button
                type="button"
                class="ui-seg__btn"
                [attr.aria-pressed]="xMode() === 'distance'"
                (click)="xModeChange.emit('distance')"
              >
                {{ 'ANALYSIS.CHART.X_DISTANCE' | translate }}
              </button>
            </div>
          </div>
        }

        @if (hasSections()) {
          <div class="display-group">
            <span class="display-label">{{ 'ANALYSIS.CHART.SEGMENTS' | translate }}</span>
            <div
              class="ui-seg"
              role="group"
              [attr.aria-label]="'ANALYSIS.CHART.SEGMENTS' | translate"
            >
              @if (hasLaps()) {
                <button
                  type="button"
                  class="ui-seg__btn"
                  [attr.aria-pressed]="ribbon() === 'laps'"
                  (click)="ribbonChange.emit('laps')"
                >
                  {{ 'ANALYSIS.CHART.SEG_LAPS' | translate }}
                </button>
              }
              @if (hasAuto()) {
                <button
                  type="button"
                  class="ui-seg__btn"
                  [attr.aria-pressed]="ribbon() === 'auto'"
                  (click)="ribbonChange.emit('auto')"
                >
                  {{ 'ANALYSIS.CHART.SEG_AUTO' | translate }}
                </button>
              }
              <button
                type="button"
                class="ui-seg__btn"
                [attr.aria-pressed]="ribbon() === 'off'"
                (click)="ribbonChange.emit('off')"
              >
                {{ 'ANALYSIS.CHART.SEG_OFF' | translate }}
              </button>
            </div>
          </div>
        }
      </div>
    </ng-template>
  `,
  styleUrl: './timeline-display-menu.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimelineDisplayMenuComponent {
  readonly smoothingSteps = input.required<readonly number[]>();
  readonly smoothing = input.required<number>();
  readonly xMode = input.required<XMode>();
  readonly hasDistance = input(false);
  readonly ribbon = input.required<RibbonSource>();
  readonly hasLaps = input(false);
  readonly hasAuto = input(false);

  readonly smoothingChange = output<number>();
  readonly xModeChange = output<XMode>();
  readonly ribbonChange = output<RibbonSource>();

  readonly positions = POSITIONS;
  readonly open = signal(false);

  readonly hasSections = computed(() => this.hasLaps() || this.hasAuto());
  readonly ribbonLabel = computed(() => RIBBON_LABEL[this.ribbon()]);
}
