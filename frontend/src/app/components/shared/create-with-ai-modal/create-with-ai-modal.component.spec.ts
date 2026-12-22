import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CreateWithAiFormComponent } from './create-with-ai-modal.component';
import { AIActionService, AIActionType } from '../../../services/ai-action.service';
import { ZoneService } from '../../../services/zone.service';

describe('CreateWithAiFormComponent', () => {
  const executeAction = vi.fn();
  const systems = [
    { id: 'z1', sportType: 'CYCLING', defaultForSport: true },
    { id: 'z2', sportType: 'RUNNING', defaultForSport: false },
  ];
  let fixture: ComponentFixture<CreateWithAiFormComponent>;

  function open(actionType: AIActionType) {
    fixture = TestBed.createComponent(CreateWithAiFormComponent);
    fixture.componentRef.setInput('actionType', actionType);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => {
    executeAction.mockReset();
    TestBed.configureTestingModule({
      imports: [CreateWithAiFormComponent],
      providers: [
        provideTranslateService(),
        { provide: AIActionService, useValue: { executeAction } },
        { provide: ZoneService, useValue: { getMyZoneSystems: () => of(systems) } },
      ],
    });
  });

  it('asks for a description before sending anything', () => {
    const form = open('TRAINING_CREATION');
    form.submit();
    expect(form.promptMissing()).toBe(true);
    expect(executeAction).not.toHaveBeenCalled();
    form.onPrompt('1h easy');
    expect(form.promptMissing()).toBe(false);
  });

  it('sends the sport with its own zone system', () => {
    executeAction.mockReturnValue(of({ success: true, content: 'ok' }));
    const form = open('TRAINING_CREATION');
    const created = vi.fn();
    form.created.subscribe(created);
    form.onPrompt(' 1h easy ');
    form.submit();
    expect(executeAction).toHaveBeenLastCalledWith('1h easy', 'TRAINING_CREATION', {
      sport: 'CYCLING',
      zoneSystemId: 'z1',
    });
    expect(created).toHaveBeenCalled();

    form.pickSport('RUNNING');
    form.submit();
    expect(executeAction).toHaveBeenLastCalledWith('1h easy', 'TRAINING_CREATION', {
      sport: 'RUNNING',
      zoneSystemId: undefined,
    });
  });

  it('keeps the description when the AI declines or the server fails', () => {
    executeAction.mockReturnValueOnce(of({ success: false, content: 'How long?' }));
    const form = open('ZONE_CREATION');
    const created = vi.fn();
    form.created.subscribe(created);
    form.onPrompt('Seven zones');
    form.submit();
    expect(form.answer()).toBe('How long?');

    executeAction.mockReturnValueOnce(of({ success: false, content: 'Action failed: NPE' }));
    form.submit();
    expect(form.answer()).toBe('');

    executeAction.mockReturnValueOnce(throwError(() => ({ status: 503 })));
    form.submit();
    expect(form.answer()).toBeNull();
    expect(form.error()).toEqual({ status: 503 });
    expect(form.prompt()).toBe('Seven zones');
    expect(form.loading()).toBe(false);
    expect(created).not.toHaveBeenCalled();
  });
});
