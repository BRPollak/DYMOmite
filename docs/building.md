# Building and testing DYMOmite

Use an Apple silicon Mac with macOS 14 or later, Apple Command Line Tools, Node.js 22.12 or later in the 22.x line and npm. The end-user instructions are in the [README](../README.md). Users of the DMG do not need the build tools.

## Run from source

```sh
npm ci
npm test
npm run build
npm run dev
```

Open the loopback URL printed by Vite in Chrome. Stop the server with Control-C. Use `npm run preview` to check the production renderer after building. Both Vite modes expose the local USB service and compile a private temporary helper on the first printer check. Use the static test server in [the USB notes](labelwriter-450-turbo.md#repeat-the-simulated-print-test) for simulated jobs.

## Build the Mac app

```sh
npm run desktop:dist
```

This type-checks the renderer and desktop code, builds the assets and main process, compiles the native helper for arm64 and produces an ad hoc signed application. Electron Builder makes the disk image in `release/` without publishing or notarizing it. The checksum script writes a companion `.dmg.sha256`. For a quick app-only build, use `npm run desktop:pack`.

The packaged app uses a temporary loopback port and per-launch session key, with the renderer isolated from Node. The shared printer handler validates the origin, ticket and raster. The native helper runs from the app's Resources directory. No helper is built at runtime. The Single label editor and print reviews share one roll confirmation per session. The sandboxed preload exposes two calibration functions. The main process validates and saves only six measurements in `roll.json` in the app’s user data directory.

## Verify the artifacts

1. In `release/`, run `shasum -a 256 -c *.dmg.sha256` and `hdiutil verify *.dmg` with one release present.
2. Mount the disk image, copy the app to an empty test folder, eject the volume and verify the copy with `codesign --verify --deep --strict DYMOmite.app`. Verify the executable at `Contents/Resources/dymo-usb` separately. Ad hoc signing establishes bundle integrity without a Developer ID.
3. Start the copy independently of the source tree. Check the editor, calibration, template download, import and proofs. Confirm the roll in Single label, then open Test print and switch modes. The box should stay checked until you clear it or quit. Relaunch the app and verify that it starts unchecked. Each submission requires an explicit print action.
4. Run the [acceptance checks](acceptance.md). Record tested OS versions, hardware and simulated results separately in the release notes. Publish only the disk image and checksum as release assets.

The public version is used in the DMG title and filename, About panel, README and Git tag. The npm manifest, lockfile and bundle metadata use the three-part version.
