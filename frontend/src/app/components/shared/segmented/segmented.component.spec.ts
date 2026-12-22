import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { SegmentedComponent } from './segmented.component';

describe('SegmentedComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideTranslateService()] }));

  function create() {
    const fixture = TestBed.createComponent(SegmentedComponent<string>);
    fixture.componentRef.setInput('options', [
      { value: 'week', label: 'Week' },
      { value: 'month', label: 'Month' },
    ]);
    fixture.componentRef.setInput('value', 'week');
    fixture.componentRef.setInput('label', 'View');
    fixture.detectChanges();
    const chosen: string[] = [];
    fixture.componentInstance.valueChange.subscribe((v) => chosen.push(v));
    const radios = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]'),
    ];
    return { radios, chosen };
  }

  it('is a radio group with one Tab stop on the chosen segment', () => {
    const { radios } = create();
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    expect(radios.map((r) => r.getAttribute('tabindex'))).toEqual(['0', '-1']);
  });

  it('emits only when the choice changes', () => {
    const { radios, chosen } = create();
    radios[0].click();
    expect(chosen).toEqual([]);
    radios[1].click();
    expect(chosen).toEqual(['month']);
  });
});
