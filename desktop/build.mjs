import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { build } from 'esbuild'

if (process.platform !== 'darwin' || process.arch !== 'arm64') throw new Error('Build on an Apple silicon Mac.')
mkdirSync('dist-desktop', { recursive: true })
execFileSync('/usr/bin/clang', [
  '-std=c11', '-Wall', '-Wextra', '-O2', '-arch', 'arm64', '-mmacosx-version-min=14.0',
  'scripts/dymo-usb.c', '-framework', 'CoreFoundation', '-framework', 'IOKit', '-o', 'dist-desktop/dymo-usb',
], { stdio: 'inherit' })
await build({
  entryPoints: ['desktop/main.ts'], outfile: 'dist-desktop/main.cjs', platform: 'node',
  format: 'cjs', bundle: true, external: ['electron'], target: 'node22',
})
const notices = ['DYMOmite • Third-party software notices']
for (const name of ['react', 'react-dom', 'scheduler', 'exceljs', '@fontsource-variable/inter', 'lucide-react']) {
  const dir = 'node_modules/' + name
  const license = readdirSync(dir).find(file => /^license(\.|$)/i.test(file))
  if (!license) throw new Error('Missing license for ' + name)
  notices.push(name, readFileSync(dir + '/' + license, 'utf8'))
}
notices.push('ExcelJS browser distribution', readFileSync('node_modules/exceljs/dist/LICENSE', 'utf8'))
writeFileSync('dist-desktop/notices.txt', notices.join('\n\n'))
