import { Injectable } from '@nestjs/common';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';

/** Shorter than the transaction that waits for it. */
const TIMEOUT_MS = 3_000;

/**
 * What a project or a target asks when it changes. The profiles are in the Python
 * service, so no foreign key takes care of them. Without `targetId`: the whole project.
 */
@Injectable()
export class AuthProfilesCleanupService {
  constructor(private readonly ai: AiServiceClient) {}

  /**
   * After the change is committed, so that no test can start in between. A failure is
   * logged by the client and does not undo the change: an authorisation ends by
   * itself after two minutes.
   */
  async cancelTests(projectId: string, targetId?: string): Promise<void> {
    if (!this.ai.configured) return;
    await this.call('POST', '/cancel-tests', projectId, targetId).catch(
      () => null,
    );
  }

  /** Before a permanent deletion, which must not go on when this fails. */
  async purge(projectId: string, targetId?: string): Promise<number> {
    if (!this.ai.configured) return 0;
    const { count } = await this.call('DELETE', '', projectId, targetId);
    return count;
  }

  private call(
    method: 'POST' | 'DELETE',
    path: string,
    projectId: string,
    targetId?: string,
  ): Promise<{ count: number }> {
    const query = targetId ? `?targetId=${targetId}` : '';
    return this.ai.call(method, `/auth-profiles${path}${query}`, {
      projectId,
      timeoutMs: TIMEOUT_MS,
    });
  }
}
