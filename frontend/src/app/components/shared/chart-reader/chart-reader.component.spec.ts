import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ChartReaderComponent, readerIndex } from './chart-reader.component';

describe('readerIndex', () => {
  it('starts where the chart says, then goes point by point and stays inside', () => {
    expect(readerIndex('ArrowRight', null, 50, 30)).toBe(30);
    expect(readerIndex('ArrowRight', 30, 50)).toBe(31);
    expect(readerIndex('ArrowLeft', 0, 50)).toBe(0);
    expect(readerIndex('ArrowRight', 49, 50)).toBe(49);
  });

  it('jumps a tenth of the chart, or to its ends', () => {
    expect(readerIndex('PageUp', 10, 50)).toBe(15);
    expect(readerIndex('PageDown', 10, 50)).toBe(5);
    expect(readerIndex('Home', 10, 50)).toBe(0);
    expect(readerIndex('End', null, 50)).toBe(49);
  });

  it('leaves other keys and empty charts alone', () => {
    expect(readerIndex('Tab', 3, 50)).toBeNull();
    expect(readerIndex('ArrowRight', null, 0)).toBeNull();
  });
});

@Component({
  standalone: true,
  imports: [ChartReaderComponent],
  template: `<app-chart-reader
    label="Best power"
    summary="From 900 W to 200 W"
    [count]="3"
    [index]="at()"
    [reading]="at() === null ? null : 'Point ' + at()"
    (indexChange)="at.set($event)"
  />`,
})
class HostComponent {
  readonly at = signal<number | null>(null);
}

describe('ChartReaderComponent', () => {
  it('says the summary, then the point the arrows reach, and lets go with Escape', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const slider: HTMLElement = fixture.nativeElement.querySelector('[role=slider]');
    const press = (key: string) => {
      slider.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      fixture.detectChanges();
      return slider.getAttribute('aria-valuetext');
    };
    expect(slider.getAttribute('aria-label')).toBe('Best power');
    expect(slider.getAttribute('aria-valuetext')).toBe('From 900 W to 200 W');
    expect(press('ArrowRight')).toBe('Point 0');
    expect(press('End')).toBe('Point 2');
    expect(slider.getAttribute('aria-valuenow')).toBe('3');
    expect(press('Escape')).toBe('From 900 W to 200 W');
  });
});
