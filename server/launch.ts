import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod/v4';

export const appOptionsSchema = z.object({
  auth_token: z.string().nullable().default('').transform((value) => value ?? ''),
  // Retired: live service calls belonged to the retired schema-1 workspace. The option stays in the schema so saved options still validate.
  enable_live_actions: z.boolean().default(false),
}).strict();

export async function applyAppOptions(env: NodeJS.ProcessEnv = process.env, optionsPath = '/data/options.json') {
  try {
    const options = appOptionsSchema.parse(JSON.parse(await readFile(optionsPath, 'utf8')));
    if (options.auth_token) env.STUDIO_AUTH_TOKEN = options.auth_token;
    return options;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new Error('Invalid Home Assistant app options; startup refused');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await applyAppOptions();
  await import('./index');
}
