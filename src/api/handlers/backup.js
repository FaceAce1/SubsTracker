// @ts-check
/**
 * 配置与数据备份 / 恢复（HTTP 层）
 *
 * GET  /api/backup?includeSecrets=0|1
 * POST /api/restore  body: { backup, mode: 'merge'|'replace', includeSecrets?: boolean }
 *
 * 载荷的构建与落库在 services/backup/payload.js，云端备份（WebDAV / S3）复用同一份载荷。
 */
import { buildBackupPayload, applyBackupPayload } from '../../services/backup/payload.js';

/**
 * @param {any} data
 * @param {number} [status]
 */
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

/**
 * GET /api/backup
 *
 * @param {Request} request
 * @param {{ SUBSCRIPTIONS_KV: KVNamespace }} env
 */
export async function handleExportBackup(request, env) {
  try {
    const url = new URL(request.url);
    const includeSecrets =
      url.searchParams.get('includeSecrets') === '1' ||
      url.searchParams.get('includeSecrets') === 'true';

    const backup = await buildBackupPayload(env, { includeSecrets });

    return new Response(JSON.stringify(backup, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="substracker-backup-${new Date()
          .toISOString()
          .slice(0, 10)}.json"`
      }
    });
  } catch (error) {
    console.error('[backup] 导出失败:', error);
    return json(
      { success: false, message: '导出失败: ' + (error && error.message ? error.message : String(error)) },
      500
    );
  }
}

/**
 * POST /api/restore
 *
 * @param {Request} request
 * @param {{ SUBSCRIPTIONS_KV: KVNamespace }} env
 */
export async function handleImportBackup(request, env) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ success: false, message: '请求体不是合法 JSON' }, 400);
    }

    // 兼容：body 直接是备份，或 { backup, mode, includeSecrets }
    const rawBackup = body && body.backup ? body.backup : body;
    const mode = body && body.mode === 'replace' ? 'replace' : 'merge';
    const includeSecrets = !!(body && body.includeSecrets);

    const stats = await applyBackupPayload(env, rawBackup, { mode, includeSecrets });

    return json({
      success: true,
      message: `恢复完成（模式: ${mode === 'replace' ? '覆盖' : '合并'}）`,
      stats
    });
  } catch (error) {
    console.error('[backup] 导入失败:', error);
    // @ts-ignore
    const status = error && error.status ? error.status : 500;
    const message = error && error.message ? error.message : String(error);
    return json(
      { success: false, message: status === 400 ? message : '导入失败: ' + message },
      status
    );
  }
}
