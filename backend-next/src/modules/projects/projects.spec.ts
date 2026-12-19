import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { changesBetween } from '../audit/changes';
import { CreateProjectDto, UpdateProjectDto } from './dto/project.requests';
import { engagementStatus } from './engagement';
import { slugify } from './slug';

const invalidFields = (type: new () => object, value: object): string[] =>
  validateSync(plainToInstance(type, value), {
    whitelist: true,
    forbidNonWhitelisted: true,
  }).map((error) => error.property);

describe('slugify', () => {
  it.each([
    ['Évaluation n°3 / API', 'evaluation-n-3-api'],
    ['  --Web__App--  ', 'web-app'],
    ['a'.repeat(300), 'a'.repeat(180)],
    ['***', null],
  ])('%s', (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });
});

describe('engagementStatus', () => {
  const start = new Date('2026-01-10T00:00:00Z');
  const end = new Date('2026-01-20T00:00:00Z');
  const at = (now: string) =>
    engagementStatus(
      { engagementStartsAt: start, engagementEndsAt: end },
      new Date(now),
    );

  it('includes the start and excludes the end', () => {
    expect(at('2026-01-09T23:59:59Z')).toBe('UPCOMING');
    expect(at('2026-01-10T00:00:00Z')).toBe('OPEN');
    expect(at('2026-01-19T23:59:59Z')).toBe('OPEN');
    expect(at('2026-01-20T00:00:00Z')).toBe('CLOSED');
  });

  it('is never OPEN without a window', () => {
    expect(
      engagementStatus({ engagementStartsAt: null, engagementEndsAt: null }),
    ).toBe('NOT_SET');
  });
});

describe('changesBetween', () => {
  it('keeps real changes only', () => {
    const date = new Date(0);
    expect(
      changesBetween(
        { name: 'a', tags: ['x'], date, note: null },
        {
          name: 'b',
          tags: ['x'],
          date: new Date(0),
          note: null,
          other: undefined,
        },
      ),
    ).toEqual({ name: { from: 'a', to: 'b' } });
  });
});

describe('project DTOs', () => {
  it.each([
    ['nothing to change', {}, []],
    ['a null name', { name: null }, ['name']],
    ['a null status', { status: null }, ['status']],
    ['null tags', { tags: null }, ['tags']],
    [
      'nullable fields set to null',
      {
        description: null,
        authorizationReference: null,
        engagementStartsAt: null,
        engagementEndsAt: null,
      },
      [],
    ],
    ['ARCHIVED as a status', { status: 'ARCHIVED' }, ['status']],
    [
      'an invalid date',
      { engagementStartsAt: 'tomorrow' },
      ['engagementStartsAt'],
    ],
    ['duplicate tags', { tags: ['Web', 'web '] }, ['tags']],
    ['a direct owner change', { ownerId: 'x' }, ['ownerId']],
    ['a slug', { slug: 'x' }, ['slug']],
  ])('update with %s', (_label, value, expected) => {
    expect(invalidFields(UpdateProjectDto, value)).toEqual(expected);
  });

  it('needs a name to create', () => {
    expect(invalidFields(CreateProjectDto, {})).toEqual(['name']);
    expect(invalidFields(CreateProjectDto, { name: '  ' })).toEqual(['name']);
    expect(invalidFields(CreateProjectDto, { name: 'A' })).toEqual([]);
  });
});
