import { DeezerClient } from '../../../server/music/deezer/client.js';
import { readFileSync } from 'fs';

function loadEnvVar(key: string): string {
  if (process.env[key]) return process.env[key];
  try {
    const env = readFileSync('.env', 'utf-8');
    for (const line of env.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const k = trimmed.slice(0, eqIdx);
      if (k === key) return trimmed.slice(eqIdx + 1);
    }
  } catch {}
  return '';
}

let client: Promise<DeezerClient> | null = null;

export function getDeezerClient(): Promise<DeezerClient> {
  if (!client) {
    const arl = loadEnvVar('DEEZER_ARL');
    if (!arl) throw new Error('DEEZER_ARL not set in .env');
    const c = new DeezerClient(arl);
    client = c.init().then(() => c);
  }
  return client;
}
