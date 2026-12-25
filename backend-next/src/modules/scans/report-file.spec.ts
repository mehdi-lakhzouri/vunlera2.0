import { reportFolder, reportKey } from './report-file';

const place = { projectId: 'p-1', targetId: 't-1' };
const scanId = '1c2d3e4f-0000-4000-8000-000000000000';
const now = new Date('2026-12-25T21:06:38.123Z');

describe('the file of an imported report', () => {
  it.each([
    ['Shop front', 'shop-front'],
    ['../../Évaluation n°3 / API', 'evaluation-n-3-api'],
    ['商店', 'target'],
    [`${'a'.repeat(59)} b`, 'a'.repeat(59)],
  ])('names the one of %s', (target, slug) => {
    expect(reportKey(place, target, scanId, now)).toBe(
      `scan-reports/p-1/t-1/2026-12-25_210638Z_${slug}_zap-report_1c2d3e4f.json`,
    );
  });

  it('ends a folder, so that it is never the start of another one', () => {
    expect(reportFolder('p-1')).toBe('scan-reports/p-1/');
    expect(reportFolder('p-1', 't-1')).toBe('scan-reports/p-1/t-1/');
  });
});
