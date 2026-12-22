import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { firstValueFrom, of, throwError } from 'rxjs';

import { GroupManagementComponent } from './group-management.component';
import { Group, GroupService } from '../../../services/group.service';
import { CoachService } from '../../../services/coach.service';
import { ConfirmDialogService } from '../../shared/confirm-dialog/confirm-dialog.service';

describe('GroupManagementComponent', () => {
  let ask: ReturnType<typeof vi.fn>;
  let deleteGroup: ReturnType<typeof vi.fn>;
  let getGroups: ReturnType<typeof vi.fn>;
  let getAthletes: ReturnType<typeof vi.fn>;
  let createGroup: ReturnType<typeof vi.fn>;
  let generateInviteCode: ReturnType<typeof vi.fn>;
  let component: GroupManagementComponent;
  const group = { id: 'g1', name: 'Juniors' } as Group;

  beforeEach(() => {
    TestBed.resetTestingModule();
    ask = vi.fn();
    deleteGroup = vi.fn(() => of(undefined));
    getGroups = vi.fn(() => of([group]));
    getAthletes = vi.fn(() => of([]));
    createGroup = vi.fn(() => of({ id: 'g2', name: 'new' }));
    generateInviteCode = vi.fn(() => of({}));
    TestBed.configureTestingModule({
      imports: [GroupManagementComponent],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: GroupService, useValue: { deleteGroup, getGroups, createGroup } },
        {
          provide: CoachService,
          useValue: { getAthletes, getInviteCodes: () => of([]), generateInviteCode },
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
  it('says who leaves the roster with the group', async () => {
    getAthletes.mockReturnValue(
      of([
        { id: 'a', displayName: 'Ann', groups: ['Juniors'] },
        { id: 'b', displayName: 'Bo', groups: ['Juniors', 'Other'] },
        { id: 'c', displayName: 'Cy', groups: ['Juniors'], clubs: ['Club'] },
      ]),
    );
    component.loadGroups();
    ask.mockResolvedValue(false);
    await component.deleteGroup(group);
    expect(ask.mock.calls[0][0].message).toBe('GROUP_MANAGEMENT.DELETE_GROUP_CONFIRM_LEAVES_ONE');
  });

  it('tells a failed load from "no groups", and recovers', async () => {
    getGroups.mockReturnValue(throwError(() => new Error('down')));
    component.loadGroups();
    expect(await firstValueFrom(component.phase$)).toBe('failed');
    getGroups.mockReturnValue(of([group]));
    component.loadGroups();
    expect(await firstValueFrom(component.phase$)).toBe('ready');
  });

  it('keeps the form open with the reason when creating fails', () => {
    const reason = new Error('down');
    createGroup.mockReturnValue(throwError(() => reason));
    component.openForm('new');
    component.createGroup({ name: 'new', maxAthletes: 0 });
    expect(component.formGroup()).toBe('new');
    expect(component.saveError()).toBe(reason);
    expect(component.saving()).toBe(false);
  });

  it('a group whose invite code failed still exists: the athletes come next', () => {
    generateInviteCode.mockReturnValue(throwError(() => new Error('down')));
    component.openForm('new');
    component.createGroup({ name: 'new', maxAthletes: 0 });
    expect(component.formGroup()).toBeNull();
    expect(component.addingTo()).toBe('g2');
  });
});
