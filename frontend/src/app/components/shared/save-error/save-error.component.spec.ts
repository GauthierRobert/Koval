import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { ErrorToastService } from '../../../services/error-toast.service';
import { SaveErrorComponent } from './save-error.component';

describe('SaveErrorComponent', () => {
  function create() {
    const dismissMessage = vi.fn();
    TestBed.configureTestingModule({
      imports: [SaveErrorComponent],
      providers: [
        provideTranslateService(),
        { provide: ErrorToastService, useValue: { dismissMessage } },
      ],
    });
    const fixture = TestBed.createComponent(SaveErrorComponent);
    const host = fixture.nativeElement as HTMLElement;
    const scrollIntoView = vi.fn();
    host.scrollIntoView = scrollIntoView;
    return { fixture, host, dismissMessage, scrollIntoView };
  }

  it('shows nothing while there is no error', async () => {
    const { fixture, host, scrollIntoView } = create();
    await fixture.whenStable();
    expect(host.querySelector('[role=alert]')).toBeNull();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('says the failure once, where it can be seen', async () => {
    const { fixture, host, dismissMessage, scrollIntoView } = create();
    fixture.componentRef.setInput('error', { status: 503 });
    await fixture.whenStable();
    expect(host.querySelector('[role=alert]')?.textContent).toBeTruthy();
    expect(dismissMessage).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
  });

  it('prefers the text of the dialog', async () => {
    const { fixture, host } = create();
    fixture.componentRef.setInput('message', 'This code does not work');
    await fixture.whenStable();
    expect(host.textContent).toContain('This code does not work');
  });
});
