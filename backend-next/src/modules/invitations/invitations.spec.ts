import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  AcceptInvitationDto,
  BulkCreateInvitationsDto,
  CreateInvitationDto,
} from './dto/invitation.requests';
import { effectiveStatus, whereStatus } from './invitation-status';
import {
  createInvitationToken,
  hashInvitationToken,
  INVITATION_TOKEN_FORMAT,
} from './invitation-token';

const NOW = new Date('2026-01-01T12:00:00Z');
const PROJECT_ID = '0b8f3d1e-6a53-4a3c-9c0b-2b8a7f6d5e4c';

const invalidFields = (type: new () => object, value: object): string[] =>
  validateSync(plainToInstance(type, value), {
    whitelist: true,
    forbidNonWhitelisted: true,
  }).map((error) => error.property);

describe('invitation token', () => {
  it('is random, well-formed and only stored as a hash', () => {
    const first = createInvitationToken();
    const second = createInvitationToken();
    expect(first.token).toMatch(INVITATION_TOKEN_FORMAT);
    expect(first.token).not.toBe(second.token);
    expect(first.tokenHash).toBe(hashInvitationToken(first.token));
    expect(first.tokenHash).toMatch(/^[\da-f]{64}$/);
  });
});

describe('invitation status', () => {
  it('reads a PENDING invitation as EXPIRED from its expiry date on', () => {
    const at = (offsetMs: number) => new Date(NOW.getTime() + offsetMs);
    const status = (expiresAt: Date) =>
      effectiveStatus({ status: 'PENDING', expiresAt }, NOW);
    expect(status(at(1))).toBe('PENDING');
    expect(status(at(0))).toBe('EXPIRED');
    expect(status(at(-1))).toBe('EXPIRED');
  });

  it('never turns a final status into EXPIRED', () => {
    for (const status of ['ACCEPTED', 'REVOKED'] as const) {
      expect(effectiveStatus({ status, expiresAt: new Date(0) }, NOW)).toBe(
        status,
      );
    }
  });

  it('filters with the same rule', () => {
    expect(whereStatus(undefined, NOW)).toEqual({});
    expect(whereStatus('PENDING', NOW)).toEqual({
      status: 'PENDING',
      expiresAt: { gt: NOW },
    });
    expect(whereStatus('EXPIRED', NOW)).toEqual({
      OR: [
        { status: 'EXPIRED' },
        { status: 'PENDING', expiresAt: { lte: NOW } },
      ],
    });
  });
});

describe('CreateInvitationDto', () => {
  const base = { email: 'a@vunlera.test', role: 'PENTESTER' };

  it('normalises the address', () => {
    const dto = plainToInstance(CreateInvitationDto, {
      ...base,
      email: '  Some.One@Vunlera.TEST ',
    });
    expect(dto.email).toBe('some.one@vunlera.test');
  });

  it.each([
    ['no project', {}, []],
    ['a full pair', { projectId: PROJECT_ID, projectRole: 'VIEWER' }, []],
    ['a project alone', { projectId: PROJECT_ID }, ['projectRole']],
    ['a project role alone', { projectRole: 'VIEWER' }, ['projectId']],
    ['an unknown role', { role: 'OWNER' }, ['role']],
    ['several roles', { role: ['ADMIN', 'VIEWER'] }, ['role']],
    [
      'ADMIN as a project role',
      { projectId: PROJECT_ID, projectRole: 'ADMIN' },
      ['projectRole'],
    ],
    ['a chosen password', { password: 'x' }, ['password']],
  ])('checks %s', (_label, extra, expected) => {
    expect(invalidFields(CreateInvitationDto, { ...base, ...extra })).toEqual(
      expected,
    );
  });

  it('accepts 1 to 50 entries in bulk', () => {
    const bulk = (length: number) =>
      invalidFields(BulkCreateInvitationsDto, {
        invitations: Array.from({ length }, () => base),
      });
    expect(bulk(0)).toEqual(['invitations']);
    expect(bulk(50)).toEqual([]);
    expect(bulk(51)).toEqual(['invitations']);
  });
});

describe('AcceptInvitationDto', () => {
  const base = {
    token: createInvitationToken().token,
    firstName: 'Zoé',
    lastName: "O'Neil-Ben Ali",
    password: 'Long-Enough-Password',
  };

  it.each([
    ['a valid form', {}, []],
    ['a short password', { password: 'short' }, ['password']],
    ['a malformed token', { token: 'abc' }, ['token']],
    ['a blank name', { firstName: '   ' }, ['firstName']],
    ['a name with a line break', { lastName: 'a\nb' }, ['lastName']],
    ['a role', { role: 'ADMIN' }, ['role']],
    ['another address', { email: 'x@vunlera.test' }, ['email']],
  ])('checks %s', (_label, extra, expected) => {
    expect(invalidFields(AcceptInvitationDto, { ...base, ...extra })).toEqual(
      expected,
    );
  });
});
