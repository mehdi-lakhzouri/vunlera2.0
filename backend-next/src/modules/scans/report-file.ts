import { slugify } from '../projects/slug';
import type { Place } from '../targets/target-access';

const ROOT = 'scan-reports';
const NAME_MAX = 60;

/** All the reports of a project, or of one of its targets. Its names may change. */
export const reportFolder = (projectId: string, targetId?: string): string =>
  [ROOT, projectId, ...(targetId ? [targetId] : [])].join('/') + '/';

/**
 * `2026-12-25_210638Z_shop-front_zap-report_1c2d3e4f.json`: the names sort by date, and
 * say what the file is once it is out of its folder. It ends with the start of the ID
 * of the scan. Nothing of the name that the user gave to the file is kept.
 */
export function reportKey(
  { projectId, targetId }: Place,
  targetName: string,
  scanId: string,
  now = new Date(),
): string {
  const [day, time] = now.toISOString().slice(0, 19).split('T');
  const target = slugify(targetName)?.slice(0, NAME_MAX) ?? 'target';
  const name = [
    day,
    `${time.replaceAll(':', '')}Z`,
    target.replace(/-+$/, ''),
    'zap-report',
    scanId.slice(0, 8),
  ].join('_');
  return `${reportFolder(projectId, targetId)}${name}.json`;
}
