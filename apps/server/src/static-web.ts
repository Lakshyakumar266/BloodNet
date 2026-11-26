import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

export function resolveStaticWebDir(configuredDir?: string): string {
  if (configuredDir) {
    return path.resolve(configuredDir);
  }
  return path.resolve(import.meta.dirname, '../../web/dist');
}

function getMimeType(filePath: string): string {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

async function isRegularFile(filePath: string): Promise<boolean> {
  try {
    const info = await stat(filePath);
    return info.isFile();
  } catch {
    return false;
  }
}

/**
 * Serves the built React SPA from `staticDir` for non-API routes when enabled.
 */
export function registerStaticWebRoutes(app: FastifyInstance, staticDir: string): void {
  const resolvedRoot = path.resolve(staticDir);
  const indexHtmlPath = path.join(resolvedRoot, 'index.html');
  if (!existsSync(indexHtmlPath)) {
    app.log.warn(`[bloodnet-server] SERVE_STATIC_WEB is enabled, but ${indexHtmlPath} was not found.`);
    return;
  }

  app.setNotFoundHandler(async (request, reply) => {
    const method = request.method.toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      return reply.code(404).send({ error: 'Not Found' });
    }

    const rawUrl = request.raw.url ?? '/';
    const pathname = decodeURIComponent(rawUrl.split('?')[0] ?? '/');

    if (pathname.startsWith('/api/') || pathname === '/api' || pathname.startsWith('/docs')) {
      return reply.code(404).send({ error: 'Not Found' });
    }

    const relativePath = pathname.replace(/^\/+/, '');
    const candidatePath = path.resolve(resolvedRoot, relativePath);
    const withinRoot =
      candidatePath === resolvedRoot || candidatePath.startsWith(`${resolvedRoot}${path.sep}`);

    let targetFile = indexHtmlPath;
    if (withinRoot && relativePath.length > 0 && (await isRegularFile(candidatePath))) {
      targetFile = candidatePath;
    }

    const isAsset = pathname.startsWith('/assets/');
    reply.header('Content-Type', getMimeType(targetFile));
    reply.header(
      'Cache-Control',
      isAsset ? 'public, max-age=31536000, immutable' : 'no-cache'
    );

    if (method === 'HEAD') {
      return reply.code(200).send();
    }

    const content = await readFile(targetFile);
    return reply.code(200).send(content);
  });
}
