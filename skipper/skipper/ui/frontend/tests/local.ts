import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

// Restrict test fixtures to this checkout and the local Skipper proxy.
export const baseURL = `http://localhost:${process.env.SKIPPER_PROXY_OUTSIDE_PORT || 6033}`;

const checkout = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const manage = join(checkout, 'devenv', 'manage.sh');

export function django(code: string) {
    execFileSync('bash', [manage, 'shell'], { input: code });
}
