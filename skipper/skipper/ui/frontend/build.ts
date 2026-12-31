import { execFileSync } from 'node:child_process';
import { copyFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { build, context, type BuildOptions, type BuildResult } from 'esbuild';

const {
    values: { watch, collect },
} = parseArgs({
    options: {
        watch: { type: 'boolean' },
        collect: { type: 'string' },
    },
});
const app = '..';
const outdir = app + '/static/ui';

const options: BuildOptions = {
    entryPoints: ['src/main.ts', 'public/style.css'],
    outdir,
    entryNames: '[name]-[hash]',
    assetNames: '[name]-[hash]',
    loader: { '.woff2': 'file' },
    target: 'es2022',
    format: 'iife',
    bundle: true,
    minify: true,
    metafile: true,
    plugins: [
        {
            name: 'django-static',
            setup(builder) {
                builder.onEnd(publish);
            },
        },
    ],
};

function publish({ errors, metafile }: BuildResult) {
    if (errors.length || !metafile) return;
    const outputs = Object.keys(metafile.outputs);
    const asset = (extension: string) => {
        const path = outputs.find((file) => file.endsWith(extension));
        if (!path) throw new Error('Missing output for ' + extension);
        return 'ui/' + basename(path);
    };
    const manifest = { script: asset('.js'), style: asset('.css') };
    for (const name of ['inter', 'lucide']) {
        copyFileSync('public/' + name + '-license.txt', outdir + '/' + name + '-license.txt');
    }
    copyFileSync('node_modules/csv-parse/LICENSE', outdir + '/csv-license.txt');

    // Switch templates only after the new assets are available in storage.
    if (collect) {
        execFileSync('python', [collect, 'collectstatic', '--noinput', '-v', '0'], {
            cwd: dirname(collect),
            stdio: 'inherit',
        });
    }

    writeFileSync(app + '/assets.json.tmp', JSON.stringify(manifest));
    renameSync(app + '/assets.json.tmp', app + '/assets.json');
    console.log('Built Skipper UI', manifest);
}

if (watch) {
    await (await context(options)).watch();
} else {
    await build(options);
}
