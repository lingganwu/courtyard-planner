import { execFileSync } from 'node:child_process';
import path from 'node:path';
const out = process.argv[2] || path.join(process.cwd(), 'dist/courtyard-planner-offline.html');
execFileSync('python3', ['scripts/build-offline-html.py', out], { stdio: 'inherit' });
