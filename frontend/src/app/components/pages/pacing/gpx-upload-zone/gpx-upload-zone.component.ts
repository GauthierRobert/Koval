import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import {
  gpxAcceptAttribute,
  GpxCourse,
  GpxErrorCode,
  GpxFileError,
  readGpxCourse,
} from '../gpx-course.util';

import { IconComponent } from '../../../shared/icon/icon.component';

let nextId = 0;

/**
 * One course file picker. The file input sits inside a <label>, so a tap opens the native
 * picker on every phone (no programmatic click on a hidden input). The file is read in the
 * browser: the athlete sees distance and climb right away, and a wrong file is refused here.
 */
@Component({
  selector: 'app-gpx-upload-zone',
  standalone: true,
  imports: [IconComponent, DecimalPipe, TranslatePipe],
  templateUrl: './gpx-upload-zone.component.html',
  styleUrl: './gpx-upload-zone.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GpxUploadZoneComponent {
  readonly label = input('');
  readonly course = input<GpxCourse | null>(null);
  readonly loops = input(1);
  readonly showLoops = input(true);
  /** Name used in data-testid / ids, e.g. "bike". */
  readonly kind = input('course');

  readonly courseSelected = output<GpxCourse>();
  readonly loopsChange = output<number>();

  readonly inputId = `gpx-input-${nextId++}`;
  readonly accept = gpxAcceptAttribute();
  readonly dragging = signal(false);
  readonly reading = signal(false);
  readonly error = signal<GpxErrorCode | null>(null);

  readonly totalKm = computed(() => {
    const c = this.course();
    return c ? c.distanceKm * Math.max(1, this.loops()) : 0;
  });

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  onDragLeave(): void {
    this.dragging.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) this.load(file);
  }

  onFileInput(event: Event): void {
    const el = event.target as HTMLInputElement;
    const file = el.files?.[0];
    // Reset so picking the same file again still fires `change`.
    el.value = '';
    if (file) this.load(file);
  }

  stepLoops(delta: number): void {
    this.setLoops(this.loops() + delta);
  }

  setLoops(value: number | string): void {
    const n = Math.round(Number(value));
    if (Number.isFinite(n)) this.loopsChange.emit(Math.min(50, Math.max(1, n)));
  }

  private async load(file: File): Promise<void> {
    this.reading.set(true);
    this.error.set(null);
    try {
      this.courseSelected.emit(await readGpxCourse(file, this.kind() === 'run' ? 'run' : 'bike'));
    } catch (e) {
      this.error.set(e instanceof GpxFileError ? e.code : 'UNREADABLE');
    } finally {
      this.reading.set(false);
    }
  }
}
