import { runCommand } from './kernel.ts';

const name = process.argv[2];

if (!name) {
    console.error('Usage: npm run command <name>');
    process.exit(1);
}

await runCommand(name);
