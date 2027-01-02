import { env } from '../config/env.js';

const DEFAULT_INDEXNOW_KEY = '8fbc5efcc05f6133a88d4de6514a9246';

/**
 * Notifies IndexNow-compatible search engines (Bing, ChatGPT Search, Copilot, Yandex)
 * about newly created or updated public URLs. Non-fatal and never blocks admin requests.
 */
export async function notifyIndexNow(paths = []) {
  try {
    if (env.nodeEnv !== 'production' && !process.env.INDEXNOW_FORCE) {
      return { sent: false, reason: 'non_production' };
    }

    const baseUrl = String(env.clientUrl || 'https://www.vatiscraftlab.in').replace(/\/+$/, '');
    const parsedHost = new URL(baseUrl).hostname;
    const key = String(process.env.INDEXNOW_KEY || DEFAULT_INDEXNOW_KEY).trim();
    if (!key) return { sent: false, reason: 'missing_key' };

    const urlList = Array.from(
      new Set(
        (paths || [])
          .filter(Boolean)
          .map((p) => (String(p).startsWith('http') ? String(p) : `${baseUrl}${String(p).startsWith('/') ? p : `/${p}`}`))
      )
    );
    if (urlList.length === 0) return { sent: false, reason: 'empty_urls' };

    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: parsedHost,
        key,
        keyLocation: `${baseUrl}/${key}.txt`,
        urlList,
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      console.warn(`IndexNow ping returned ${res.status} for`, urlList);
      return { sent: false, status: res.status };
    }
    return { sent: true, status: res.status, count: urlList.length };
  } catch (err) {
    console.warn('IndexNow ping failed (non-fatal):', err.message);
    return { sent: false, error: err.message };
  }
}
