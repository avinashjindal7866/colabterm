import { spawn } from 'node:child_process';

/**
 * A desktop notification (macOS Notification Center / Linux notify-send), best effort and silent on failure.
 * Used for raise-hand, so the driver notices even when the title bar is cut off.
 */
export function desktopNotify(title: string, body: string): void {
  try {
    const child =
      process.platform === 'darwin'
        ? spawn('osascript', ['-e', `display notification ${JSON.stringify(body)} with title ${JSON.stringify(title)}`], { stdio: 'ignore' })
        : process.platform === 'linux'
          ? spawn('notify-send', [title, body], { stdio: 'ignore' })
          : null;
    child?.on('error', () => { /* no notifier installed */ });
    child?.unref();
  } catch { /* best effort */ }
}
