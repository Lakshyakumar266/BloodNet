import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');

function loadLocalEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }
}

function resolvePythonBin() {
  if (process.env.ML_PYTHON_BIN && process.env.ML_PYTHON_BIN.trim().length > 0) {
    return process.env.ML_PYTHON_BIN.trim();
  }
  const unixVenv = path.join(ROOT_DIR, 'apps/ml/.venv/bin/python');
  if (existsSync(unixVenv)) {
    return unixVenv;
  }
  const winVenv = path.join(ROOT_DIR, 'apps/ml/.venv/Scripts/python.exe');
  if (existsSync(winVenv)) {
    return winVenv;
  }
  return process.platform === 'win32' ? 'python' : 'python3';
}

function assertBuiltArtifacts() {
  const requiredFiles = [
    'apps/server/dist/index.js',
    'apps/worker/dist/index.js',
    'apps/web/dist/index.html',
  ];
  const missing = requiredFiles.filter((rel) => !existsSync(path.join(ROOT_DIR, rel)));
  if (missing.length > 0) {
    console.error(
      `[start-all] Missing build artifacts: ${missing.join(', ')}. Run "pnpm build" first.`
    );
    process.exit(1);
  }
}

function pipePrefixed(stream, label, target) {
  if (!stream) return;
  let buffer = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (line.length > 0) {
        target.write(`[${label}] ${line}\n`);
      }
    }
  });
  stream.on('end', () => {
    if (buffer.length > 0) {
      target.write(`[${label}] ${buffer}\n`);
    }
  });
}

async function waitForMlReady(mlUrl, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  const healthUrl = `${mlUrl.replace(/\/+$/, '')}/health`;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(healthUrl, { signal: AbortSignal.timeout(1000) });
      if (response.ok) {
        console.log(`[start-all] ML engine ready at ${healthUrl}`);
        return;
      }
    } catch {
      // Wait for uvicorn startup
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  console.warn('[start-all] Proceeding while ML engine finishes warming up.');
}

async function main() {
  loadLocalEnv();
  assertBuiltArtifacts();

  const port = process.env.PORT ?? process.env.SERVER_PORT ?? '4000';
  const mlUrl = process.env.ML_SERVICE_URL ?? 'http://127.0.0.1:8000';
  const pythonBin = resolvePythonBin();

  const sharedEnv = {
    ...process.env,
    NODE_ENV: process.env.NODE_ENV ?? 'production',
    SERVER_HOST: process.env.SERVER_HOST ?? '0.0.0.0',
    SERVER_PORT: port,
    PORT: port,
    ML_SERVICE_URL: mlUrl,
    SERVE_STATIC_WEB: process.env.SERVE_STATIC_WEB ?? 'true',
    STATIC_WEB_DIR: process.env.STATIC_WEB_DIR ?? path.join(ROOT_DIR, 'apps/web/dist'),
  };

  let shuttingDown = false;
  const children = new Map();

  function shutdown(exitCode = 0) {
    if (shuttingDown) return;
    shuttingDown = true;
    for (const child of children.values()) {
      child.kill('SIGTERM');
    }
    setTimeout(() => {
      for (const child of children.values()) {
        child.kill('SIGKILL');
      }
      process.exit(exitCode);
    }, 4000).unref();

    if (children.size === 0) {
      process.exit(exitCode);
    }
  }

  function spawnService(name, command, args, options) {
    const child = spawn(command, args, {
      cwd: options.cwd ?? ROOT_DIR,
      env: sharedEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.set(name, child);
    pipePrefixed(child.stdout, name, process.stdout);
    pipePrefixed(child.stderr, name, process.stderr);

    child.on('exit', (code, signal) => {
      children.delete(name);
      if (shuttingDown) return;
      console.error(`[start-all] ${name} exited (code=${code ?? 'null'}, signal=${signal ?? 'none'}).`);
      if (options.critical) {
        shutdown(code && code !== 0 ? code : 1);
        return;
      }
      setTimeout(() => {
        if (!shuttingDown) {
          console.log(`[start-all] Restarting ${name}...`);
          spawnService(name, command, args, options);
        }
      }, 3000);
    });
  }

  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));

  console.log(`[start-all] Starting BloodNet stack on port ${port} (Python: ${pythonBin})`);
  spawnService(
    'ml',
    pythonBin,
    [
      '-m',
      'uvicorn',
      'bloodnet_ml.app:app',
      '--app-dir',
      path.join(ROOT_DIR, 'apps/ml/src'),
      '--host',
      '127.0.0.1',
      '--port',
      '8000',
    ],
    { critical: false }
  );

  await waitForMlReady(mlUrl);

  spawnService('server', process.execPath, [path.join(ROOT_DIR, 'apps/server/dist/index.js')], {
    critical: true,
  });

  spawnService('worker', process.execPath, [path.join(ROOT_DIR, 'apps/worker/dist/index.js')], {
    critical: false,
  });
}

void main();
