import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TrainingFilterService } from '../../../services/training-filter.service';
import { TrainingTagEditorComponent } from './training-tag-editor.component';

describe('TrainingTagEditorComponent, by keyboard', () => {
  let fixture: ComponentFixture<TrainingTagEditorComponent>;
  const changed = vi.fn();
  const el = <T extends HTMLElement>(selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector)!;

  beforeEach(async () => {
    changed.mockClear();
    TestBed.configureTestingModule({
      imports: [TrainingTagEditorComponent],
      providers: [
        provideTranslateService(),
        {
          provide: TrainingFilterService,
          useValue: { availableUserTags$: of([{ tag: 'ftp', count: 1 }]) },
        },
      ],
    });
    fixture = TestBed.createComponent(TrainingTagEditorComponent);
    fixture.componentRef.setInput('tags', ['base']);
    fixture.componentInstance.tagsChange.subscribe(changed);
    document.body.append(fixture.nativeElement);
    await fixture.whenStable();
    el('.add-chip').focus();
    el('.add-chip').click();
    await fixture.whenStable();
  });

  afterEach(() => fixture.nativeElement.remove());

  it('puts the cursor in the field that takes the place of "Add tag"', () => {
    expect(document.activeElement).toBe(el('.chip-input'));
  });

  it('keeps the editor open on the way to a suggestion, and adds it', async () => {
    el('.suggestion').focus();
    await fixture.whenStable();
    el('.suggestion').click();
    await fixture.whenStable();
    expect(changed).toHaveBeenCalledWith(['base', 'ftp']);
    expect(document.activeElement).toBe(el('.chip-input'));
  });

  it('closes when the focus leaves it', async () => {
    el('.chip-input').blur();
    await fixture.whenStable();
    expect(el('.chip-input')).toBeNull();
  });
});
