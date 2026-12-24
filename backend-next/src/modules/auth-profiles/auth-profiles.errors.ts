import { HttpStatus } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import type { EngagementStatus } from '../projects/engagement';

export const scopeNotApproved = () =>
  new AppError(
    ErrorCode.TARGET_SCOPE_NOT_APPROVED,
    'The scope of the target must be approved first.',
    HttpStatus.CONFLICT,
  );

export const engagementNotOpen = (status: EngagementStatus) =>
  new AppError(
    ErrorCode.ENGAGEMENT_NOT_OPEN,
    'Tests are only allowed during the testing period of the project.',
    HttpStatus.CONFLICT,
    { engagementStatus: status },
  );
