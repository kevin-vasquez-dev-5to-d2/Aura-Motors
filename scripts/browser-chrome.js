import { existsSync } from 'node:fs';
import path from 'node:path';

export function chromeLaunchOptions() {
  const installed = process.platform==='win32' && process.env.LOCALAPPDATA &&
    path.join(process.env.LOCALAPPDATA,'Google','Chrome','Application','chrome.exe');
  const executablePath = process.env.AURA_CHROME_EXECUTABLE || (installed && existsSync(installed) ? installed : null);
  return executablePath ? {executablePath,headless:true} : {channel:'chrome',headless:true};
}
