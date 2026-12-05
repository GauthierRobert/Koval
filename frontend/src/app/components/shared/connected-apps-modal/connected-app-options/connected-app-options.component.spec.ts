import { describe, expect, it, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ConnectedAppSwitchComponent } from './connected-app-options.component';

describe('ConnectedAppSwitchComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ConnectedAppSwitchComponent],
      providers: [provideTranslateService()],
    });
  });

  function render(checked: boolean) {
    const fixture = TestBed.createComponent(ConnectedAppSwitchComponent);
    fixture.componentRef.setInput('labelKey', 'SETTINGS.GARMIN_AUTO_PUSH_WORKOUTS');
    fixture.componentRef.setInput('checked', checked);
    fixture.detectChanges();
    const box = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    const emitted: boolean[] = [];
    fixture.componentInstance.toggled.subscribe((v) => emitted.push(v));
    return { fixture, box, emitted };
  }

  it('asks for the new value but keeps showing the saved one', () => {
    const { box, emitted } = render(false);

    box.click();

    expect(emitted).toEqual([true]);
    expect(box.checked).toBe(false);
  });

  it('shows the new value once the parent passes it', async () => {
    const { fixture, box } = render(false);

    box.click();
    fixture.componentRef.setInput('checked', true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(box.checked).toBe(true);
  });

  it('is disabled while saving', () => {
    const { fixture, box } = render(true);

    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();

    expect(box.disabled).toBe(true);
  });
});
