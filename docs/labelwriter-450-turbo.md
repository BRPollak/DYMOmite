# Printing from DYMOmite to the LabelWriter 450 Turbo

For printing instructions, see [Test the alignment](../README.md#test-the-alignment) and [Print a batch](../README.md#print-a-batch). These technical notes cover the USB implementation, diagnostic tools and historical design alternatives.

The [desktop server](../desktop/server.ts) uses the same print handler as the Vite plugin. Electron restricts access to its own session, and the [packaged USB adapter](../server/usb.ts) calls a precompiled executable. See [Building and testing](building.md) for the Mac build and release checks.

[Current implementation](#local-usb-test) · [Repeat the USB check](#repeat-the-checks-without-printing) · [Measure the roll](#measure-the-roll) · [Optional Connect path](#connect-the-chrome-app) · [Acceptance](#acceptance-checklist)

## Local USB test

**Test connection** on the single and batch screens makes one status request and displays the result for 30 seconds. It discards the ticket. Printing from the editor or opening a review always makes a fresh check, even if the last manual check succeeded.

The [Vite plugin](../server/printer.ts) serves four local operations during development and built preview. All require a loopback client, a matching local Host and Origin, a POST and an octet-stream body. The [Mac adapter](../server/usb.ts) compiles [dymo-usb.c](../scripts/dymo-usb.c) with Apple Clang in a private temporary directory on first use. Restart the server after editing the C source.

- Opening a print review automatically posts an empty body to `/api/dymo/status`. The helper requires exactly one matching device and opens the interface without seizing it. It uses only the USB control request. If another app owns the printer, close that app. The review retries failed status checks every five seconds. A **Ready** reply issues a single-use ticket for that USB attachment, valid for five minutes. The visible review renews the ticket after four and a half minutes. A new check in any tab on the server replaces the previous one.
- DYMOmite keeps the label position and quantity confirmation in memory across the editor and print reviews until the operator clears it or closes the app. Renewing a ticket leaves the checkbox unchanged. Each submission still requires a valid proof, a current ticket and a click on the print button.
- **Single label** prepares the print data locally as you edit. Clicking **Print 1 label** or **Print first label** checks USB status and sends the current proof only if the printer is ready. A failed check returns to the editor without submitting anything. **Test print** still opens a separate proof for calibration or the current label.
- The [renderer](../src/print/render.ts) rotates the editor label clockwise 90° to put the tube first and thresholds the Arial text at 300 dpi. Gray outlines are separate from the black dots. Only the calibration sample adds alignment ticks. Editing, importing, opening the review and canceling send no label data.
- For a test or one copy in Single label, **Print 1 label** posts the reviewed monochrome pixels to `/api/dymo/print`. The browser sends only the selected raster, its width and the ticket. The [encoder](../server/encode.ts) packs the rows into a single [450-series job](https://download.dymo.com/dymo/technical-data-sheets/LW%20450%20Series%20Technical%20Reference.pdf#page=15) with zero tab, normal density, 300 dpi, and one final tear-off. The registration search limit is the pitch plus 24 dots (about 2 mm). There is no initial feed, reset or automatic retry.
- **Copies** starts at 1 in Single label and resets to 1 after a completed or canceled run. Choosing 2–100 copies uses the same first-label check, progress bar and graceful abort as Batch, all in the editor. After a stop, **Review remaining N labels** fills in only the unsent copies.
- **Review and print batch** prepares the [print order](../src/print/plan.ts) locally. Every worksheet row from row 2 through the last label needs tube or cap text. An empty row blocks import, and clearing both pieces in an imported row blocks printing even outside the selected range. The review expands manual or Excel copies in order, up to 100 labels per run. For larger workbooks, Next batch opens a fresh review of the next unsent range. A lost reply disables range suggestions for that import.
- **Print first label** posts only the first page of the selected range to `/api/dymo/batch`. For a longer run, a successful submission locks the range and triggers a fresh printer check. The operator inspects the first label, then clicks **Print remaining N labels** to send the remaining pages to the same endpoint. A one-label run needs only one submission.
- Each submission uses its own ticket and USB session. The server checks all pages in the request before sending one job. Each job has one setup, `ESC G` between labels and `ESC E` at the end, following [DYMO’s short form feed protocol](https://download.dymo.com/dymo/technical-data-sheets/LW%20450%20Series%20Technical%20Reference.pdf#page=16). Registration stays enabled for this die-cut roll.
- The helper validates framing and dimensions, rechecks the attachment and port status, then sends `ESC A` and requires ready and top of form with no faults before the raster. A changed device, empty roll, jam, missing status or lost connection stops the attempt. If the transfer times out, some or all labels may already be printed. Inspect the strip before using the label range to resume. No job is retried automatically.

### Batch progress and graceful abort

For a transfer of two or more remaining labels, the browser requests `application/x-ndjson` from `/api/dymo/batch`. After validation, the server streams progress starting at zero. Each subsequent count follows a completed label data write. The window adds the separately submitted first label to the count. USB submission cannot confirm physical output.

**Abort printing** posts an empty body to `/api/dymo/abort` with the active transfer's ticket. The server accepts only a matching ticket and keeps the printer locked. The acknowledgement means the stop was requested. The original batch response carries the final result.

The helper asks the server before each label, holding the preceding short feed until the next label is authorized. On a stop it sends a final `ESC E` in place of that short feed. A stop before the first write in this transfer sends no feed. The helper never interrupts a raster row or resets the printer. If the final write has started, the whole batch can still be submitted. A lost response or failed tear-off leaves the outcome uncertain. Inspect the strip before starting another run.

### Calibrating the roll

In **Test print**, open **Adjust roll settings**. The settings apply to both modes. All values are in mm. For this stock the app accepts backing widths of 14–30 mm and repeat distances of 48–76.2 mm, with both pieces inside a single page. **Restore defaults** loads the [current defaults](../src/print/stock.ts). **Use Mac template** restores the old settings for comparison.

| Profile | Width | Label spacing | Tube center X, Y | Cap center X, Y |
| --- | --- | --- | --- | --- |
| First print photo · default | 25.4 | 60 | 12.7, 23.3 | 13.0, 49.6 |
| Original Mac template | 22.225 | 50.8 | 12.524, 20.814 | 14.111, 44.979 |

In the original 4032 × 3024 photo, the midpoint of the two tube ticks was near (1722, 1606) px and the rectangle center near (1791, 1600) px. A fit to the cap edge gave a center near (2464, 1601) px. The two visible ends of the split `007` placed its center near (2353, 1566) px. The 38.1 × 12.7 mm tube and the 9.525 mm spot give different horizontal scales because the liner curls near the cap. The new settings move the tube text about 2.5 mm right and 0.2 mm up, and the cap text about 4.6 mm right and 1.1 mm down in the photo. Both font sizes are unchanged.

With text upright and the tube to the left, **increase Y to move right and decrease X to move down**. The printer proof is rotated clockwise relative to the photo. Use the printed marks to adjust each center separately. Apply settings to save the six measurements for the next launch. The desktop app validates them before saving and loading.

The corrected cap ends about 54.36 mm into the page, beyond the former 50.8 mm length. The new width and spacing come from the apparent liner dimensions on one curved strip. Check them against the actual backing and several registration marks. One photograph cannot establish feed consistency.

### Repeat the simulated print test

Run `npm test` and `npm run build`. The Mac tests run the helper’s offline validator and [capture its output in a file](../tests/usb/scripts/dymo-usb.c) to verify stop positions and tear-off handling without opening USB. For the Chrome tests, serve the static build in a separate terminal with `python3 -m http.server 5196 --bind 127.0.0.1 --directory dist`. This server has no printer endpoints. The [single-label](../tests/chrome-print.js), [batch](../tests/chrome-batch.js) and [abort](../tests/chrome-abort.js) scripts simulate USB checks, submissions and progress. The [window test](../tests/chrome-window.js) checks the editor and dialogs at desktop sizes and verifies automatic ticket renewal. The print tests deliberately simulate lost replies, so failed network entries for those mocks are expected.

```sh
npx --yes --package @playwright/cli@0.1.18 playwright-cli -s=dymo-usb open http://127.0.0.1:5196/ --browser=chrome
npx --yes --package @playwright/cli@0.1.18 playwright-cli -s=dymo-usb run-code --filename=tests/chrome-print.js
npx --yes --package @playwright/cli@0.1.18 playwright-cli -s=dymo-usb run-code --filename=tests/chrome-batch.js
npx --yes --package @playwright/cli@0.1.18 playwright-cli -s=dymo-usb run-code --filename=tests/chrome-abort.js
npx --yes --package @playwright/cli@0.1.18 playwright-cli -s=dymo-usb run-code --filename=tests/chrome-release.js
npx --yes --package @playwright/cli@0.1.18 playwright-cli -s=dymo-usb run-code --filename=tests/chrome-window.js
npx --yes --package @playwright/cli@0.1.18 playwright-cli -s=dymo-usb close
```

## What the Mac detected

| Check | Result on the attached unit |
| --- | --- |
| Host | Apple silicon, macOS 26.6.2, CUPS 2.3.4 |
| USB identity | DYMO LabelWriter 450 Turbo, vendor `0x0922`, product `0x0021`, device release `0x0112`, 12 Mb/s |
| Configuration descriptor | Configuration 1, interface 0, alternate 0. Class/subclass/protocol `07/01/02` means a bidirectional USB printer. |
| Bulk endpoints | Host to printer `0x02`, printer to host `0x82`. Both have a 64-byte maximum packet size. Bulk data was never sent. |
| Control transfer | `GET_PORT_STATUS` returned `0x18` twice. Selected, no reported error, paper-empty flag clear. |
| CUPS discovery | `direct usb://DYMO/LabelWriter%20450%20Turbo?serial=<redacted>`. The printer identified itself as `MFG:DYMO` and `MDL:LabelWriter 450 Turbo`. |
| Queue and driver | The scheduler was running. Its only queue and default destination was an unrelated network printer. The only DYMO model listed was `drv:///sample.drv/dymo.ppd`. The Mac’s `/usr/share/cups/drv/sample.drv` identifies that generic driver as `DYMO_3x0` and lists fixed paper sizes. |
| DYMO Connect | No installation found in the usual app, printer or package locations. No visible listener on TCP ports 41951–41960. |

The [USB printer class request](https://www.usb.org/sites/default/files/usbprint11a021811.pdf#page=12) used the default control pipe with `bmRequestType=0xA1`, `bRequest=1`, `wValue=0`, `wIndex=0`, `wLength=1`. It proves the printer can reply. It cannot identify the roll, confirm the next cut position or prove that a job printed. The USB release field is separate from the DYMO firmware revision.

### Repeat the checks without printing

Run these commands in Terminal from the project root. The first three check different layers. Discovery can succeed while the queue list is empty.

```sh
system_profiler SPUSBHostDataType | grep -i -A 9 'DYMO LabelWriter' | grep -v 'Serial Number'
lpinfo --include-schemes usb -v | grep -i dymo | cut -d '?' -f 1
lpstat -v | grep -i dymo | cut -d '?' -f 1
lpinfo -m | grep -i dymo
lsof -nP -iTCP:41951-41960 -sTCP:LISTEN
```

For an actual response from the device, compile the [read-only macOS diagnostic](../scripts/check-dymo-usb.c) with Apple’s Command Line Tools. It checks only devices with the matching USB IDs. It never claims the interface or writes to a bulk endpoint.

```sh
probe_dir="$(mktemp -d)" &&
  clang -std=c11 -Wall -Wextra scripts/check-dymo-usb.c \
    -framework CoreFoundation -framework IOKit -framework IOUSBHost \
    -o "$probe_dir/check-dymo-usb" &&
  "$probe_dir/check-dymo-usb"
```

Recorded output from this unit

```text
0922:0021  configuration 1  interface 0  alternate 0  class 07/01/02
Bulk IN   0x82  max packet 64 bytes
Bulk OUT  0x02  max packet 64 bytes
GET_PORT_STATUS 0x18  selected=1  paper_empty=0  error=0
```

Exit code 0 means a reply arrived. Check the flags separately. Code 1 means no matching device. Check power, cable and adapter. Code 2 means the probe could not verify the interface or read status. Run from an ordinary Mac Terminal if a sandbox blocks IOKit or CUPS. Avoid resetting the printer to diagnose access errors.

## Connect the Chrome app

The following SDK proposal is an optional driver-based alternative for future development. Skip it for the local USB test.

```text
DYMOmite in Chrome → DYMO Connect JS SDK → local HTTPS service
                  → selected macOS DYMO queue and driver → USB → 450 Turbo
```

1. When setting up printing, install the Apple silicon build of [DYMO Connect for Desktop](https://www.dymo.com/support?cfid=user-guide). DYMO lists the 450 series and macOS 14 or later for v1.6.4. Its legacy Mac Label Software v8.7.5 support ends at macOS 13. Keep any working legacy templates intact.
2. In **System Settings → Printers & Scanners**, check for the USB 450 Turbo. If absent, add that device using the matching DYMO driver. Leave the system default alone. Verify the queue with `lpstat -v` and inspect its paper choices with `lpoptions -p 'QUEUE_NAME' -l` using the actual queue name. Reject a generic or mismatched driver for the calibration trial.
3. Launch Connect and use the menu bar’s **DYMO Connect Service → Diagnose**. Follow [DYMO’s Mac service instructions](https://help.dymo.com/s/article/How-to-troubleshoot-the-DYMO-Connect-add-in-for-Word-not-loading?language=en_US) if the icon or service is missing. A healthy service may have zero connected printers.
4. Run `npm run dev` and open the loopback URL in Chrome. Keep editing independent of printer availability. Load a pinned, locally served copy of [DYMO’s framework](https://github.com/dymosoftware/dymo-connect-framework) as a classic script for the print feature, retain its license and record the revision. Isolate the browser global behind a typed adapter.

The [framework source](https://github.com/dymosoftware/dymo-connect-framework/blob/master/dymo.connect.framework.full.js) discovers HTTPS on `127.0.0.1` or `localhost`, ports 41951–41960, under `/DYMO/DLS/Printing/`. It checks `StatusConnected`, lists devices with `GetPrinters`, renders with `RenderLabel` and submits with `PrintLabel`. Let the SDK discover the port. If Chrome reports a certificate or permission failure, surface that error and check the service. Keep TLS verification enabled.

### Discovery example

Call `listTargets()` when opening the review after loading the SDK script. Catch failures in the UI. The SDK may cache failed discovery. If retry returns the same stale result after the service starts, test in a fresh tab. Never reload the editor automatically because unsaved edits live in the current tab. The examples below passed mock checks only. A live service test is still pending.

```js
const fw = window.dymo.label.framework
let ready

async function listTargets() {
  ready ??= new Promise((resolve, reject) => {
    fw.init(env => {
      if (env?.isWebServicePresent && !env.errorDetails) resolve()
      else reject(new Error(env?.errorDetails || "DYMO Connect service unavailable"))
    })
  }).catch(error => {
    ready = undefined
    throw error
  })
  await ready
  const printers = await fw.getLabelWriterPrintersAsync()
  return printers.filter(p =>
    p.isLocal && p.isConnected && !p.isTwinTurbo && p.name && p.modelName &&
    /^(?:DYMO )?LabelWriter 450 Turbo$/i.test(p.modelName.trim().replace(/\s+/g, " "))
  )
}
```

The USB product string on this unit has an extra space before “Turbo”. Normalize model names for comparison only. Present the eligible devices, require a selection and retain the SDK’s exact `name` for submission. If there is no match, show the reported model for diagnosis. Recheck the selection before sending. Never substitute the default printer or the first available queue.

## Measure the roll

**Treat one tube and its cap as one physical page.** Confirm the loaded roll against the project’s Andwin Scientific 91386000 / Fisher NC0314228 stock and any known-good lab print. The 450 Turbo cannot tell the app which custom die cut was loaded. [USA Scientific](https://www.usascientific.com/label-instructions) supplies legacy 450 templates and warns that its PC files are incompatible with Connect. [Diversified Biotech](https://www.divbio.com/labels/cryo-tags-tough-spots/direct-thermal-cryo-tags/direct-thermal-cryo-tags-1-50-inch-x-0-50-inch-and-0-375-inch-spot) cautions against using this stock family with LabelWriters. Verify feeding on the actual roll.

These are **template coordinates only**. Both files draw a portrait layout with the tube’s long axis along the page and the cap below it. The editor shows them side by side. The table uses `CustomPaper/Size` and the centers of the two shapes in `DrawCommands`, before driver offsets. One twip is 25.4/1440 mm.

| Legacy template | Page width × length | Cap center relative to tube center, X | Y |
| --- | ---: | ---: | ---: |
| [Mac](https://cdn-tp2.mozu.com/27776-m1/cms/files/711ea5c8-ca90-4b45-804b-619981114bcb) · `CustomLabels.xml` → `DTCR-6000` | 22.225 × 50.8 mm | +1.588 mm | +24.165 mm |
| [PC](https://cdn-tp2.mozu.com/27776-m1/cms/files/effc6d5b-b5d2-40c1-aa64-9e45015da6ed) · `9138-6000 (Combo Label).label` | 22.225 × 63.5 mm | −0.706 mm | +24.165 mm |

The crosswise difference is **2.29 mm**. Both files draw an 8.82 mm spot, while the [preview](sizing.md) uses a 9.525 mm cap, a 38.1 × 12.7 mm tube and a 0.7 mm visual gap. Neither page length establishes the actual repeat distance.

1. Record which piece enters first. Mark X across the backing and Y in the feed direction. Choose one repeatable origin, such as the left backing edge at a registration hole. Measure the backing width, die sizes, both center coordinates and the sensor hole position. If there is no compatible registration mark or hole, stop and verify media compatibility.
2. Pick the same point on six consecutive labels. Measure from the first to the sixth and divide by five to get the pitch. Record the driver’s paper size, printable origin and margins separately. Save the measured values, rotation per piece, printer model, driver version and calibration date in a versioned stock profile. Leave unmeasured values unset.
3. Verify that Connect can represent one complete repeat at actual size. Reject substituted paper, cropping, forced fitting or a missing cap. If it cannot represent the page, use the [alternatives below](#if-connect-cannot-preserve-the-page). Changing the font size cannot fix feed drift.

## Build the print feature

The following plan covers a potential Connect integration. The [current USB implementation](#local-usb-test) supports test prints, single labels and two-step batches directly.

Keep the existing editor usable without a printer. Suggested modules under `src/print/` are listed in build order.

| Module | Responsibility |
| --- | --- |
| `plan.ts` | Snapshot the confirmed rows and styles from [App.tsx](../src/App.tsx). Apply [LabelRow.copies](../src/model.ts) once, in source order. Check safe totals and a practical batch limit before expansion. Keep source row and copy index for recovery. |
| `render.ts` | Reuse [layoutPair](../src/layout.ts) and [Arial measurement](../src/measure.ts). Render only black text on a white page using the stock profile. The [preview SVG](../src/Preview.tsx) contains guides, padding, colors and clipping that must stay off the roll. |
| `connect.ts` | Wrap discovery, SDK rendering and explicit submission as separate operations. Use a mock adapter in tests. Send only each rendered label to the local service. Keep workbook data, identifiers, printer serials and image payloads out of logs. |
| `PrintReview.tsx` | Display the selected printer, stock profile, current label or batch scope, total physical labels and rendered proof. Require a separate click to print. Lock submission while pending. |

### Render one label

Use 300 × 300 dpi for the first proof. Map the measured centers into the driver’s printable rectangle, accounting for the page origin and margins once. For each piece, translate to its center, rotate to match the roll feed, then draw the layout’s alphabetic baselines in millimeters. Preserve bold, italics, underlining, blank lines and leading zeros. The layout already includes alignment. Use its point size directly and avoid a second shrink-to-fit step.

- Convert millimeters to dots with `mm * 300 / 25.4` and points to dots with `pt * 300 / 72`. Keep fractional coordinates until rasterization. At this scale the nominal tube is 450 × 150 dots and the cap is about 113 dots across.
- Check ink bounds against both the safe die area and the driver’s printable rectangle **before** clipping. One piece may be blank. Block a fully blank label, clipping or invalid copy count. Require review for sizes below 6 pt. Give [issues](../src/Batch.tsx) stable codes so print eligibility never depends on matching warning text.
- If Connect supports the measured page, save a dedicated template with one embedded image object named `PAIR` covering the calibrated printable rectangle. Match the image aspect ratio to that rectangle. For a Connect template the image must already contain a `Data` node. Use the [SDK’s label methods](https://github.com/dymosoftware/dymo-connect-framework/blob/master/dymo.connect.framework.full.js) to replace it and inspect the returned preview.

```js
// Run after discovery with a verified, local template and a selected device.
// pngBase64 is the PNG payload without a data URL prefix.
async function prepareProof(templateXml, pngBase64, selected) {
  const label = fw.openLabelXml(templateXml)
  if (!label.isValidLabel() || !label.getObjectNames().includes("PAIR")) {
    throw new Error("Missing PAIR image template")
  }
  label.setObjectText("PAIR", pngBase64)
  if (label.getObjectText("PAIR") !== pngBase64) throw new Error("Image replacement failed")
  const preview = await label.renderAsync("", selected.name)
  return { label, preview }
}
```

### Submit and recover

After the operator confirms one test label, recheck the destination and use the **same** label object that produced the proof. Invalidate approval on any edit, printer change or profile change. The submission call is `await label.printAsync(selected.name, fw.createLabelWriterPrintParamsXml({ copies: 1 }), "")`. Keep driver copies at one when the plan already enumerates copies.

Submit sequentially. Report **Submitted** when the service accepts a request. Only the physical output confirms the label was printed correctly. On a timeout or disconnect, pause, identify the last submitted row and copy, and check the queue and output before resuming. A lost response can follow a successful print. Never retry an uncertain job automatically or switch transports mid-batch.

## If Connect cannot preserve the page

**First check the installed 450 driver.** If it supports the measured paper and printable area, test a local Mac helper that sends one exact-size PDF page per label through CUPS. Use `mm * 72 / 25.4` for PDF points and explicit paper and queue selections. Pass arguments directly to the print tool, limit it to the verified USB queue, and disable scaling. Chrome’s editor page is unsuitable print content. If the driver changes the page size, stop this trial.

**Direct USB is a separate implementation.** The native status probe verifies only the control transfer. A [WebUSB experiment](https://developer.chrome.com/docs/capabilities/usb) needs a secure context, an operator click and `navigator.usb.requestDevice({ filters: [{ vendorId: 0x0922, productId: 0x0021 }] })`. Verify the descriptor, open the selected device and claim interface 0 in configuration 1. [macOS may refuse a claim](https://developer.chrome.com/docs/capabilities/build-for-webusb#macos) if another application or driver owns the interface. Use one transport at a time and release it on exit.

- WebUSB takes endpoint **number 2** for both `transferOut` and `transferIn`. The direction is part of the API. Native endpoint addresses are `0x02` and `0x82`. The printer consumes binary commands and monochrome raster rows. It has no fonts and cannot interpret plain text, PDF, PNG or label XML sent directly to USB.
- The [450 technical reference, pp. 7–18](https://download.dymo.com/dymo/technical-data-sheets/LW%20450%20Series%20Technical%20Reference.pdf#page=7) describes the device-specific protocol. `ESC A` (`1B 41`) is a **bulk write** requesting a one-byte reply. Its masks are `0x20` paper out, `0x40` jam, `0x80` error and `0x02` top of form. Do not decode USB control status `0x18` with these masks. No bulk commands were tested.
- In default 300 dpi mode, `ESC B` sets a byte offset and `ESC D` a row length of 1–84 bytes. Their sum must stay within 84 bytes (672 dots). Each uncompressed row starts with `0x16` followed by exactly the specified byte count. The USB packet size is independent of row length. Respect the [rated limits](https://download.dymo.com/dymo/user-guides/LabelWriter/LW450Series/UG/LabelWriter_UserGuide_en-US.pdf#page=20) of 56 mm print width and 62 mm media width.
- For die-cut media, `ESC L` takes a big-endian search limit for the next registration mark. It does not detect the paper size. `ESC G` advances between labels and `ESC E` advances to tear-off. Test the encoder offline first. Never feed, reset or send raster data as a connection check.

## Acceptance checklist

These entries record the original USB development trials. Consult the [release notes](https://github.com/BRPollak/DYMOmite/releases) for packaged app validation.

- [x] **Offline** — build, validate the single-job encoder and test empty media, stale selection, double click, cancellation and lost acknowledgement. Opening, importing, checking and rendering issued zero print requests. The Chrome test checked the revised tick positions and compared all 26,942 bytes of the selected row’s proof to its simulated submission.
- [x] **Data** — verified [example workbook](../public/DYMOmite-template.xlsx) copy order `007, 007, 008` and all 96 [fixture rows](../tests/fixtures/DYMOmite-96.xlsx) in the editor. Confirmed one test submission for a row with two copies. Checked selected bold, italic and underlined text in proofs, µ, °, labels with only one piece filled and clipping. The [Phase 1 checks](acceptance.md) passed.
- [x] **Original simulated batch** — checked identical repeats, workbook order, partial ranges, empty rows, lost replies, a 96-label Chrome submission and the Mac validator at the 100-label limit. No hardware was used for these tests.
- [ ] **Additional hardware** — repeat with the printer disconnected, a different model and multiple attached 450 Turbos. Verify that the app refuses to substitute a destination.
- [ ] **One physical label** — after explicit confirmation, print a synthetic `TEST 007` tube and `007` cap with small center marks. Verify exactly one advance, orientation, legibility, margins and cap centering. Record X/Y errors in mm. Subtract measured displacement from the corresponding profile offset. For example, if only the cap is 0.5 mm too far right, move only the cap center 0.5 mm left and repeat the single proof.
- [ ] **Short run** — leave the test label attached. Start a three-label trial, inspect the first label, then confirm the remaining two. Verify order, copies, no skipped labels and no drift between first and last. A constant displacement suggests origin error. Growing displacement suggests pitch, media selection or registration sensing. Resolve drift before enabling normal batches.
