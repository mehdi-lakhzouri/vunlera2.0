import { Injectable } from '@nestjs/common';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { FileStorage } from '../../core/storage/file-storage';
import { reportFolder } from '../scans/report-file';

/** Shorter than the transaction that waits for it. */
const TIMEOUT_MS = 3_000;

/**
 * What a project or a target asks when it changes. Its authentication profiles, its scans
 * and its agent runs are in the Python service, and the imported reports in the file
 * storage, so no foreign key takes care of them. Without `targetId`: the whole project,
 * and only then its agent runs, which belong to no target.
 */
@Injectable()
export class AiCleanupService {
  constructor(
    private readonly ai: AiServiceClient,
    private readonly files: FileStorage,
  ) {}

  /**
   * Stops the sign-in tests and the scans. After the change is committed, so that none
   * can start in between. A failure is logged by the client and does not undo the
   * change: a test ends by itself after two minutes, and a scan at the end of the
   * engagement or at its own limits, unless somebody cancels it.
   */
  async cancelRuns(projectId: string, targetId?: string): Promise<void> {
    if (!this.ai.configured) return;
    await Promise.allSettled(
      ['/scans/cancel', '/auth-profiles/cancel-tests'].map((path) =>
        this.call('POST', path, projectId, targetId),
      ),
    );
  }

  /**
   * Before a permanent deletion, which must not go on when this fails. What the AI calls
   * cost stays, as the audit trail does.
   */
  async purge(
    projectId: string,
    targetId?: string,
  ): Promise<{ authProfiles: number; scans: number; agentRuns?: number }> {
    const count = (path: string) =>
      this.ai.configured ? this.call('DELETE', path, projectId, targetId) : 0;
    const [scans, authProfiles, agentRuns] = await Promise.all([
      count('/scans'),
      count('/auth-profiles'),
      targetId ? undefined : count('/agent-runs'),
    ]);
    await this.files.removeFolder(reportFolder(projectId, targetId));
    return { authProfiles, scans, agentRuns };
  }

  private async call(
    method: 'POST' | 'DELETE',
    path: string,
    projectId: string,
    targetId?: string,
  ): Promise<number> {
    const query = targetId ? `?targetId=${targetId}` : '';
    const { count } = await this.ai.call<{ count: number }>(
      method,
      `${path}${query}`,
      { projectId, timeoutMs: TIMEOUT_MS },
    );
    return count;
  }
}
