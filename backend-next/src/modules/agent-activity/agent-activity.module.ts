import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { AgentActivityController } from './agent-activity.controller';

@Module({ imports: [AiModule], controllers: [AgentActivityController] })
export class AgentActivityModule {}
