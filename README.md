# fdm-infill-ann

Interactive 3D tensile test of 22 slicer infill patterns, with a small neural network that predicts print strength and length deviation. Made for KKMM4843 AI in Manufacturing, UKM.

## Open it

Live site: https://ifanshmy.github.io/fdm-infill-ann/

Or download `infill-lab.html` and double-click it. It works offline, in Chrome.

## What it does

- Pulls a printed PLA test piece until it breaks, for any pattern and density
- Shows the cross-section of every pattern at 10 to 100% infill
- Compares published lab results for strength, stiffness and strain at break
- Trains an 8-8-2 neural network in the page on 33 published results

Strength figures come from published tests. The simulation only decides where and in what order the strands break. The network demonstrates the method and is not a design tool. All sources are listed on the page.

## Files

| Path | Content |
|---|---|
| `infill-lab.html` | The whole site in one file, built by `build/single.py` |
| `site/` | Source: `core.js` (infill paths, fracture, network), `data.js` (published data), `scene.js` (3D view), `app.js` (page) |
| `site/test.js` | Physics checks |
| `DESIGN.md` | Design rules |

Rebuild the single file (needs internet): `python build/single.py`

Run the checks: `cd site && node test.js gyroid,grid 40`

## Licence

AGPL-3.0. The infill toolpaths are adapted from [Bambu Studio](https://github.com/bambulab/BambuStudio), which uses the same licence. `infill-lab.html` also contains three.js (MIT) and the Host Grotesk font (SIL Open Font License).
