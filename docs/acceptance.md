# Acceptance checks

Use [the build instructions](building.md) and run `npm test` before packaging. The desktop tests exercise the local server using simulated printer responses. Check that an unrelated client is denied, that the workbook matches the bundled template and that a ticket cannot be reused.

Run the [browser checks](labelwriter-450-turbo.md#repeat-the-simulated-print-test) against a static build. Include `tests/chrome.js` before the print scripts for the editor and Excel import checks. These tests keep simulated printing separate from the printer hardware.

## v1.0.3 release checks

All 66 automated tests and six Chrome scripts passed on Apple silicon with macOS 26.6.2. The browser checks covered 120 layouts, including the Single label controls and first-copy inspection. A simulated double-click sent one label. Editing the cap and printing again sent the updated label with a new printer ticket. The submitted pixels matched the current-label proof byte for byte.

The checks also covered an empty roll, a lost reply, stopping and resuming a run, and a 201-label workbook. The disk image and SHA-256 checksum verified. The app copied from the image and its USB helper passed signature checks. In an isolated Electron profile, the packaged code retained the roll confirmation between print modes and cleared it on restart. Calibration persisted across the restart.

These checks used simulated printer responses. See the [physical checks](labelwriter-450-turbo.md#acceptance-checklist) for feed, alignment and legibility.

## v1.0.2 release checks

The refreshed installer also passed checks for all six placeholder fields, an empty print proof and the optional **Test connection** action in both modes. The tests changed the simulated paper status between a manual check and a review to verify that the review checks independently.

On Apple silicon with macOS 26.6.2, all 66 automated tests and six Chrome scripts passed. The browser checks covered 120 window layouts, 96 sample rows and a simulated 201-label workbook. The latter included a copy boundary between labels 100 and 101, a one-label final range and a separate lost-reply trial.

The packaged code ran in an isolated Electron profile. Checks included blank startup, restoring calibration after a restart, restoring defaults, importing the template, keeping Undo within one row and handling both choices when quitting with unsaved edits. The disk image passed checksum and image verification. The mounted app and USB helper passed signature verification.

These tests used simulated printer responses. Verify feed, alignment and legibility with the [physical checks](labelwriter-450-turbo.md#acceptance-checklist) on the lab roll.

## Historical editor prototype

The following report records an early prototype. Some controls and worksheet columns in this report differ from the shipping app. For the current workflow, see the [user guide](../README.md).

**Pass** on December 17, 2026. Google Chrome **159.0.8154.108** on macOS **26.6.2** (Apple silicon). The installed Chrome ran headlessly in an isolated Playwright session. Both the development server and compiled build passed. Node 22.23.1 and npm 10.9.8 were used.

| Check | Result | Observed behavior |
| --- | --- | --- |
| Single pair and one-click flip | Pass | Tube rotated 180° while the cap stayed upright. Both pieces cycled through all four rotations. Screen bounds stayed fixed. Returning to 0° restored the original SVG. |
| Fitting and formatting | Pass | Bold, alignment, manual overflow, restoring Auto, and the 6 pt warning worked. The full long cap ID remained in the SVG. Small text and overflow on different lines produced separate messages. [Measured sizes](sizing.md) |
| Download and review | Pass | Download matched the supplied template byte for byte. Two source rows yielded three pairs in order, 007, 007, 008. Cancel left the previous batch intact. |
| Edit the second row | Pass | Changing Prep B to Prep B edited preserved both 007 copies. Bold and rotation carried across rows. Clearing both pieces flagged the empty row until repaired. |
| 96-row review | Pass | 96 rows, 96 pairs. Compared all three tube fields and the cap in every SVG with the source worksheet XML in sequence. All 384 values matched. |
| Recovery | Pass | The [edge cases](../tests/fixtures/edge-cases.xlsx) preserved 007, µ and °, defaulted blank Copies to one and recognized one-sided pairs. The empty row 3 blocked import. Rows 4 and 5 flagged zero and copies-only entries. Row 6 flagged a 1.4 pt cap. The [missing header](../tests/fixtures/missing-header.xlsx) flagged row 1, Cap. A corrected selection worked afterward. |
| Local handling | Pass | Source workbook checksums were unchanged. During production import, Chrome recorded only loopback resources. |
| Build and unit checks | Pass | Strict TypeScript and Vite build succeeded. All 15 unit and fixture tests passed. Vite reported a size advisory for the ExcelJS chunk, loaded only on first import. |

### Repeat the editor checks

From the repository root, run `npm test` and `npm run build`. For the browser pass, start `npm run dev` in a separate terminal, then run the following from the root with Google Chrome installed. Change the URL if Vite chose another port.

```sh
npx --yes --package @playwright/cli@0.1.18 playwright-cli -s=dymomite open http://127.0.0.1:5173/ --browser=chrome
npx --yes --package @playwright/cli@0.1.18 playwright-cli -s=dymomite run-code --filename=tests/chrome.js
npx --yes --package @playwright/cli@0.1.18 playwright-cli -s=dymomite close
```

The browser script checks the known fixture values and refreshes the screenshots in `output/playwright/`. The separate source XML comparison and download checksum checks above were additional verification.

### Outside the prototype checks

Production labels and batches, native Excel editing, physical legibility, roll dimensions and feed, the lab's installed DYMO v8 template, printer behavior, packaged applications and Windows. No print jobs were sent. No printer or DYMO settings were changed.
