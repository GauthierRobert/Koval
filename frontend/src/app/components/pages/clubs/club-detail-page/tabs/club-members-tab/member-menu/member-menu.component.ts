import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import {
  CdkMenu,
  CdkMenuGroup,
  CdkMenuItem,
  CdkMenuItemCheckbox,
  CdkMenuItemRadio,
  CdkMenuTrigger,
} from '@angular/cdk/menu';
import { TranslatePipe } from '@ngx-translate/core';
import { ClubGroup, ClubMember, ClubMemberRole } from '../../../../../../../services/club.service';
import { MENU_BELOW_END } from '../../../../../../../utils/menu-positions.util';
import { IconComponent } from '../../../../../../shared/icon/icon.component';

/** What an admin can do with one member: change the role, the groups, or remove them. */
@Component({
  selector: 'app-member-menu',
  standalone: true,
  imports: [
    CdkMenu,
    CdkMenuGroup,
    CdkMenuItem,
    CdkMenuItemCheckbox,
    CdkMenuItemRadio,
    CdkMenuTrigger,
    IconComponent,
    TranslatePipe,
  ],
  templateUrl: './member-menu.component.html',
  styleUrl: './member-menu.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MemberMenuComponent {
  readonly member = input.required<ClubMember>();
  readonly groups = input<ClubGroup[]>([]);
  /** Roles the caller may give; empty when they may not change this member's role. */
  readonly roles = input<ClubMemberRole[]>([]);
  readonly canRemove = input(false);

  readonly roleChange = output<ClubMemberRole>();
  readonly groupAdd = output<string>();
  readonly groupRemove = output<string>();
  readonly remove = output<void>();

  readonly menuPositions = MENU_BELOW_END;
  readonly hasActions = computed(
    () => this.roles().length > 0 || this.groups().length > 0 || this.canRemove(),
  );

  isIn(group: ClubGroup): boolean {
    return (
      group.memberIds.includes(this.member().userId) ||
      (this.member().tags ?? []).includes(group.name)
    );
  }

  toggleGroup(group: ClubGroup): void {
    (this.isIn(group) ? this.groupRemove : this.groupAdd).emit(group.id);
  }
}
