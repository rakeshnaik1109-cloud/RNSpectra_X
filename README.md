# RNSpectraX™ (Spectral Plotter and Analytics Suite)

RNSpectraX turns raw experimental data into analysed, publication-ready figures,
entirely inside your web browser. There is nothing to install, no account to
create, and your data never leave your computer.

It has two workspaces:

1. **Raman / Spectral mode** — for Raman and SERS spectroscopists. Load raw
   spectrometer files, remove cosmic-ray spikes, correct the baseline, smooth,
   average replicates with SD/SEM bands, detect and assign bands, and compare
   which bands are shared or unique across samples.
2. **XY Plotting & Fitting mode** — a general scientific plotter for any
   discipline. If your data are X–Y pairs (a calibration curve, an I–V
   characteristic, a decay, an absorbance or diffraction pattern, a thermogram,
   a simulation output), you can plot them with error bars and fit them with
   proper least-squares regression and parameter uncertainties.

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.23593680.svg)](https://doi.org/10.5281/zenodo.23593680)

**Version 3.5** · **DOI:** [10.5281/zenodo.23593680](https://doi.org/10.5281/zenodo.23593680) · **Authors:** [Rakesh Naik](https://scholar.google.com/citations?user=xDMzlr0AAAAJ&hl=en "Google Scholar")<sup>1</sup>, Sachin Kumar Srivastava<sup>1,2</sup>
<sup>1</sup>Centre for Photonics and Quantum Communication Technology, IIT Roorkee ·
<sup>2</sup>Department of Physics, IIT Roorkee
© 2026 Rakesh Naik and Sachin Kumar Srivastava. All rights reserved.

**How to cite:** Naik, R., & Srivastava, S. K. (2026). *RNSpectraX (Spectral Plotter and Analytics Suite)* (Version 3.4) [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.23593680 — BibTeX in [Citing RNSpectraX](#citing-rnspectrax).

---

## Who it is for

- **Spectroscopists** who need a repeatable Raman/SERS processing pipeline
  without scripting it from scratch.
- **Students and researchers in any field** (physics, chemistry, biology,
  materials science, engineering, environmental science) who need a clean graph
  with error bars and a trustworthy fit, quickly.
- **Teaching labs**, where a browser tool that runs on any machine avoids
  installation and licence problems.
- **Reviewers and collaborators**, who can open the same tool and reproduce a
  figure from the same settings.

---

## Where your data go

Nowhere. Parsing, despiking, baseline fitting, averaging, peak detection, curve
fitting and export all run in JavaScript inside your browser tab. There is no
backend, and no network request carrying your data. Processing
settings are stored in `localStorage` on your own machine so a recipe survives a
reload; your files are not.

The only thing recorded is an anonymous visit count, plus which features were
used (for example "XY plot" or "Identify"), sent with
[GoatCounter](https://www.goatcounter.com): no cookies, no personal data, and
nothing about your files or spectra.

The "● N using now" count in the footer is live presence through
[Supabase Realtime](https://supabase.com/docs/guides/realtime/presence): each open
tab holds one connection identified only by a random number made when the tab
opens and forgotten when it closes. Nothing else is sent, and no spectrum or file
ever leaves the browser; if the service cannot be reached, the count stays hidden.

---

## What it does

### ① Raman / spectral mode

| Capability | Detail |
|---|---|
| File formats | Text exports from Ocean Optics, Horiba/LabSpec, Renishaw WiRE, Bruker and WITec; JCAMP-DX; binary Thermo/Galactic SPC; any 2-column text file |
| Despiking | Cosmic-ray removal that only treats narrow, isolated jumps as spikes, so strong sharp bands are preserved; Modified Z-score (interpolation) or Whitaker–Hayes (neighbour mean) repair |
| Baseline correction | Linear (2-point), iterative polynomial (ModPoly), rubber band (lower convex hull), rolling ball, asymmetric least squares (ALS), arPLS, airPLS and SNIP peak clipping, with an optional overlay of the estimated baseline |
| Smoothing | Moving average, Savitzky–Golay, Gaussian, median |
| Normalisation | Max, min–max, area, vector, SNV (standard normal variate), or a chosen reference band (e.g. 1003 cm⁻¹ phenylalanine, 520.7 cm⁻¹ silicon); in XY mode the result can be scaled, e.g. to 0–100 |
| Group statistics | Group averages and grand average with SD or SEM, drawn as capped bars or shaded bands, over the range shared by all spectra |
| Peak detection | Topographic prominence with an adjustable threshold; every band listed in the peak table and matched against a ~35-band Raman reference library (proteins, nucleic acids, lipids, carotenoids, silicon) |
| Identify (library match) | Ranks the closest of 202 reference spectra (141 biomolecules, RamanBiolib) by correlation HQI, derivative HQI or peak matching, with an overlay, and cites the RamanBiolib library and the publication each reference spectrum comes from |
| Shift calibration, regions, derivatives | Constant shift correction measured from a silicon / polystyrene / diamond reference band; excluded regions; Savitzky–Golay 1st and 2nd derivatives |
| Peak fitting | Gaussian, Lorentzian or pseudo-Voigt band deconvolution on a flat or sloping background, with centre, FWHM, height and area ± standard errors; one spectrum or every file with per-group summaries |
| Band ratios and statistics | Band height or area (or a ratio, e.g. 1004/1450) for every spectrum, group mean ± SD/SEM, Welch's t-test or one-way ANOVA |
| PCA | Score plots coloured by group with 95 % confidence ellipses, loading plots, explained variance |
| Difference spectra | Group A − group B with an uncertainty band and the strongest differences listed |
| Cross-file analyser | Clusters peaks across all loaded spectra into common bands and sample-specific bands |
| Editable peak table | Correct positions, retitle assignments, delete rows, and re-plot from the edited table |
| Outlier check | Hotelling T² and Q residuals from PCA, with leave-one-out limits for small sets; flagged spectra can be moved to their own group |
| Clustering | Hierarchical clustering (Ward, average, complete; Euclidean or correlation distance) with a dendrogram, correlation heat map and cluster-vs-group table |
| Unmixing | Mixture composition from known pure-component spectra (non-negative least squares), or unknown components by MCR-ALS |
| Band tracking | Position, height, area or FWHM of one band through a concentration, time or temperature series, with calibration fit, sensitivity, LOD and LOQ |
| SERS enhancement factor | Analytical EF from a SERS and a normal-Raman spectrum, corrected for concentration, laser power and acquisition time |
| Raman / SERS maps | Heat maps of band height, area, ratio, total intensity or PC1 score from mapping files, with substrate uniformity (RSD) and the spectrum of any pixel |
| Own reference library | Add measured standards to a personal library (kept in the browser, exportable) and identify against it together with RamanBiolib |
| Classification | PCA–LDA or PLS-DA with stratified k-fold, leave-one-out or leave-one-sample-out cross-validation (the whole model refitted inside every fold): confusion matrix, accuracy, balanced accuracy, Cohen's κ, per-group sensitivity / specificity / precision / F1, ROC curves with AUC, accuracy vs number of components, permutation test, discriminating bands (LD loading or VIP) with assignments, and predictions for unlabelled spectra |
| 2D correlation (2D-COS) | Synchronous and asynchronous maps of a concentration, time or temperature series (Noda), the bands that change most, and the sequence of their changes by Noda's rules |
| Band libraries | Suggested assignments from a biological-tissue library or a subcellular (organelle) library — Nowakowska *et al.*, *Anal. Chem.* 2025 — or both; the library is cited in every report |

### ② XY plotting and fitting mode

| Capability | Detail |
|---|---|
| Data entry | Paste values, paste columns, or upload `.csv` / `.txt` / `.dat` / `.tsv` or Excel (`.xlsx` / `.xls` / `.ods`) files, with optional Y-error and X-error columns. A multi-column table (one X column, many Y columns, e.g. an Avantes spectrometer export) becomes one dataset per column, all on one plot. Per-measurement files with several quantities (e.g. AvaSoft Sample/Dark/Reference/Reflectance) load with a **Plot quantity** selector |
| Resonance tracking | Finds the dip (or peak) position in every replicate — parabola-vertex, centroid or minimum — with its FWHM, Q factor and depth; averages per group, and plots shift, position, FWHM, Q or depth vs concentration with ± SD/SEM; linear (sensitivity, LOD, LOQ), logarithmic, Langmuir and Hill (K_D) calibration fits |
| Column selection & replicate averaging | Tick which columns to plot; group columns (by hand, every N columns, or by name) and plot each group's mean ± SD or SEM as a shaded band or error bars |
| Axis presets | General, FTIR, UV-Vis, fluorescence/PL, XRD, XPS, I–V, time series/kinetics, thermal analysis and calibration curves. A preset only fills in axis labels; the data are never treated differently |
| Axis limits | X Min / X Max with Y Min / Y Max directly below. Blank means automatic, and one side can be pinned on its own. Any dataset can go on a second Y axis on the right |
| Plot styles | Lines, markers (scatter) or lines + markers with selectable symbol and size, bar, fill-under, per-dataset X/Y offsets for stacked plots, inverted X axis |
| Smoothing | Applied to every dataset at once, with an optional faint overlay of the unsmoothed data |
| Regression models | Linear, polynomial (up to order 10), exponential, power, logarithmic, Gaussian peak, Lorentzian peak, Langmuir and Hill binding isotherms, and any custom equation you type (e.g. `A*exp(-x/t1)+B*exp(-x/t2)+c`) |
| Binding kinetics | 1:1 fits of SPR / LSPR / BLI sensorgrams: k<sub>obs</sub> per concentration, k<sub>a</sub>, k<sub>d</sub>, K<sub>D</sub> with errors, and a steady-state K<sub>D</sub> |
| Fitting engine | Exact weighted least squares for linear-in-parameter models; Levenberg–Marquardt for non-linear models. Points are weighted by 1/σ² when Y-errors are given |
| Fit reporting | Every parameter ± its standard error, plus R², adjusted R², residual sum of squares, reduced χ² (weighted fits), and derived quantities (time constant τ, FWHM, peak area) |
| Cross-file comparison | Finds maxima shared by all uploaded files and those unique to some |

### Figures and export

- Journal presets for figure size and fonts, independent bold control for
  title, labels, ticks and legend, and LaTeX in titles and axis labels.
- Click-to-edit titles, axis labels and legend entries; text, arrow and shape
  annotations that can be selected, restyled, duplicated or deleted one at a
  time with undo; data-pinned peak labels, marker lines and shaded regions;
  data-accurate scale bars; zoomed inset plots.
- High-resolution PNG / JPG / TIFF / SVG export at a chosen DPI.
- Stacked panels (one dataset per panel) and a broken Y axis; multi-panel
  figures with (a), (b), (c) labels from the main and analysis plots.
- One-click reports as PDF or Word: plot, result tables, Methods text and
  references.
- Recipes: named sets of processing and plot settings that can be applied in
  one click, exported and shared.
- Processed data as CSV (exactly what was plotted), fit reports as `.txt` and
  `.csv`, and PDF / `.txt` peak and comparison tables.
- Project files (`.rnsx`) that save and reopen everything — data, settings,
  groups, annotations — and a **Methods text** generator (File menu) that writes the Methods
  paragraph, with references, from the settings in use.

A [**methods guide**](https://rakeshnaik1109-cloud.github.io/RNSpectra_X/guide.html)
(also under **Guide** in the app) explains every step: what it does, the physics
and mathematics behind it, when to use which method, and how to read each result.

The mathematics behind every processing and fitting step is written out in
[`docs/METHODS.md`](docs/METHODS.md), so the pipeline can be described exactly in
a methods section. Step-by-step usage is in
[`docs/USER_MANUAL.md`](docs/USER_MANUAL.md).

---

## New in 3.5

- **Classification with honest validation** (Analysis → *Classification*):
  PCA–LDA and PLS-DA, validated by stratified k-fold, leave-one-out or
  **leave-one-sample-out** cross-validation, so replicate spectra of one sample
  never sit on both sides of a split. Centring, scaling, PCA/PLS and LDA are
  refitted inside every fold. Reports a confusion matrix, accuracy, balanced
  accuracy, Cohen's κ, per-group sensitivity, specificity, precision and F1,
  ROC curves with AUC, accuracy against the number of components, an optional
  label-permutation test, the discriminating bands (LDA loading or PLS VIP)
  matched to the band library, and predictions for spectra in an *Unknown*
  group. Results, CSV and Methods text with references, as for the other
  tools.
- **2D correlation spectroscopy** (Analysis → *2D correlation*): synchronous
  and asynchronous maps of a perturbation series read from the group names,
  the bands that change most, and which band changes first by Noda's rules.
- **Three more baselines:** arPLS (no asymmetry parameter to tune), airPLS and
  SNIP peak clipping, each with its Methods sentence and reference.

## New in 3.4

- **Subcellular band library:** peak assignments can now come from the
  organelle marker bands of *The Raman Map of the Human Cell* (Nowakowska
  *et al.*, Anal. Chem. 2025) — nucleus, nucleoli, ER, mitochondria, lipid
  droplets, cytoplasm — chosen under Peak Detection → Band Library and cited
  automatically in the peak table and reports.
- **🔬 Analysis panel (Raman):** band fitting (Gaussian / Lorentzian /
  pseudo-Voigt, with standard errors and per-group batch summaries), band
  ratios and areas with Welch's t-test or one-way ANOVA, PCA with 95 %
  confidence ellipses and loadings, and difference spectra.
- **Processing:** asymmetric least squares (ALS) baseline; shift calibration
  from a silicon / polystyrene / diamond reference band; excluded regions;
  Savitzky–Golay 1st and 2nd derivatives.
- **Grouping by name** ignores acquisition time stamps, spectrum indices and
  words such as *RamanShift*.
- **XY / sensing:** LOQ and ICH Q2 limits; resonance FWHM, Q factor and depth
  vs concentration; a second Y axis; scaling of normalised data (e.g. 0–100).
- **Annotations:** select, restyle, duplicate or delete one item with undo;
  data-pinned point labels, marker lines, shaded regions, symbols.
- **Project files (.rnsx)** that save and reopen everything, and a **Methods
  text** generator with references.
- **Figure styling:** legend font, size, colour and bold; axis-number font,
  size, colour and bold.
- **Tidier interface:** result tabs under the plot, Export and File menus,
  folded fine-tuning options, a one-row annotation bar and a step guide.

## New in 3.3 — Raman mode corrections

- **Savitzky–Golay smoothing no longer shifts peaks.** It was evaluating each
  local fit at the edge of the window instead of its centre, moving every band
  by about half a window (≈ 5–6 cm⁻¹ with typical settings).
- **Rubber-band baseline fixed.** It was built from the upper instead of the
  lower convex hull, which zeroed the whole spectrum.
- **Polynomial baseline is now iterative (ModPoly)**, so it runs underneath the
  bands instead of cutting through them, and is numerically stable at high
  orders.
- **Despiking keeps genuine bands.** Before, the steep flanks of strong sharp
  bands on clean data were "repaired" away. The two despike methods are now
  genuinely different, and the Repair Window is actually used.
- **Prominence-based peak detection** with a Min Prominence control (previously
  an undocumented fixed 15 %-of-maximum threshold). Label Spacing now only
  thins the plot labels, so close bands such as 1003/1031 cm⁻¹ are no longer
  dropped from the peak table.
- **Expanded band library** with literature positions, nearest-match
  assignment, and "Unassigned" when nothing matches (instead of a generic
  label).
- **Reference-band normalisation**, and area normalisation by a proper integral.
- **Gaussian smoothing** now exposes σ, which was previously fixed at 2 points.
- **Loading:** binary SPC files are now read correctly; JCAMP-DX `(X++(Y..Y))`
  blocks are read in full instead of only the first value per line;
  descending-X files are reordered so averaging works; typed labels and groups
  are kept when more files are added.
- **Other fixes:** clearing X Min or X Max no longer crashes processing;
  averaging no longer extrapolates beyond the range shared by all spectra; the
  peak table's delete and edit buttons stay aligned with the right peaks; peak
  assignments ignore the display X offset; in XY mode, values pasted into extra
  datasets and edited file labels are no longer reset when another one is
  added.

## New in 3.2

- **XY mode is now a general-purpose scientific plotter.** Raman-specific peak
  markers and the peak-coordinate table were removed from it, and the default
  title and axis labels are neutral.
- **Y Min / Y Max sit directly below X Min / X Max**, update the plot as you
  type, and each limit can be set on its own.
- **New axis presets:** XPS, I–V, time series/kinetics, thermal analysis and
  calibration curves. FTIR and XPS presets reverse the X axis, as is
  conventional.
- **More rigorous curve fitting:** Levenberg–Marquardt refinement, 1/σ²
  weighting from error columns, parameter standard errors, reduced χ², and
  derived τ, FWHM and peak area. High-order polynomials are now numerically
  stable on large X values, and peak fits handle downward (absorption) peaks.
- **Bar plot** now draws bars. Before, it only changed the layout setting.
- **Fixes:** inverting X now works together with a manual X range; a trailing
  comma or space in pasted values no longer adds a spurious zero; mismatched X/Y
  lengths are reported instead of silently mis-paired; the Raman **Update
  Markers** and **Compare** actions no longer fail; comparison bands from one
  mode no longer appear on the other mode's plot.

---

## Project layout

```
RNSpectra_X/
├── index.html               Application shell and all control markup
├── css/
│   ├── style.css            Design tokens, components, light + dark themes
│   └── layout.css           Dockable workspace layout engine
├── js/
│   ├── config.js            Homepage link used in the header
│   ├── app.js               Boot
│   ├── core/                state.js · utils.js · advancedLayout.js
│   ├── io/                  parser.js · fileLoader.js · exporter.js
│   ├── processing/          despike.js · baseline.js · smoothing.js
│   ├── plotting/            averaging.js · plotting.js · xyPlot.js · comparison.js
│   ├── analysis/            peaks.js · fitting.js · resonance.js · identify.js · classify.js · cos2d.js · …
│   └── ui/                  sidebar.js · layout.js · theme.js · session.js · workspaceExtras.js
├── data/                    Reference spectral library (RamanBiolib, ODbL) + licence
├── docs/
│   ├── USER_MANUAL.md       How to use each workspace
│   └── METHODS.md           The mathematics behind each processing and fitting step
├── dist/
│   └── rnspectrax-standalone.html   Single-file build of the whole app
├── build-standalone.py      Regenerates the single-file build
└── assets/favicon.svg
```

The single-file build in `dist/` contains the whole application in one HTML
file, so it can be shared as one attachment. Regenerate it with
`python3 build-standalone.py` after changing anything in `css/` or `js/`.

### Linking back to the homepage

`js/config.js` holds the single line that controls the header link:

```js
window.RNSPX_HOME_URL = "https://rakeshnaik1109-cloud.github.io/RakeshNaik/";
```

It points to the RakeshNaik homepage. Change it if the homepage moves; the
app and the homepage are separate GitHub Pages sites.

---

## Reference data

The **Identify** feature uses the open **RamanBiolib** spectral library:

> M. Terán, J. J. Ruiz, P. Loza-Alvarez, D. Masip, D. Merino. *Open Raman
> spectral library for biomolecule identification.* Chemometrics and
> Intelligent Laboratory Systems **264**, 105476 (2025).
> <https://doi.org/10.1016/j.chemolab.2025.105476> ·
> <https://github.com/mteranm/ramanbiolib>

The library data (`data/ramanbiolib.js`, an adapted, re-formatted copy) is
licensed under the **Open Database License (ODbL) v1.0**. See
[`data/README.md`](data/README.md) and [`data/LICENSE-ODbL`](data/LICENSE-ODbL).
That licence covers the data files only, not RNSpectraX itself.

**Peak assignment — band libraries** (Raman mode → Peak Detection → *Band
Library*). The default library is compiled from Movasaghi *et al.* (2007) and
Talari *et al.* (2015). The optional **Human cell organelles** library holds
the characteristic bands of the nucleus and nucleoli, perinuclear area (ER),
mitochondria, lipid droplets and cytoplasm from Table 1 of:

> A. M. Nowakowska, A. Pieczara, W. Korona, A. Borek-Dorosz, A. Adamczyk,
> P. Dawiec, P. Leszczenko, J. Orleanska, E. Machalska, B. Orzechowska,
> S. Orzechowska, K. Brzozowski, W. Krynicka, K. Majzner, K. Malek,
> M. Baranska. *The Raman Map of the Human Cell.* Analytical Chemistry **97**,
> 16374–16382 (2025). <https://doi.org/10.1021/acs.analchem.5c02035>

That article is published under the Creative Commons Attribution 4.0 licence
(CC BY 4.0). Band positions and assignments are taken from its Table 1, with
the wording condensed; the paper's own literature references for each band are
listed there. The selected library's citation is shown under the peak table and
written into every peak report.

---

## Built with

HTML5 · CSS3 (custom flex/grid dock engine) · modular vanilla ES6 ·
[Plotly.js](https://plotly.com/javascript/) 2.35.2 (MIT) for rendering ·
[jsPDF](https://github.com/parallax/jsPDF) 2.5.1 (MIT) for PDF export ·
[MathJax](https://www.mathjax.org) 2.7.9 (Apache 2.0) for LaTeX in plot labels ·
[KaTeX](https://katex.org) 0.16.9 (MIT) for typeset equations ·
[SheetJS CE](https://sheetjs.com) 0.18.5 (Apache 2.0) for Excel / OpenDocument import ·
[RamanBiolib](https://github.com/mteranm/ramanbiolib) reference spectra (ODbL 1.0).
Licences and copyright notices: [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

There is no framework and no bundler, so a reviewer or collaborator can read the
source of any calculation directly.

---

## Companion: RNBeamX

[RNBeamX](https://rakeshnaik1109-cloud.github.io/RNBeamX/) is the optical
setup designer from the same authors: it draws publication-ready experiment
figures with the beams traced for real. In RNSpectraX, open **Export ▾** and
press **→ RNBeamX** to send the plot on screen across; it becomes panel b next
to your setup. ([source](https://github.com/rakeshnaik1109-cloud/RNBeamX))

## Citing RNSpectraX

If RNSpectraX contributes to published work, please cite it. A
[`CITATION.cff`](CITATION.cff) file is included, so GitHub shows a
"Cite this repository" box with ready-made BibTeX and APA entries.

> Naik, R., & Srivastava, S. K. (2026). *RNSpectraX (Spectral Plotter and
> Analytics Suite)* (Version 3.4) [Computer software]. Zenodo.
> https://doi.org/10.5281/zenodo.23593680

```bibtex
@software{naik_rnspectrax_2026,
  author  = {Naik, Rakesh and Srivastava, Sachin Kumar},
  title   = {{RNSpectraX (Spectral Plotter and Analytics Suite)}},
  version = {3.4},
  year    = {2026},
  publisher = {Zenodo},
  doi     = {10.5281/zenodo.23593680},
  url     = {https://doi.org/10.5281/zenodo.23593680}
}
```

---

## Feedback and help

Suggestions, bug reports, feature requests or help with an analysis:
[rakesh_n@cpqct.iitr.ac.in](mailto:rakesh_n@cpqct.iitr.ac.in?subject=RNSpectraX%20feedback).

## Licence

Proprietary. Copying, modification, redistribution or commercial use in any
medium requires the written consent of the authors. See [`LICENSE`](LICENSE).
Third-party components keep their own licences; see
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md). For permission to copy,
redistribute or use RNSpectraX commercially, write to
[rakesh_n@cpqct.iitr.ac.in](mailto:rakesh_n@cpqct.iitr.ac.in?subject=RNSpectraX%20licence).
