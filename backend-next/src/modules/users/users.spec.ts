import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { SuspendUserDto, UpdateProfileDto } from './dto/user.requests';
import { statusOf } from './user-status';

const invalidFields = (type: new () => object, value: object): string[] =>
  validateSync(plainToInstance(type, value), {
    whitelist: true,
    forbidNonWhitelisted: true,
  }).map((error) => error.property);

describe('statusOf', () => {
  const now = new Date('2026-01-10T00:00:00Z');
  const past = new Date('2026-01-09T00:00:00Z');
  const future = new Date('2026-01-11T00:00:00Z');

  it.each([
    ['ACTIVE', { banned: false, banExpires: null, deletedAt: null }],
    ['SUSPENDED', { banned: true, banExpires: null, deletedAt: null }],
    ['SUSPENDED', { banned: true, banExpires: future, deletedAt: null }],
    ['ACTIVE', { banned: true, banExpires: past, deletedAt: null }],
    ['DELETED', { banned: true, banExpires: null, deletedAt: past }],
  ])('%s for %j', (status, user) => {
    expect(statusOf(user, now)).toBe(status);
  });
});

describe('user DTOs', () => {
  it.each([
    ['nothing', {}, []],
    ['a cleared phone', { phone: null }, []],
    ['an international phone', { phone: ' +33612345678 ' }, []],
    ['a local phone', { phone: '0612345678' }, ['phone']],
    ['a null name', { firstName: null }, ['firstName']],
    ['a blank name', { lastName: '  ' }, ['lastName']],
    ['markup', { firstName: '<b>' }, ['firstName']],
    ['an address', { email: 'a@b.test' }, ['email']],
    ['a role', { role: 'ADMIN' }, ['role']],
    ['a suspension', { banned: false }, ['banned']],
    ['an MFA override', { twoFactorEnabled: false }, ['twoFactorEnabled']],
  ])('profile with %s', (_label, value, expected) => {
    expect(invalidFields(UpdateProfileDto, value)).toEqual(expected);
  });

  it('suspends with a reason, and only until a later date', () => {
    expect(invalidFields(SuspendUserDto, {})).toEqual(['reason']);
    expect(invalidFields(SuspendUserDto, { reason: 'Left' })).toEqual([]);
    expect(
      invalidFields(SuspendUserDto, {
        reason: 'Left',
        expiresAt: '2020-01-01T00:00:00Z',
      }),
    ).toEqual(['expiresAt']);
  });
});
