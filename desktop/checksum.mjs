import { createHash } from 'node:crypto'
import { createReadStream, readFileSync, writeFileSync } from 'node:fs'
const name = JSON.parse(readFileSync('package.json')).build.mac.artifactName
const hash = createHash('sha256')
for await (const block of createReadStream('release/' + name)) hash.update(block)
writeFileSync('release/' + name + '.sha256', hash.digest('hex') + '  ' + name + '\n')
