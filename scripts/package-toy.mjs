import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'

function run(command, args, env = {}) {
  execFileSync(command, args, { stdio: 'inherit', env: { ...process.env, ...env } })
}

run(process.execPath, ['scripts/build-static-data.mjs'], { CACHE_COVERS: '1', COVER_ATLAS: '1', TOY_SLIM_INDEX: '1' })
run('node_modules/.bin/vite', ['build'], { VITE_TARGET: 'toy' })

const dir = 'dist-toy'
const html = readFileSync(join(dir, 'index.html'), 'utf8')
if (/["']\/(assets|data|covers)\//.test(html) || !html.includes('toy-sdk.js')) {
  throw Error('Expected relative assets and Toy SDK in index.html')
}
if (/fonts\.g(?:oogleapis|static)\.com/i.test(html)) {
  throw Error('Toy index.html must not reference external Google Fonts')
}
const allowed = new Set(['.html', '.js', '.css', '.json', '.webp', '.png', '.jpg', '.svg', '.ico', '.woff2'])
const files = readdirSync(dir, { recursive: true }).sort()
  .filter(file => !statSync(join(dir, file)).isDirectory())
if (files.length > 2000) throw Error('Too many files: ' + files.length)
let bytes = 0
for (const file of files) {
  if (!allowed.has(extname(file))) throw Error('Unexpected Toy file: ' + file)
  bytes += statSync(join(dir, file)).size
}
const sheets = files.filter(file => /^covers\/atlas-\d+\.webp$/.test(file)).length
if (!sheets) throw Error('Missing cover atlas')

run('python3', ['-c', `
import sys, zipfile
from pathlib import Path
with zipfile.ZipFile("dist-toy.zip", "w", zipfile.ZIP_DEFLATED) as archive:
    for name in sys.argv[1:]:
        archive.write(Path("dist-toy") / name, name)
`, ...files])

const zipped = statSync('dist-toy.zip').size
const mb = size => (size / 1024 / 1024).toFixed(2)
console.log(`Toy: ${files.length} files, ${sheets} atlas sheets, ${mb(bytes)} MB unzipped, ${mb(zipped)} MB zipped`)
if (zipped >= 50 * 1024 * 1024) throw Error('Toy ZIP must be under 50 MB')
