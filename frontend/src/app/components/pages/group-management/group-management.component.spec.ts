import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';

import { GroupManagementComponent } from './group-management.component';
import { Group, GroupService } from '../../../services/group.service';
import { CoachService } from '../../../services/coach.service';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';

describe('GroupManagementComponent', () => {
  let ask: ReturnType<typeof vi.fn>;
  let deleteGroup: ReturnType<typeof vi.fn>;
  let renameGroup: ReturnType<typeof vi.fn>;
  let component: GroupManagementComponent;
  const group = { id: 'g1', name: 'Juniors' } as Group;

  beforeEach(() => {
    TestBed.resetTestingModule();
    ask = vi.fn();
    deleteGroup = vi.fn(() => of(undefined));
    renameGroup = vi.fn(() => of(group));
    TestBed.configureTestingModule({
      imports: [GroupManagementComponent],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: GroupService, useValue: { deleteGroup, renameGroup, getGroups: () => of([]) } },
        {
          provide: CoachService,
          useValue: { getAthletes: () => of([]), getInviteCodes: () => of([]) },
        },
        { provide: ConfirmDialogService, useValue: { ask } },
      ],
    });
    // No detectChanges: ngOnInit (group loading) is not under test here.
    component = TestBed.createComponent(GroupManagementComponent).componentInstance;
  });

  it('deletes the group only after the in-app confirmation', async () => {
    ask.mockResolvedValue(true);
    await component.deleteGroup(group);
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ danger: true }));
    expect(deleteGroup).toHaveBeenCalledWith('g1');
  });

  it('does nothing when the coach cancels', async () => {
    ask.mockResolvedValue(false);
    await component.deleteGroup(group);
    expect(deleteGroup).not.toHaveBeenCalled();
  });

  it('renames once when Enter is followed by the blur', () => {
    component.startEdit(group);
    component.editingName = 'Seniors';
    component.saveEdit(group);
    component.saveEdit(group);
    expect(renameGroup).toHaveBeenCalledTimes(1);
    expect(renameGroup).toHaveBeenCalledWith('g1', 'Seniors');
    expect(component.editingGroupId()).toBeNull();
  });

  it('does not save a rename cancelled with Escape when the input then blurs', () => {
    component.startEdit(group);
    component.editingName = 'Seniors';
    component.cancelEdit();
    component.saveEdit(group);
    expect(renameGroup).not.toHaveBeenCalled();
    expect(component.editingName).toBe('');
  });
});
