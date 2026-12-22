import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { RpeScaleComponent } from './rpe-scale.component';

describe('RpeScaleComponent', () => {
  it('is one radio group: a single Tab stop, and the arrows pick the next step', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(RpeScaleComponent);
    const picked: number[] = [];
    fixture.componentInstance.valueChange.subscribe((n) => picked.push(n));
    fixture.componentRef.setInput('value', 6);
    fixture.detectChanges();

    const radios = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        '[role="radiogroup"] [role="radio"]',
      ),
    ];
    expect(radios).toHaveLength(10);
    expect(radios.filter((r) => r.tabIndex === 0)).toEqual([radios[5]]);
    expect(radios[5].getAttribute('aria-checked')).toBe('true');

    radios[5].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(picked).toEqual([7]);
  });
});
