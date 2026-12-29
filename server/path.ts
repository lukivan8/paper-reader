import { spawn } from 'node:child_process';
import { delimiter } from 'node:path';

/**
 * Started by systemd or launchd, a server gets a bare PATH and cannot see agents
 * installed in the home folder. Add what a login shell would have.
 */
export async function addLoginShellPath() {
  if (process.platform === 'win32') return;
  const shell = process.env.SHELL || (process.platform === 'darwin' ? '/bin/zsh' : '/bin/bash');
  const out = await new Promise<string>((resolve) => {
    let text = '';
    // Markers, because a shell profile may print things of its own. Detached,
    // because an interactive shell that shares our terminal can suspend us.
    const child = spawn(shell, ['-ilc', 'printf "<<PATH:%s:PATH>>" "$(printenv PATH)"'], {
      detached: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const finish = () => {
      clearTimeout(timer);
      child.stdout.destroy();
      resolve(text);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish();
    }, 5000);
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      text += chunk;
      if (text.includes(':PATH>>')) finish();
    });
    child.once('error', finish);
    child.once('close', finish);
  });
  const path = out.match(/<<PATH:(.*):PATH>>/s)?.[1];
  if (!path) return; // keep the PATH we were given
  const all = [...(process.env.PATH ?? '').split(delimiter), ...path.split(delimiter)];
  process.env.PATH = [...new Set(all)].filter(Boolean).join(delimiter);
}
