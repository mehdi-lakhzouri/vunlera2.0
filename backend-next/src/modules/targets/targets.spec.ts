import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AppError } from '../../common/errors/app-error';
import {
  ApproveScopeDto,
  CreateTargetDto,
  UpdateTargetDto,
} from './dto/target.requests';
import { assertInScope, resolveScope } from './scope';
import { parseOrigin, parsePath, parseTargetUrl } from './target-url';

const refusedField = (work: () => unknown): string | null => {
  try {
    work();
    return null;
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return (error.details as { field: string }[])[0].field;
  }
};

describe('parseTargetUrl', () => {
  it.each([
    ['HTTPS://Shop.Example.COM:443/', 'https://shop.example.com'],
    ['http://shop.example.com:80/App/', 'http://shop.example.com/App'],
    ['http://shop.example.com.:8080', 'http://shop.example.com:8080'],
    ['http://exämple.com', 'http://xn--exmple-cua.com'],
    ['http://h/a/./b/../%63', 'http://h/a/c'],
    ['http://h/é%c3%a9', 'http://h/%C3%A9%C3%A9'],
    // Laboratories run there.
    ['http://localhost:3000', 'http://localhost:3000'],
    ['http://127.0.0.1:8080/WebGoat', 'http://127.0.0.1:8080/WebGoat'],
    ['http://192.168.1.20', 'http://192.168.1.20'],
    ['http://[::1]:8080', 'http://[::1]:8080'],
    // Another spelling of 127.0.0.1.
    ['http://2130706433', 'http://127.0.0.1'],
  ])('%s', (text, url) => {
    expect(parseTargetUrl('baseUrl', text).url).toBe(url);
  });

  it.each([
    'shop.example.com',
    'ftp://h',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'http:shop.example.com',
    'http:///shop.example.com',
    'http://',
    'http://h:99999',
    'http://user:pass@h',
    'http://user@h',
    'http://@h',
    'http://h?',
    'http://h/?a=1',
    'http://h/#x',
    'http://h\\@evil.example',
    'http://h/a b',
    'http://h/a\nb',
    'http://h//admin',
    'http://h/a%2Fb',
    'http://h/a%5cb',
    'http://h/%zz',
    'http://0.0.0.0',
    'http://169.254.169.254/latest',
    'http://169.254.169.254.',
    'http://2852039166',
    'http://0xa9.0xfe.0xa9.0xfe',
    'http://[::ffff:169.254.169.254]',
    'http://[fe80::1]',
    'http://[fd00:ec2::254]',
    'http://[::]',
    'http://metadata.google.internal',
    'http://METADATA.google.internal.',
    'http://224.0.0.1',
    'http://255.255.255.255',
    `http://h/${'a'.repeat(2048)}`,
  ])('refuses %s', (text) => {
    expect(refusedField(() => parseTargetUrl('baseUrl', text))).toBe('baseUrl');
  });
});

describe('scope entries', () => {
  it('normalises paths as addresses', () => {
    expect(parsePath('f', '/%41pi/v1/')).toBe('/Api/v1');
    expect(parsePath('f', '/')).toBe('/');
    expect(parsePath('f', '/a/../b')).toBe('/b');
  });

  it.each([
    'api',
    '',
    '//evil.example/x',
    '/a//b',
    '/a?b',
    '/a*b c',
    '/%2e%2f',
  ])('refuses the path "%s"', (path) => {
    expect(refusedField(() => parsePath('f', path))).toBe('f');
  });

  it('refuses an origin with a path or a wildcard scheme', () => {
    expect(parseOrigin('f', 'https://H/')).toBe('https://h');
    expect(refusedField(() => parseOrigin('f', 'https://h/api'))).toBe('f');
    expect(refusedField(() => parseOrigin('f', '*'))).toBe('f');
    expect(refusedField(() => parseOrigin('f', 'https://*.h'))).toBe('f');
  });
});

describe('resolveScope', () => {
  const origin = 'https://h';
  const scope = (fields: object = {}) => ({
    allowedOrigins: [origin],
    includePaths: ['/'],
    excludePaths: [],
    ...fields,
  });

  it('starts with the declared address only', () => {
    expect(resolveScope('https://h/app/')).toEqual({
      baseUrl: 'https://h/app',
      allowedOrigins: [origin],
      includePaths: ['/app'],
      excludePaths: [],
    });
  });

  it('removes duplicates and ignores the order', () => {
    const first = resolveScope(
      origin,
      scope({
        allowedOrigins: ['https://H:443', origin, 'https://a'],
        excludePaths: ['/b', '/a/', '/a'],
      }),
    );
    expect(first).toEqual({
      baseUrl: origin,
      allowedOrigins: ['https://a', origin],
      includePaths: ['/'],
      excludePaths: ['/a', '/b'],
    });
  });

  it.each([
    [
      'another origin',
      'https://h',
      { allowedOrigins: ['http://h'] },
      'scope.allowedOrigins',
    ],
    [
      'a base outside the inclusions',
      'https://h/apiary',
      { includePaths: ['/api'] },
      'scope.includePaths',
    ],
    [
      'a base that is excluded',
      'https://h/admin/x',
      { excludePaths: ['/admin'] },
      'scope.includePaths',
    ],
    [
      'an inclusion that is excluded',
      'https://h/a',
      { includePaths: ['/a', '/b/c'], excludePaths: ['/b'] },
      'scope.includePaths',
    ],
    [
      'a malformed exclusion',
      origin,
      { excludePaths: ['x'] },
      'scope.excludePaths',
    ],
  ])('refuses %s', (_label, baseUrl, fields, field) => {
    expect(refusedField(() => resolveScope(baseUrl, scope(fields)))).toBe(
      field,
    );
  });

  it('keeps an exclusion inside an inclusion', () => {
    const fields = { includePaths: ['/api'], excludePaths: ['/api/logout'] };
    expect(resolveScope('https://h/api', scope(fields))).toMatchObject(fields);
  });
});

describe('assertInScope', () => {
  const scope = {
    allowedOrigins: ['https://h', 'https://login.h'],
    includePaths: ['/app', '/login'],
    excludePaths: ['/app/logout'],
  };
  const refused = (address: string, options?: { anyPath?: boolean }) =>
    refusedField(() => assertInScope('f', address, scope, options)) !== null;

  it.each([
    'https://h/app',
    'HTTPS://H:443/app/orders/',
    'https://login.h/login?next=https://evil/#/form',
  ])('accepts %s', (address) => {
    expect(refused(address)).toBe(false);
  });

  it.each([
    'http://h/app',
    'https://h',
    'https://h/apple',
    'https://h/app/logout/now',
    'https://h/app/../admin',
    'https://h/app/%6cogout',
    'https://h.evil/app',
    'https://h@evil/app',
    'https://h\\@evil/app',
    'javascript:alert(1)',
    '?https://h/app',
    '',
  ])('refuses %s', (address) => {
    expect(refused(address)).toBe(true);
  });

  it('can look at the host only', () => {
    const anyPath = true;
    expect(refused('https://h/app/logout', { anyPath })).toBe(false);
    expect(refused('https://evil/app', { anyPath })).toBe(true);
  });
});

describe('target DTOs', () => {
  const invalidFields = (type: new () => object, value: object): string[] =>
    validateSync(plainToInstance(type, value), {
      whitelist: true,
      forbidNonWhitelisted: true,
    }).map((error) => error.property);
  const valid = { name: 'A', baseUrl: 'http://h', environment: 'LAB' };
  const scope = { allowedOrigins: ['http://h'], includePaths: ['/'] };

  it.each([
    ['a complete target', valid, []],
    ['nothing', {}, ['name', 'baseUrl', 'environment']],
    ['a null scope', { ...valid, scope: null }, ['scope']],
    ['a list as scope', { ...valid, scope: [] }, ['scope']],
    ['an incomplete scope', { ...valid, scope }, ['scope']],
    ['a full scope', { ...valid, scope: { ...scope, excludePaths: [] } }, []],
    [
      'no origin',
      { ...valid, scope: { ...scope, allowedOrigins: [], excludePaths: [] } },
      ['scope'],
    ],
    ['an unknown environment', { ...valid, environment: 'X' }, ['environment']],
    ['an approval', { ...valid, scopeApprovedAt: 'now' }, ['scopeApprovedAt']],
    ['another project', { ...valid, projectId: 'x' }, ['projectId']],
  ])('create with %s', (_label, value, expected) => {
    expect(invalidFields(CreateTargetDto, value)).toEqual(expected);
  });

  it('update accepts nothing, but no null where a value is needed', () => {
    expect(invalidFields(UpdateTargetDto, {})).toEqual([]);
    expect(invalidFields(UpdateTargetDto, { description: null })).toEqual([]);
    expect(
      invalidFields(UpdateTargetDto, {
        name: null,
        baseUrl: null,
        scope: null,
      }),
    ).toEqual(['name', 'baseUrl', 'scope']);
  });

  it('approval names a revision', () => {
    expect(invalidFields(ApproveScopeDto, {})).toEqual(['scopeRevision']);
    expect(invalidFields(ApproveScopeDto, { scopeRevision: 0 })).toEqual([
      'scopeRevision',
    ]);
  });
});
