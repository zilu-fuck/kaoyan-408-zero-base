import { fork } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export default async function startProductionServer() {
  const server = fork(resolve('scripts', 'serve.mjs'), ['--e2e'], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  let problem: Error | undefined;
  let origin: string | undefined;
  let stderr = '';
  server.on('message', message => {
    const address = (message as { origin?: string })?.origin;
    if (typeof address === 'string' && /^http:\/\/127\.0\.0\.1:\d+$/u.test(address)) origin = address;
  });
  server.stdout?.resume();
  server.stderr?.on('data', data => { stderr += data.toString(); });
  server.on('error', error => { problem = error; });
  const exited = once(server, 'exit').catch(error => { problem = error; });

  async function stop() {
    if (server.exitCode !== null || server.signalCode !== null) return;
    if (server.connected) server.disconnect();
    await Promise.race([exited, delay(3000, undefined, { ref: false })]);
    if (server.exitCode === null && server.signalCode === null && server.pid !== undefined) {
      server.kill();
      await exited;
    }
  }

  try {
    const until = Date.now() + 15_000;
    while (Date.now() < until) {
      if (problem || server.exitCode !== null) throw problem ?? new Error(stderr.trim() || '生产服务提前退出');
      if (origin) {
        const health = await fetch(origin + '/__health', { signal: AbortSignal.timeout(1000) });
        if (health.ok && health.headers.get('x-learning-app') === 'kaoyan-learning-app/v1') {
          process.env.KAOYAN_E2E_ORIGIN = origin;
          console.log('已启动独立生产学习站 ' + origin);
          return stop;
        }
      }
      await delay(50);
    }
    throw new Error('生产服务未在 15 秒内启动。' + stderr);
  } catch (error) {
    await stop();
    throw error;
  }
}
