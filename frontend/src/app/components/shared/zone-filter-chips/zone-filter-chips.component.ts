import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface ZoneChip {
  label: string;
  color: string;
}

/** Compact zone-filter strip reused above charts and inside block-breakdown. */
@Component({
  selector: 'app-zone-filter-chips',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (chips.length > 1) {
      <div class="zone-filter-chips" [class.dense]="dense">
        @for (chip of chips; track chip.label) {
          <button
            type="button"
            class="zone-chip"
            [class.zone-chip--active]="isActive(chip.label)"
            [style.--chip-color]="chip.color"
            [attr.aria-pressed]="isActive(chip.label)"
            (click)="toggled.emit(chip.label)"
          >
            {{ chip.label }}
          </button>
        }
      </div>
    }
  `,
  styles: [
    `
      .zone-filter-chips {
        display: flex;
        gap: var(--space-xs);
        flex-wrap: wrap;
        align-items: center;
      }
      .zone-chip {
        display: inline-flex;
        align-items: center;
        gap: var(--space-xs);
        height: 32px;
        box-sizing: border-box;
        background: var(--overlay-5);
        border: none;
        color: var(--text-muted);
        padding: 0 var(--space-sm);
        border-radius: var(--radius-sm);
        font-size: var(--text-sm);
        font-weight: var(--weight-semibold);
        cursor: pointer;
        transition: all var(--transition-fast);
      }
      .zone-chip::before {
        content: '';
        width: 8px;
        height: 8px;
        border-radius: 2px;
        background: var(--chip-color, var(--text-muted));
      }
      .zone-chip--active {
        background: var(--overlay-10);
        box-shadow: inset 0 0 0 1px var(--text-muted);
        color: var(--text-color);
      }
      .dense .zone-chip {
        height: 28px;
        padding: 0 var(--space-sm);
        font-size: var(--text-xs);
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZoneFilterChipsComponent {
  @Input() chips: ZoneChip[] = [];
  @Input() active: Set<string> = new Set();
  @Input() dense = false;

  @Output() toggled = new EventEmitter<string>();
  @Output() cleared = new EventEmitter<void>();

  isActive(label: string): boolean {
    return this.active.size === 0 || this.active.has(label);
  }
}
