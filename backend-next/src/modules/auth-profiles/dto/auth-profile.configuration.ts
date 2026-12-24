import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  getSchemaPath,
} from '@nestjs/swagger';
import { AuthMethod } from './auth-profile.enums';

/** Documentation only, for requests and responses: the Python service validates. */
const ADDRESS = { maxLength: 500 } as const;
const MARKER = { minLength: 3, maxLength: 200 } as const;
const WAIT = {
  type: 'integer',
  minimum: 1,
  maximum: 20,
  default: 5,
  description: 'Seconds left to the page to appear.',
} as const;
const BODY = {
  minLength: 1,
  maxLength: 2_000,
  description: 'Holds {%username%} and {%password%}, never the real ones.',
} as const;

export class BrowserAuthConfigurationDto {
  @ApiProperty({ type: String, enum: [AuthMethod.BROWSER] })
  method!: typeof AuthMethod.BROWSER;
  @ApiProperty({ ...ADDRESS, example: 'https://shop.example.com/login' })
  loginUrl!: string;
  @ApiPropertyOptional(WAIT) waitSeconds?: number;
}

export class HttpAuthConfigurationDto {
  @ApiProperty({
    type: String,
    enum: [AuthMethod.HTTP],
    description: 'Basic, Digest or NTLM: the server says which.',
  })
  method!: typeof AuthMethod.HTTP;
  @ApiPropertyOptional({
    maxLength: 120,
    default: '',
    description: 'Empty: any.',
  })
  realm?: string;
}

export class FormAuthConfigurationDto {
  @ApiProperty({ type: String, enum: [AuthMethod.FORM] })
  method!: typeof AuthMethod.FORM;
  @ApiProperty(ADDRESS) loginUrl!: string;
  @ApiPropertyOptional({
    ...BODY,
    default: 'username={%username%}&password={%password%}',
  })
  requestBody?: string;
}

export class JsonAuthConfigurationDto {
  @ApiProperty({ type: String, enum: [AuthMethod.JSON] })
  method!: typeof AuthMethod.JSON;
  @ApiProperty(ADDRESS) loginUrl!: string;
  @ApiPropertyOptional({
    ...BODY,
    default: '{"username": "{%username%}", "password": "{%password%}"}',
  })
  requestBody?: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 120,
    pattern: String.raw`^[A-Za-z0-9_\-]+(\.[A-Za-z0-9_\-]+)*$`,
    description:
      'Where the answer holds the token, such as data.token. Null: the session is held by cookies.',
  })
  tokenPath?: string | null;
  @ApiPropertyOptional({
    maxLength: 60,
    pattern: String.raw`^[A-Za-z0-9\-]+$`,
    default: 'Authorization',
  })
  tokenHeader?: string;
  @ApiPropertyOptional({
    maxLength: 20,
    pattern: String.raw`^[A-Za-z0-9 _\-]*$`,
    default: 'Bearer ',
  })
  tokenPrefix?: string;
}

export class ManualAuthConfigurationDto {
  @ApiProperty({
    type: String,
    enum: [AuthMethod.MANUAL],
    description: 'Uses the cookies of a session that a person opened.',
  })
  method!: typeof AuthMethod.MANUAL;
}

export class AiAuthConfigurationDto {
  @ApiProperty({ type: String, enum: [AuthMethod.AI_ASSISTED] })
  method!: typeof AuthMethod.AI_ASSISTED;
  @ApiProperty(ADDRESS) loginUrl!: string;
  @ApiPropertyOptional(WAIT) waitSeconds?: number;
  @ApiPropertyOptional({
    maxLength: 300,
    default: '',
    description: 'Sent to the model of ZAP. It must hold no credential.',
  })
  hint?: string;
}

const CONFIGURATIONS = {
  [AuthMethod.BROWSER]: BrowserAuthConfigurationDto,
  [AuthMethod.HTTP]: HttpAuthConfigurationDto,
  [AuthMethod.FORM]: FormAuthConfigurationDto,
  [AuthMethod.JSON]: JsonAuthConfigurationDto,
  [AuthMethod.MANUAL]: ManualAuthConfigurationDto,
  [AuthMethod.AI_ASSISTED]: AiAuthConfigurationDto,
};

export type AuthConfigurationDto =
  | BrowserAuthConfigurationDto
  | HttpAuthConfigurationDto
  | FormAuthConfigurationDto
  | JsonAuthConfigurationDto
  | ManualAuthConfigurationDto
  | AiAuthConfigurationDto;

const schemaPaths = Object.fromEntries(
  Object.entries(CONFIGURATIONS).map(([method, model]) => [
    method,
    getSchemaPath(model),
  ]),
);

export const AUTH_CONFIGURATION = {
  oneOf: Object.values(schemaPaths).map(($ref) => ({ $ref })),
  // Without the mapping, a client expects the name of the schema.
  discriminator: { propertyName: 'method', mapping: schemaPaths },
};

/** Makes the models above known to Swagger, which only sees them in `oneOf`. */
export const ApiAuthConfigurations = () =>
  ApiExtraModels(...Object.values(CONFIGURATIONS));

export class AuthVerificationInput {
  @ApiProperty({
    ...ADDRESS,
    example: 'https://shop.example.com/account',
    description: 'A page that needs an account.',
  })
  proofUrl!: string;
  @ApiProperty({
    ...MARKER,
    example: 'My orders',
    description: 'Only visible there once signed in.',
  })
  loggedInText!: string;
  @ApiPropertyOptional({
    ...MARKER,
    type: String,
    nullable: true,
    description: 'Its presence means that nobody is signed in.',
  })
  loggedOutText?: string | null;
  @ApiPropertyOptional({
    ...MARKER,
    type: String,
    nullable: true,
    description: 'Tells that it is the expected account, such as its name.',
  })
  identityText?: string | null;
  @ApiPropertyOptional({
    ...ADDRESS,
    type: String,
    nullable: true,
    description:
      'Closes the session after a test. A GET address, which the scope may exclude: only its host is checked.',
  })
  logoutUrl?: string | null;
}

// `required` has to be said: the parent class made them optional.
const PRESENT = { type: String, nullable: true, required: true } as const;

/** What an answer holds: every field. */
export class AuthVerificationDto extends AuthVerificationInput {
  @ApiProperty({ ...MARKER, ...PRESENT }) declare loggedOutText: string | null;
  @ApiProperty({ ...MARKER, ...PRESENT }) declare identityText: string | null;
  @ApiProperty({ ...ADDRESS, ...PRESENT })
  declare logoutUrl: string | null;
}
