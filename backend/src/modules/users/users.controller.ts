import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { AllowedActors, CurrentActor } from '../../common/decorators/auth.decorators.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import {
  AdminResetPasswordDto,
  CreateFreelancerUserDto,
  CreateTeamUserDto,
  SwitchRoleDto,
  UpdateFreelancerUserDto,
  UpdateTeamUserDto,
} from './users.dto.js';
import { UsersService } from './users.service.js';

@Controller()
@AllowedActors('freelancer', 'super_admin')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('users')
  listUsers(@CurrentActor() actor: AuthActor) {
    return this.usersService.listUsers(actor);
  }

  @Post('users')
  createUser(
    @Body() dto: CreateFreelancerUserDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.usersService.createUser(dto, actor);
  }

  @Patch('users/:id')
  updateUser(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFreelancerUserDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.usersService.updateUser(id, dto, actor);
  }

  @Delete('users/:id')
  deleteUser(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.usersService.deleteUser(id, actor);
  }

  @Post('users/:id/reset-password')
  resetUserPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminResetPasswordDto,
    @CurrentActor() actor: AuthActor,
  ) {
    return this.usersService.resetUserPassword(id, dto, actor);
  }

  @Post('users/switch-role')
  switchRole(@Body() dto: SwitchRoleDto, @CurrentActor() actor: AuthActor) {
    return this.usersService.switchRole(dto, actor);
  }

  @Get('team-users')
  listTeamUsers(@CurrentActor() actor: AuthActor) {
    return this.usersService.listTeamUsers(actor);
  }

  @Post('team-users')
  createTeamUser(@Body() dto: CreateTeamUserDto) {
    return this.usersService.createTeamUser(dto);
  }

  @Patch('team-users/:id')
  updateTeamUser(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTeamUserDto,
  ) {
    return this.usersService.updateTeamUser(id, dto);
  }

  @Delete('team-users/:id')
  deleteTeamUser(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.deleteTeamUser(id);
  }

  @Post('team-users/:id/reset-password')
  resetTeamUserPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminResetPasswordDto,
  ) {
    return this.usersService.resetTeamUserPassword(id, dto);
  }
}
