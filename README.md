# <img src="public/dymomite.svg" width="40" height="40" align="top" alt="" /> DYMOmite

Design and print matching **tube and cap labels** on a Mac. Type one label, make several copies, or import an Excel sheet to print a different label for each sample. One rectangular tube label and its round cap count as **one label**.

## Download DYMOmite

**[Download DYMOmite v1.0.3 for Mac (.dmg)](https://github.com/BRPollak/DYMOmite/releases/download/v1.0.3/DYMOmite-v1.0.3-macOS-arm64.dmg)** · [Release notes](https://github.com/BRPollak/DYMOmite/releases/tag/v1.0.3) · [SHA-256 checksum](https://github.com/BRPollak/DYMOmite/releases/download/v1.0.3/DYMOmite-v1.0.3-macOS-arm64.dmg.sha256)

| What you need | Details |
| --- | --- |
| Mac | Apple silicon (M1 or later) with macOS 14 or later. Check **Apple menu → About This Mac**. This installer does not support Intel Macs. |
| Printer | One **DYMO LabelWriter 450 Turbo** connected by USB. You can edit labels and preview a print without a printer. |
| Labels | **Andwin Scientific 91386000** (Fisher **NC0314228**) tube and cap combination roll. Load it so the tube feeds first. |

DYMOmite runs offline after installation. You don't need a GitHub account, a separate browser, DYMO Connect, a printer queue or developer tools.

[Install](#install-on-mac) · [First test](#test-the-alignment) · [Single label](#print-a-single-label) · [Excel batches](#prepare-an-excel-batch) · [Calibration](#adjust-the-roll-settings) · [Troubleshooting](#troubleshooting)

![Single label editor with the roll confirmation, Copies field and Print 1 label button below the live preview](docs/images/editor.png)

## Install on Mac

1. **Download** [DYMOmite-v1.0.3-macOS-arm64.dmg](https://github.com/BRPollak/DYMOmite/releases/download/v1.0.3/DYMOmite-v1.0.3-macOS-arm64.dmg). On the release page, choose the file ending in `.dmg` under **Assets**. You can skip the source code archives.
2. **Install.** Double-click the downloaded disk image and drag **DYMOmite.app** onto the **Applications** folder in the window that opens.
3. **Open.** Eject the disk image in Finder. Open **Applications** and double-click **DYMOmite**.

### If macOS blocks the app

> [!IMPORTANT]
> The developer does not have a paid Apple Developer Program membership. DYMOmite has no Apple Developer ID signature and **has not been notarized by Apple**. macOS may say it cannot verify the developer or check the app for malicious software.
>
> Only continue if you trust the [official download](https://github.com/BRPollak/DYMOmite/releases/tag/v1.0.3) and are confident it hasn't been altered. If macOS says the app **will damage your computer** or **is damaged**, stop and do not override the warning.

1. Try opening **DYMOmite** from Applications, then dismiss the verification warning.
2. Go to **Apple menu → System Settings → Privacy & Security**. Scroll down to **Security**.
3. Find the message about **DYMOmite**, choose **Open Anyway**, and confirm. Enter your Mac login password if asked. This saves an exception for DYMOmite.

If the button is missing, try opening DYMOmite again and return to these settings within about an hour. If your Mac allows only App Store apps, check **Allow apps downloaded from**. On a managed Mac, your administrator may need to help. See [Apple's security guidance](https://support.apple.com/en-us/102445) and [instructions for an unknown developer](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac).

## Test the alignment

**Test connection** is available on both **Single label** and **Batch**. It checks the USB printer without feeding a label. The result appears beside the printer name for 30 seconds. This step is optional. DYMOmite checks the printer when you print from the editor or open a print review.

**Confirm the roll once per session.** Before your first print, check the label position and make sure you have enough labels. Tick the box below the live preview or in the print review. It stays checked across **Test print**, **Single label** and **Batch** until you clear it or close DYMOmite. Each print still requires a click.

> [!TIP]
> **Print a test label first and leave it attached.** The first label after tearing off a strip may be off-center. Keep the strip attached until you finish the next run.

1. Turn on the printer, connect it to the Mac and load the roll. Check that each tube and cap pair has a registration mark or hole.
2. Choose **Test print → Calibration**. The [test preview](docs/images/proof.png) shows `TEST 007` on the tube and `007` on the cap with center marks. Opening the preview checks the printer automatically without feeding a label.
3. Inspect the proof, tick the box if needed and choose **Print 1 label**.
4. Inspect both pieces. If the text stays off-center on subsequent labels, [adjust the roll settings](#adjust-the-roll-settings) before printing a batch.

To test your own text, select **Current label** or **Row N** in the test window. A test uses one extra label and leaves your batch quantity unchanged.

## Print a single label

1. Open **Single label**. Gray examples appear in the empty fields and live preview. They disappear together as soon as you type in any field and return when you clear both pieces. They never print. Type or paste one line at a time, up to three lines each for the tube and cap. You can leave one piece blank.
2. Select text to make it **bold**, *italic* or underlined using the toolbar or **⌘B**, **⌘I** and **⌘U**. With no selection, the buttons format the whole tube or cap.
3. **Auto** starts at 12 pt and shrinks the text to fit. Enter a point size for manual control or click **Auto** to restore fitting. The live preview shows the print sizes. Resolve any clipping warnings before printing.
4. Check the live preview and tick the roll confirmation box below it if needed. Leave **Copies** at 1 and click **Print 1 label**. To print another label, edit the text as needed and click the same button again.
5. For 2–100 copies, enter the quantity and click **Print first label**. Leave it attached and inspect it. When the printer shows **Ready**, click **Print remaining N labels** or **Cancel** to return to editing. **Copies** resets to 1 after the run.

**Keep the cap easy to read.** A short ID such as `007` leaves more room for larger text. Multiple lines, more than seven characters on one line or text below 6 pt can be hard to read. Check the printed result at actual size.

## Prepare an Excel batch

Choose **Batch → Download Excel batch template** or [download the Excel template here](https://github.com/BRPollak/DYMOmite/raw/v1.0.3/public/DYMOmite-template.xlsx). Replace the example rows with your samples. Keep the worksheet named `Labels` and these headers in row 1.

| Line 1 | Line 2 | Line 3 | Cap 1 | Cap 2 | Cap 3 | Copies |
| --- | --- | --- | --- | --- | --- | ---: |
| pXXX007 | Prep A | XXX | 007 | | | 2 |
| pXXX008 | Prep B | XXX | 008 | B | XXX | 1 |

The example makes three labels in order — **007, 007, 008**. The final cap has three lines.

- Format the six text columns as **Text** before entering IDs to preserve leading zeros. Use one line per cell. For formulas, paste the displayed values as text so they import reliably.
- Start in row 2 and leave no gaps between samples. Each row needs tube text, cap text or both. Leave **Copies** blank for one label or enter a positive whole number.
- Save as an unprotected **.xlsx** file. Older sheets with a single **Cap** column also work.
- Choose **Import Excel**, review the proposed rows and click **Import batch**. For errors, fix the indicated rows in Excel and choose the file again. Canceling keeps the previous batch.

![The imported two-row workbook with three labels and the first row selected](docs/images/batch.png)

**Check the import warnings.** Hidden rows count toward your print total. Formula cells use the result saved in the workbook, which may be outdated. Check the flagged rows and tick the confirmation box to include them. If you want to leave out hidden rows, remove them from a copy of your sheet and import that copy.

**Duplicate cap IDs** are flagged when two rows share the same first populated cap line. The comparison ignores spaces at the ends and preserves leading zeros and capitalization. Intentional repeats can still print. Multiple copies of one row are fine.

Click a row or use the arrows to review it. Text edits and formatting applied to a selection affect only that row and its copies. Whole-label formatting and size settings apply to the corresponding piece across all rows. Click the warning count to move between flagged rows.

Use **⌘Z** while editing the current row. Switching rows resets Undo. **Edited** beside the filename means quitting will prompt you before discarding changes.

Switching between **Single label** and **Batch** keeps your manual label and workbook separate. To discard the imported batch and its edits, click **×** in the batch header and confirm **Close batch**.

## Print a batch

1. Choose **Review and print batch**. Without a workbook, set **Copies** for the manual label. It starts at 3 in Batch mode.
2. For Excel, check **First label** and **Last label** in the [batch review](docs/images/review.png). These numbers count physical labels after expanding copies. In the example, labels 2–3 are the second `007` and the `008`. For a larger workbook the first review selects labels 1–100.
3. Inspect the proofs, check the quantity and tick the box if needed. For one label, choose **Print 1 label**. Otherwise, choose **Print first label**. It prints the first label in the selected range and counts toward the total.
4. Leave it attached and check the alignment. When the printer shows **Ready** again, choose **Print remaining N labels**. Wait until the last label reaches the tear bar before tearing.

For workbooks over **100 labels**, choose **Next batch** to review up to 100 more unsubmitted labels. A run can end partway through the copies of a row. After the end of the workbook, the app offers earlier skipped ranges. Check each range before printing. Closing or replacing the workbook clears this history.

### Stop and resume

**Submitted** means the app sent the label over USB. The printer may still be feeding it. The progress count includes the first label you inspected.

Choose **Abort printing** to finish the current label and skip the rest. Wait for **Printing stopped** or **Batch stopped** and let the strip reach the tear bar. **Finishing…** means the last label is already underway.

Inspect the strip, then choose [**Review remaining N labels**](docs/images/stopped.png) to reopen the unsent range or copy count. Check it before printing. If the final count is unknown, check which labels actually printed and choose the remaining range yourself. DYMOmite never resends a job automatically.

## Adjust the roll settings

Open **Test print → [Adjust roll settings](docs/images/settings.png)**. All values are in millimeters. If the first label after tearing is off-center, leave it attached and [test again](#test-the-alignment). Adjust the settings only if the problem repeats.

### Center the tube or cap text

Hold the printed strip with the **tube on the left and the text upright**. The on-screen preview is rotated 90° clockwise. Follow the arrows for the direction you want the text to move on the strip.

![With the tube on the left, increasing X moves the print up and decreasing X moves it down. Increasing Y moves it right and decreasing Y moves it left.](docs/images/roll-adjustments.svg)

| Print position | Move text | Tube setting | Cap setting |
| --- | --- | --- | --- |
| Too far left | Right → | Increase **Tube Y** | Increase **Cap Y** |
| Too far right | Left ← | Decrease **Tube Y** | Decrease **Cap Y** |
| Too high | Down ↓ | Decrease **Tube X** | Decrease **Cap X** |
| Too low | Up ↑ | Increase **Tube X** | Increase **Cap X** |

On a **Calibration** print, the midpoint between the two ticks on each piece marks the print center. Measure how far it is from the center of that piece. Adjust the corresponding value by that distance.

For example, if the cap prints **0.5 mm too high**, decrease **Cap X** from `13` to `12.5`. This moves the cap text down 0.5 mm and leaves the tube unchanged.

Choose **Apply settings** and print another **Calibration** label. Check the actual strip because the gray outlines in the preview move with the text.

### Check the roll measurements

If the print shifts farther off-center with each label, check **Label spacing**. If the offset stays the same, [adjust the tube or cap center](#center-the-tube-or-cap-text).

![Six consecutive registration marks span five gaps. The width arrow runs across the full backing, including the margins above and below the labels.](docs/images/roll-measurements.svg)

Lay the strip flat. In **Test print → [Adjust roll settings](docs/images/settings.png)**, change only the values that differ from your roll.

- **Label spacing** (48–76.2 mm) — Count six consecutive registration marks or holes. Measure from the center of the first to the center of the sixth. Divide by **5** and enter the result. For example, if the five gaps span 300 mm, enter **60**.
- **Backing width** (14–30 mm) — Measure straight across the paper from edge to edge, including both margins. Enter the full width. This changes the preview width and leaves both print centers in place.

Choose **Apply settings**, then print a few **Calibration** labels without tearing the strip. Check that the text stays centered from one label to the next.

**Restore defaults** loads the estimated Andwin defaults. **Use Mac template** loads [alternate measurements](docs/labelwriter-450-turbo.md#calibrating-the-roll). Both presets replace all six fields, including the tube and cap centers.

Single labels and batches share the applied settings. DYMOmite remembers the six measurements on this Mac after you quit. To reset them, choose **Restore defaults** and then **Apply settings**.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| No printer, offline or busy | Check power and USB, connect only one 450 Turbo, and close other printing apps. For a failed connection check in the editor, click Print again when the printer is ready. Print reviews recheck automatically. |
| Empty roll or jam | Reload the labels or clear the feed path. Check the roll and wait for **Ready** before printing. The confirmation box stays checked. |
| Clipped text or tiny lettering | Switch to **Auto**, move text to another line or shorten the description. Keep the sample ID intact. |
| Import or printing blocked | Check the worksheet name, headers, empty rows, merged cells and copy counts. An empty row blocks the whole batch, even outside the selected range. |
| Connection lost while printing | Check the strip before retrying. Some labels may already have printed. |

For help, [report a problem on GitHub](https://github.com/BRPollak/DYMOmite/issues). Include your macOS version, printer model and the message you saw. Remove sample identifiers and other private information first.

## Privacy, updates and removal

- **Your work stays on your Mac.** DYMOmite reads workbooks locally and leaves the original file unchanged. Label edits, imported batches and submission history last only for the current session. Only the six applied roll measurements are saved as preferences. Keep your source workbook.
- **Update** by quitting DYMOmite, opening the [latest Mac download](https://github.com/BRPollak/DYMOmite/releases/latest) and replacing the app in Applications when Finder asks. The version appears next to the app name in the upper-left corner.
- **Uninstall** by quitting DYMOmite and moving it from Applications to the Trash. Keep your Excel files separately.

[Release notes and previous downloads](https://github.com/BRPollak/DYMOmite/releases) · [MIT license](LICENSE)
