import type { components, operations } from "./schema";

type Schemas = components["schemas"];

export type ResponseMeta = Schemas["ResponseMeta"];

export type GlobalRole = Schemas["GlobalRole"];
export type CurrentUser = Schemas["CurrentUserDto"];
export type UserRef = Schemas["UserRef"];

export type Profile = Schemas["ProfileDto"];
export type AccountSecurity = Schemas["AccountSecurityDto"];
export type Session = Schemas["SessionDto"];

export type UserStatus = Schemas["UserStatus"];
export type UserSummary = Schemas["UserSummaryDto"];
export type User = Schemas["UserDto"];

export type Invitation = Schemas["InvitationDto"];
export type InvitationStatus = Schemas["InvitationStatus"];
export type InvitationPreview = Schemas["InvitationPreviewDto"];
export type CreateInvitation = Schemas["CreateInvitationDto"];

export type ProjectRole = Schemas["ProjectRole"];
export type ProjectStatus = Schemas["ProjectStatus"];
export type ProjectVisibility = Schemas["ProjectVisibility"];
export type ProjectPriority = Schemas["ProjectPriority"];
export type ProjectSummary = Schemas["ProjectSummaryDto"];
export type Project = Schemas["ProjectDto"];
export type ProjectMember = Schemas["ProjectMemberDto"];
export type EngagementStatus = Schemas["EngagementStatus"];

export type SecurityPolicy = Schemas["SecurityPolicyDto"];

export type AppNotification = Schemas["NotificationDto"];
export type NotificationType = Schemas["NotificationType"];
export type NotificationSeverity = Schemas["NotificationSeverity"];

export type AuditLog = Schemas["AuditLogDto"];
export type AuditAction = Schemas["AuditAction"];
export type AuditOutcome = Schemas["AuditOutcome"];
export type AuditResource = Schemas["AuditResource"];

/** Query string of an operation, by its Swagger id. */
export type QueryOf<Id extends keyof operations> = NonNullable<
  operations[Id]["parameters"]["query"]
>;

/** JSON body of an operation, by its Swagger id. */
export type BodyOf<Id extends keyof operations> = operations[Id] extends {
  requestBody: { content: { "application/json": infer Body } };
}
  ? Body
  : never;
