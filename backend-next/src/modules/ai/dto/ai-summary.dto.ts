import { ApiProperty } from '@nestjs/swagger';
import { AiProfileName, AiProviderType } from './ai-settings.enums';

/**
 * What every signed-in user may know about the AI settings. A field added here is
 * shown to all roles: no key, address, price, budget, usage or error.
 */
export class AiTaskSummaryDto {
  @ApiProperty({ enum: AiProfileName, enumName: 'AiProfileName' })
  name!: AiProfileName;
  @ApiProperty({
    description: 'AI, the profile, its model and its provider are all enabled.',
  })
  available!: boolean;
  @ApiProperty({ type: String, nullable: true }) model!: string | null;
  @ApiProperty({
    enum: AiProviderType,
    enumName: 'AiProviderType',
    nullable: true,
  })
  providerType!: AiProviderType | null;
}

export class AiSummaryDto {
  @ApiProperty({ description: 'False: every LLM call is stopped.' })
  enabled!: boolean;
  @ApiProperty({ type: [AiTaskSummaryDto] }) tasks!: AiTaskSummaryDto[];
}
