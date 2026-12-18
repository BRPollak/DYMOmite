# Sizing the tube and cap

**Start with centered, regular Arial and Auto on both pieces.** Aim for a unique three- or four-digit cap ID when your naming scheme permits. Keep the full identifier on the tube. Never drop a leading zero or shorten an ID automatically.

## Measurements in Chrome on this Mac

The values below are the app's measured Auto sizes with regular Arial.

| Tube lines | Auto size |
| --- | ---: |
| `pBRP007` | 12 pt |
| `pBRP007`, `Prep A` | 12 pt |
| `pBRP007`, `Prep A`, `BRP` | 10.5 pt |

| Cap ID | Auto size | Recommendation |
| --- | ---: | --- |
| `007` | 12 pt | Good starting point |
| `1234` | 9.7 pt | Good starting point |
| `12345` | 7.9 pt | Review at actual size |
| `123456` | 6.6 pt | Close to the warning threshold |
| `1234567` | 5.7 pt | Review the ID before use |
| `WWWW` | 5.9 pt | Wide letters can trigger an earlier warning |
| `IIII` | 12 pt | Narrow letters leave room |

**Character count alone cannot predict fit.** For a single tube line, 30 zeros or 18 uppercase Ws stayed at or above 6 pt. Formatting even a few characters can change the fitted size.

Cap labels with multiple lines or more than 7 characters on any line may not print clearly. If a line gets too small, move descriptive text to an available line or remove redundant wording before changing an identifier. For a crowded cap, choose a shorter code only if it still identifies the sample uniquely.

## How the preview fits text

| Piece | Nominal stock | Provisional inset | Available area |
| --- | --- | --- | --- |
| Tube | 38.1 × 12.7 mm | 1 mm per edge | 36.1 × 10.7 mm |
| Cap | Ø 9.525 mm | 0.75 mm radially | Ø 8.025 mm |

The editor measures the characters in Arial, including the widths of bold characters, italic overhangs and space below the baseline for underlines. It centers each line horizontally and each block vertically, preserves empty lines between populated fields, and keeps at least 1.08 em between baselines. Each piece starts at 12 pt and independently shrinks to fit. Each piece uses a common point size for up to three lines. For each cap line, Auto checks the farthest corner of the text against the usable circle. The middle line has more room for a long ID than the top or bottom line. The app repeats this calculation for each row in a batch.

The [DYMO Label v8 guide](https://download.dymo.com/UserManuals/DYMOLabelv8UserGuide.pdf#page=49) describes centered and middle alignment and shrink-to-fit. The [USA Scientific PC templates](https://cdn-tp2.mozu.com/27776-m1/cms/files/effc6d5b-b5d2-40c1-aa64-9e45015da6ed) include `9138-6000 (Combo Label).label`, which sets both text objects to regular 12 pt Arial with those alignment and fitting options. The tube text box is about 36.2 × 11.5 mm when viewed horizontally. The preview uses slightly more vertical padding and keeps both pieces upright for easy reading.

**6 pt is a provisional review threshold.** The [LabelWriter 450 series guide](https://download.dymo.com/dymo/user-guides/LabelWriter/LW450Series/UG/LabelWriter_UserGuide_en-US.pdf#page=20) specifies 300 dpi. At that resolution a 6 pt em is about 25 dots, and actual glyphs occupy only part of it. DYMO does not establish a 6 pt readability guarantee here. An enlarged screen cannot settle physical legibility.

## What needs a physical check

[DTCR-6000's catalog dimensions](https://www.divbio.com/labels/cryo-tags-tough-spots/direct-thermal-cryo-tags/direct-thermal-cryo-tags-1-50-inch-x-0-50-inch-and-0-375-inch-spot) give the 1.5 × 0.5 inch tube and 3/8 inch cap. The [supplier's Mac templates](https://cdn-tp2.mozu.com/27776-m1/cms/files/711ea5c8-ca90-4b45-804b-619981114bcb) and PC templates both draw a gap of 40 twips (about 0.7 mm) and a spot of 500 twips (about 8.82 mm). They differ on the spot offset and page length. The preview uses the catalog diameter, a 0.7 mm visual gap and aligned centers. These choices do not define printer coordinates.

[USA Scientific provides LabelWriter 450 setup instructions](https://www.usascientific.com/label-instructions), while [Diversified Biotech cautions against DYMO compatibility](https://www.divbio.com/labels/cryo-tags-tough-spots/direct-thermal-cryo-tags/direct-thermal-cryo-tags-1-50-inch-x-0-50-inch-and-0-375-inch-spot). The lab's working v8 template and output should guide any later calibration. Check actual margins, spot center, gap, backing width, feed direction, pair spacing and legibility before adopting print settings.
