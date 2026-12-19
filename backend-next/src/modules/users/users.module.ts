import { Module } from '@nestjs/common';
import { UserLifecycleService } from './user-lifecycle.service';
import { UsersController } from './users.controller';

@Module({
  controllers: [UsersController],
  providers: [UserLifecycleService],
})
export class UsersModule {}
