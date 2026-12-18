import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { statSync } from 'node:fs'

export default function afterPack({ appOutDir }) {
  const app = join(appOutDir, 'DYMOmite.app')
  const plist = join(app, 'Contents', 'Info.plist')
  const resources = join(app, 'Contents', 'Resources')
  const info = JSON.parse(execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', plist]))
  // The editor does not use the camera, microphone, Bluetooth or remote web content.
  for (const key of Object.keys(info)) {
    if (/^NS(AudioCapture|Bluetooth.*|Camera|Microphone)UsageDescription$/.test(key)) {
      execFileSync('/usr/bin/plutil', ['-remove', key, plist])
    }
  }
  if (info.NSAppTransportSecurity) {
    execFileSync('/usr/bin/plutil', ['-replace', 'NSAppTransportSecurity', '-json',
      JSON.stringify({ NSAllowsLocalNetworking: true, NSAllowsArbitraryLoads: false }), plist])
  }
  for (const name of ['LICENSE.txt', 'LICENSE.electron.txt', 'LICENSES.chromium.html', 'THIRD_PARTY_NOTICES.txt']) {
    if (statSync(join(resources, name)).size < 100) throw new Error('Missing notice ' + name)
  }
  const sign = (...args) => execFileSync('/usr/bin/codesign', args, { stdio: 'inherit' })
  sign('--force', '--sign', '-', '--timestamp=none', join(resources, 'dymo-usb'))
  sign('--force', '--deep', '--sign', '-', '--timestamp=none', app)
  sign('--verify', '--deep', '--strict', app)
}
