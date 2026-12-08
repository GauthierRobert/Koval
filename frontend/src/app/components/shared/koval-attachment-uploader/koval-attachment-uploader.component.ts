import { TranslatePipe } from '@ngx-translate/core';
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { MediaService } from '../../../services/media.service';
import { ConfirmUploadResponse, MediaPurpose } from '../../../models/media.model';

import { IconComponent } from '../icon/icon.component';

interface AttachmentItem {
  fileName: string;
  contentType: string;
  sizeBytes: number;
  status: 'pending' | 'uploading' | 'done' | 'failed';
  mediaId?: string;
  error?: string;
}

const DEFAULT_ACCEPT =
  'image/jpeg,image/png,image/webp,image/heic,image/gif,application/pdf,' +
  'application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,' +
  'application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,' +
  'application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,' +
  'text/plain,text/csv';

/**
 * Generic file uploader. Handles images and documents (PDF, doc, xls, ppt, txt, csv).
 *
 * Each picked file goes through the standard 3-step upload pipeline; the host
 * receives confirmed mediaIds via the {@code attached} output.
 */
@Component({
  selector: 'koval-attachment-uploader',
  imports: [IconComponent, TranslatePipe],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="kau">
      <button
        type="button"
        class="kau-btn"
        [disabled]="atLimit()"
        (click)="!atLimit() && fileInput.click()"
      >
        <svg appIcon="paperclip" width="14" height="14" stroke-width="2" aria-hidden="true"></svg>
        <span>{{ buttonLabel() }}</span>
      </button>
      <input
        #fileInput
        type="file"
        hidden
        multiple
        [attr.accept]="accept()"
        (change)="onFiles($event)"
      />

      @if (files().length > 0) {
        <ul class="kau-list">
          @for (f of files(); track $index; let i = $index) {
            <li class="kau-chip" [class.failed]="f.status === 'failed'">
              <span class="kau-icon" [attr.data-kind]="iconKind(f.contentType)">
                @if (iconKind(f.contentType) === 'image') {
                  <svg
                    appIcon="image"
                    width="14"
                    height="14"
                    stroke-width="2"
                    aria-hidden="true"
                  ></svg>
                } @else {
                  <svg
                    appIcon="file"
                    width="14"
                    height="14"
                    stroke-width="2"
                    aria-hidden="true"
                  ></svg>
                }
              </span>
              <span class="kau-name" [title]="f.fileName">{{ f.fileName }}</span>
              <span class="kau-size">{{ formatSize(f.sizeBytes) }}</span>
              <span class="kau-status" [class]="f.status">
                @switch (f.status) {
                  @case ('uploading') {
                    …
                  }
                  @case ('done') {
                    ✓
                  }
                  @case ('failed') {
                    !
                  }
                }
              </span>
              <button
                type="button"
                class="kau-remove"
                (click)="remove(i)"
                [attr.aria-label]="'COMMON.REMOVE' | translate"
              >
                <svg
                  appIcon="close"
                  width="12"
                  height="12"
                  stroke-width="2"
                  aria-hidden="true"
                ></svg>
              </button>
            </li>
          }
        </ul>
      }
    </div>
  `,
  styles: [
    `
      .kau {
        display: flex;
        flex-direction: column;
        gap: var(--space-sm);
      }
      .kau-btn {
        display: inline-flex;
        align-items: center;
        gap: var(--space-xs);
        background: var(--overlay-5);
        color: var(--text-color);
        border: none;
        border-radius: var(--radius-sm);
        padding: var(--space-xs) var(--space-md);
        font-size: var(--text-xs);
        font-weight: var(--weight-semibold);
        cursor: pointer;
        align-self: flex-start;
      }
      .kau-btn:hover:not(:disabled) {
        color: var(--accent-text);
      }
      .kau-btn:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }
      .kau-list {
        list-style: none;
        padding: 0;
        margin: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-xs);
      }
      .kau-chip {
        display: flex;
        align-items: center;
        gap: var(--space-sm);
        background: var(--overlay-5);
        border: 1px solid transparent;
        border-radius: var(--radius-sm);
        padding: var(--space-xs) var(--space-sm);
        font-size: var(--text-xs);
      }
      .kau-chip.failed {
        border-color: var(--danger-color);
      }
      .kau-icon {
        color: var(--text-muted);
        flex-shrink: 0;
        display: inline-flex;
      }
      .kau-icon[data-kind='image'] {
        color: var(--accent-text);
      }
      .kau-name {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--text-color);
      }
      .kau-size {
        color: var(--text-muted);
        font-family: var(--font-mono);
        font-size: var(--text-xs);
        flex-shrink: 0;
      }
      .kau-status {
        font-family: var(--font-mono);
        font-size: var(--text-sm);
        flex-shrink: 0;
      }
      .kau-status.uploading {
        color: var(--text-muted);
      }
      .kau-status.done {
        color: var(--success-color);
      }
      .kau-status.failed {
        color: var(--danger-color);
      }
      .kau-remove {
        background: none;
        border: none;
        color: var(--text-muted);
        cursor: pointer;
        padding: 0;
        display: inline-flex;
        align-items: center;
        flex-shrink: 0;
      }
      .kau-remove:hover {
        color: var(--danger-color);
      }
    `,
  ],
})
export class KovalAttachmentUploaderComponent {
  readonly purpose = input.required<MediaPurpose>();
  readonly clubId = input<string | null>(null);
  readonly maxFiles = input<number>(5);
  readonly accept = input<string>(DEFAULT_ACCEPT);
  readonly label = input<string>('Attach files');

  /** Emits the live list of confirmed mediaIds whenever it changes. */
  readonly attached = output<string[]>();

  readonly files = signal<AttachmentItem[]>([]);

  private mediaService = inject(MediaService);

  atLimit(): boolean {
    return this.files().filter((f) => f.status !== 'failed').length >= this.maxFiles();
  }

  buttonLabel(): string {
    return this.atLimit() ? `${this.label()} (max ${this.maxFiles()})` : this.label();
  }

  iconKind(contentType: string): 'image' | 'doc' {
    return contentType.startsWith('image/') ? 'image' : 'doc';
  }

  formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  onFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files) return;
    this.handleFiles(Array.from(input.files));
    input.value = '';
  }

  remove(index: number): void {
    this.files.update((arr) => arr.filter((_, i) => i !== index));
    this.emitConfirmed();
  }

  /** Reset state — host calls this after successfully posting. */
  reset(): void {
    this.files.set([]);
    this.emitConfirmed();
  }

  private async handleFiles(picked: File[]): Promise<void> {
    const remaining = this.maxFiles() - this.files().filter((f) => f.status !== 'failed').length;
    const accepted = picked.slice(0, Math.max(0, remaining));
    for (const file of accepted) {
      const tracker: AttachmentItem = {
        fileName: file.name,
        contentType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        status: 'uploading',
      };
      this.files.update((arr) => [...arr, tracker]);
      try {
        const result: ConfirmUploadResponse = await this.mediaService.upload(file, {
          purpose: this.purpose(),
          clubId: this.clubId(),
        });
        this.updateTracker(tracker, (t) => {
          t.mediaId = result.mediaId;
          t.status = 'done';
        });
        this.emitConfirmed();
      } catch (err) {
        this.updateTracker(tracker, (t) => {
          t.status = 'failed';
          t.error = err instanceof Error ? err.message : String(err);
        });
      }
    }
  }

  private emitConfirmed(): void {
    const ids = this.files()
      .filter((f) => f.status === 'done' && f.mediaId)
      .map((f) => f.mediaId!);
    this.attached.emit(ids);
  }

  private updateTracker(tracker: AttachmentItem, mutate: (t: AttachmentItem) => void): void {
    this.files.update((arr) => {
      const idx = arr.indexOf(tracker);
      if (idx === -1) return arr;
      const copy = [...arr];
      const updated = { ...tracker };
      mutate(updated);
      copy[idx] = updated;
      return copy;
    });
  }
}
