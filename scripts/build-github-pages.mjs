import { rename, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const hiddenPaths = [
  [new URL('../app/api', import.meta.url).pathname, new URL('../.api-disabled-for-static-build', import.meta.url).pathname],
  [new URL('../app/annotate', import.meta.url).pathname, new URL('../.annotate-disabled-for-static-build', import.meta.url).pathname],
];
const nextBin = new URL('../node_modules/next/dist/bin/next', import.meta.url).pathname;
let hidden = false;
try {
  for (const [source, target] of hiddenPaths) {
    await rm(target, { recursive: true, force: true });
    await rename(source, target);
  }
  hidden = true;
  const child = spawn(process.execPath, [nextBin, 'build', '--webpack'], {
    stdio: 'inherit',
    env: { ...process.env, GITHUB_PAGES: '1', NEXT_PUBLIC_GITHUB_PAGES: '1' },
  });
  const code = await new Promise((resolve) => child.on('exit', (c) => resolve(c ?? 1)));
  if (code !== 0) process.exitCode = code;
} finally {
  if (hidden) {
    for (const [source, target] of hiddenPaths) {
      await rm(source, { recursive: true, force: true });
      await rename(target, source);
    }
  }
}
