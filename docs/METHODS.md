# Methods

What each processing step actually computes, so a result from RNSpectraX can be
described precisely in a manuscript.

> **Cite the software as:** Naik, R., & Srivastava, S. K. (2026). *RNSpectraX (Spectral Plotter and Analytics Suite)* (Version 3.4) [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.23593680

Throughout, a spectrum is a pair of vectors $(x_i, y_i)$ for $i = 1 \dots N$,
with $x$ in cm⁻¹ (Raman shift), nm (wavelength) or degrees (2θ), and $y$ in
counts or arbitrary intensity units.

---

## 1. Despiking (cosmic-ray removal)

A cosmic ray striking the CCD produces a narrow, high-amplitude spike that is
uncorrelated with any vibrational mode. Spikes are found on the **first
difference** of the signal, $\nabla y_i = y_{i+1} - y_i$, with a robust
(modified) Z-score:

$$
Z_i = \frac{0.6745\,\bigl(\nabla y_i - \tilde{\nabla y}\bigr)}{\mathrm{MAD}},
\qquad
\mathrm{MAD} = \operatorname{median}\bigl(\,\lvert \nabla y_i - \tilde{\nabla y}\rvert\,\bigr)
$$

The median and MAD are used because ordinary means and standard deviations are
themselves distorted by the outliers they are meant to find; the constant 0.6745
makes the MAD a consistent estimator of $\sigma$ for normally distributed noise.

At high signal-to-noise ratio the flanks of a strong, sharp band also produce
outlying differences, so an outlier alone is not taken as a spike. A run of
points $a+1 \dots b$ is flagged only when

1. the jump into it is an outlier, $\lvert Z_a \rvert$ above the threshold;
2. within at most three points the signal returns to about the level before the
   jump, $\lvert y_{b+1} - y_a \rvert < \tfrac12 \lvert \nabla y_a \rvert$; and
3. the steps just outside the run are small compared with that jump,
   $\lvert \nabla y_{a-1} \rvert,\ \lvert \nabla y_{b+1} \rvert < \tfrac12 \lvert \nabla y_a \rvert$.

A spike rises out of locally smooth signal in a single step and drops back just
as abruptly; a genuine band rises over several comparable steps and stays up
for a band-width. Downward spikes (dead pixels) are treated the same way. A
band only one or two pixels wide cannot be distinguished from a spike in a
single spectrum. If your instrument undersamples that severely, leave
despiking off, or compare repeat acquisitions instead.

**Repair.**

- *Modified Z-score:* each flagged point is replaced by linear interpolation
  between the nearest unflagged neighbours.
- *Whitaker–Hayes:* each flagged point is replaced by the mean of the unflagged
  points within $\pm w$ samples (the Repair Window), following Whitaker & Hayes
  (2018). Flagged points are excluded, so a cluster of spikes cannot repair
  itself.

**Choosing a threshold.** Start at 6. Lower it if visible spikes survive; raise
it if anything else is being changed. Compare a corrected spectrum to the raw
trace (Show Original) before committing.

---

## 2. Baseline correction

Fluorescence background, substrate scattering and detector offset add a slowly
varying $b(x)$ to the true signal. Each method estimates $b$ and returns
$y_i - b(x_i)$.

### Linear (two-point)

$b$ is the straight line through the signal at the two anchor wavenumbers you
specify. Fast, transparent, and adequate over a narrow window.

### Polynomial (iterative, ModPoly)

A single least-squares polynomial passes *through* the Raman bands, so the
corrected spectrum dips below zero beside every band and band heights are
underestimated. RNSpectraX instead uses the modified polynomial method of
Lieber & Mahadevan-Jansen (2003):

$$
b^{(0)} = \operatorname{fit}_p(y), \qquad
y^{(k+1)}_i = \min\!\bigl(y^{(k)}_i,\ b^{(k)}(x_i)\bigr), \qquad
b^{(k+1)} = \operatorname{fit}_p\bigl(y^{(k+1)}\bigr)
$$

where $\operatorname{fit}_p$ is a least-squares polynomial of degree $p$. At each
iteration the signal is clipped to the current baseline wherever it rises above
it, so the bands progressively stop pulling the fit upward. Iteration stops when
the baseline changes by less than 0.1 % (relative RMS), or after 100 passes.
Before fitting, $x$ is centred and scaled to $[-1, 1]$; raw wavenumbers raised to
high powers would make the normal equations numerically singular.

Low orders (2–4) capture broad fluorescence. High orders start following broad
bands. If the corrected band heights change sharply as you increase the order,
the order is too high.

### Rubber band

The convex hull of the spectrum from below, evaluated as a piecewise-linear
function. Geometrically it is the curve a rubber band would take if stretched
under the spectrum: it touches the signal only at hull vertices and never rises
above it, so the corrected spectrum is non-negative by construction. No
parameters, which makes it a good neutral default.

### Rolling ball

A structuring element of half-width $r$ (in sample points) is rolled along the
underside of the spectrum, implemented as a grey-scale morphological opening:
a running minimum over $\pm r$ points (erosion) followed by a running maximum
over $\pm r$ points (dilation), with a flat element. Set $r$ larger than the
widest genuine band and smaller than the scale of the background curvature.

### Asymmetric least squares (ALS)

Following Eilers & Boelens (2005), the baseline $z$ minimises

$$\sum_i w_i (y_i - z_i)^2 + \lambda \sum_i (\Delta^2 z_i)^2,$$

where $\Delta^2$ is the second difference. Points above the current baseline
get weight $p$ and points below it $1-p$; with $p \ll 1$ the baseline is pushed
under the bands. The weights are updated and the system re-solved until they
stop changing (at most 15 passes). $W + \lambda D^\top D$ is pentadiagonal, so
each pass is an $O(n)$ banded Cholesky solve. λ is entered as $\log_{10}\lambda$
(typically 4–7, default 5); $p$ is typically 0.001–0.05 (default 0.01). λ is
per sample point, so a spectrum with a finer point spacing needs a larger λ
for the same stiffness.

### arPLS

Asymmetrically reweighted penalized least squares (Baek *et al.*, 2015)
minimises the same expression as ALS. After each solve, with residuals
$d_i = y_i - z_i$ and $m$, $s$ the mean and standard deviation of the negative
residuals,

$$w_i = \left[1 + \exp\!\big(2\,(d_i - (2s - m))/s\big)\right]^{-1}.$$

Iteration stops when $\lVert w^{(t+1)} - w^{(t)}\rVert / \lVert w^{(t)}\rVert < 10^{-3}$
(at most 50 passes). Only λ is set (same $\log_{10}$ field as ALS).

### airPLS

Adaptive iteratively reweighted penalized least squares (Zhang *et al.*, 2010)
with a second-difference penalty: at iteration $t$, $w_i = 0$ where
$d_i \ge 0$ and $w_i = \exp\!\big(t\,|d_i| / \sum_{d_k<0}|d_k|\big)$ where
$d_i < 0$; the two end points keep $\exp(t\,|\max d^-| / \sum|d^-|)$. Stops when
$\sum_{d_k<0}|d_k| < 10^{-3}\sum|y|$ (at most 30 passes).

### SNIP

Statistics-sensitive non-linear iterative peak clipping (Ryan *et al.*, 1988)
with a decreasing clipping window (Morháč *et al.*, 1997). With
$v = \ln(\ln(\sqrt{y - y_0 + 1} + 1) + 1)$ ($y_0 = \min(0, \min y)$), for
$p = m, m-1, \dots, 1$:
$v_i \leftarrow \min\{v_i,\ (v_{i-p} + v_{i+p})/2\}$, then the transform is
inverted. $m$ (points) should be about the full width of the widest band.

---

## 3. Smoothing

All four filters trade noise variance against band distortion. The signal-to-noise
gain is roughly $\sqrt{m}$ for a window of $m$ points, while a band narrower than
the window is broadened and flattened. **Keep the window well below the FWHM of
your narrowest band.**

| Filter | Computation | Behaviour |
|---|---|---|
| Moving average | Mean of $m$ neighbours | Strongest noise reduction, worst peak distortion |
| Savitzky–Golay | Local least-squares polynomial of order $p$ over $m$ points, evaluated at the centre point (the window is truncated, not shifted, at the ends) | Preserves peak position, height and width far better; the standard choice for spectroscopy |
| Gaussian | Convolution with $\exp(-k^2/2\sigma^2)$, $\sigma$ in points, kernel truncated at $\pm 3\sigma$ | Smooth response, no ringing |
| Median | Median of $m$ neighbours | Non-linear; removes residual impulses without blurring edges |

Savitzky–Golay is a convolution with fixed coefficients, so it costs the same as
a moving average and is almost always the better choice.

---

## 4. Normalisation

Applied after baseline correction and smoothing, so it acts on the signal rather
than the background. It makes relative band intensities comparable across
samples whose absolute intensities differ (laser power drift, focus, integration
time).

| Method | Each spectrum is divided by |
|---|---|
| Max | its largest value |
| Min–Max | rescaled so its minimum is 0 and its maximum is 1 |
| Area | $\int \lvert y \rvert\,dx$, by the trapezoidal rule over its own $x$ values |
| Vector | its Euclidean norm $\sqrt{\sum y_i^2}$ |
| SNV (standard normal variate) | its own standard deviation after subtracting its own mean: $(y_i - \bar y)/s_y$, with $s_y$ the sample SD ($N-1$). Removes multiplicative scaling and offset differences between spectra (Barnes et al., 1989) |
| Reference band | its maximum within $\pm\Delta$ of a chosen band position, e.g. 1003 cm⁻¹ (phenylalanine), 1450 cm⁻¹ (CH₂) or 520.7 cm⁻¹ (silicon). Spectra with no positive signal there are left unscaled |

In XY mode the normalised curve can then be multiplied by a constant
(**Scale normalized Y to**), e.g. 100 to report Max or Min–Max as a percentage.

---

## 5. Group statistics

Spectra are averaged on the $x$ grid of the first spectrum in the group, with
every other spectrum linearly interpolated onto it. Only the range covered by
**all** spectra in the group is used, since outside it interpolation would only
repeat end values. Files whose $x$ axis is stored in descending order are put in
ascending order on loading. At each point:

$$
\bar{y} = \frac{1}{n}\sum_{j=1}^{n} y_j,
\qquad
s = \sqrt{\frac{1}{n-1}\sum_{j=1}^{n}\left(y_j - \bar{y}\right)^2},
\qquad
\mathrm{SEM} = \frac{s}{\sqrt{n}}
$$

**Which to plot.** SD describes how much individual spectra scatter — use it to
show sample heterogeneity. SEM describes how precisely the mean is known — use it
when comparing group means. SEM shrinks as you add replicates; SD does not.
State which one the shaded band represents in every figure caption.

---

## 6. Peak detection

Every local maximum (a flat top counts once, at its centre) is a candidate. Each
candidate's **topographic prominence** is computed: from the peak, walk left and
right until the signal rises above the peak or the spectrum ends; the prominence
is the peak height minus the higher of the two minima found on those walks.
A candidate is kept when its prominence is at least the **Min Prominence**
setting, expressed as a percentage of the spectrum's intensity range
(default 5 %).

Prominence is what distinguishes a real band from noise or a ripple riding on a
shoulder, and unlike an absolute height threshold it does not depend on the
baseline level or on display offsets. Raise the setting to ignore noise; lower
it to catch weak bands.

Every detected peak is listed in the peak table and marked on the plot. **Label
Spacing** and **Max Labels** only thin out the text labels so they do not
overlap; they never remove peaks from the table.

### Band assignments

Each peak is matched against a reference library of about 35 Raman bands
commonly reported for biological samples and SERS (e.g. phenylalanine
1003 cm⁻¹, tyrosine Fermi doublet 830/853 cm⁻¹, Amide III 1230–1285 cm⁻¹,
CH₂ deformation 1450 cm⁻¹, Amide I α-helix 1655 cm⁻¹ and β-sheet 1670 cm⁻¹,
lipid C=O ester 1740 cm⁻¹, CH stretches 2850–2935 cm⁻¹, and the silicon
phonon at 520.7 cm⁻¹, which often comes from the substrate or a calibration
wafer). Each library entry has its own matching half-width; a peak takes the
entry whose centre is nearest, provided it falls inside that half-width, and is
otherwise reported as *Unassigned*. Positions follow Movasaghi *et al.* (2007)
and Talari *et al.* (2015).

A second, optional library (**Band Library → Human cell organelles**) holds the
22 band positions of Table 1 in Nowakowska *et al.* (2025), *The Raman Map of
the Human Cell* — marker bands of the nucleus and nucleoli, the ER-rich
perinuclear area, mitochondria (cytochrome bands at 605, 753, 1131, 1307 and
1584 cm⁻¹ under 532 nm excitation), lipid droplets and the cytoplasm of human
aortic endothelial cells. Where the paper lists several assignments for one
position they are combined, and the assignment column names the organelle(s).
Positions closer than ~10 cm⁻¹ (1088/1095, 1340/1342, 1580/1584) are kept as
separate entries with narrow windows, so a peak takes the nearest one.
**Both** searches the two libraries together and tags organelle-library
matches. The selected library's citation is printed under the peak table and in
the .txt / PDF peak reports. The article is CC BY 4.0.

**Assignments are suggestions, not identifications.** Band positions shift with
environment, protonation state and substrate coupling. Confirm against reference
spectra before reporting. Every assignment can be edited in the peak table.

---

## 6a. Reference-library identification

The query is the processed spectrum (§1–4). It is linearly interpolated onto
the library grid (450–1800 cm⁻¹, 1 cm⁻¹) over the range it shares with the
library (at least 200 cm⁻¹ is required). By default a rubber-band baseline
(§2) is removed from it again, because the reference spectra are
baseline-free. Query and every reference are then min–max normalised over
that common range.

* **Correlation HQI** $= 100\,\max(r,0)^2$, with $r$ the Pearson correlation
  coefficient of query and reference.
* **Derivative HQI** — the same on first derivatives computed with the
  five-point stencil $y'_i = (-y_{i+2} + 8y_{i+1} - 8y_{i-1} + y_{i-2})/12$.
  Differentiation suppresses slowly varying background and emphasises band
  position and shape.
* **Peak match** — bands of the query are detected as in §6. Each is paired
  with the nearest unused reference band within $\pm\delta$, and the score is
  $100\,m/(N_q + N_r - m)$, with $m$ the number of pairs and $N_q$, $N_r$ the
  numbers of query and reference bands in the common range (intersection over
  union).

Reference spectra: **RamanBiolib** — M. Terán, J. J. Ruiz, P. Loza-Alvarez,
D. Masip, D. Merino, *Open Raman spectral library for biomolecule
identification*, Chemometr. Intell. Lab. Syst. 264, 105476 (2025),
doi:10.1016/j.chemolab.2025.105476; Open Database License v1.0. Every
reference spectrum in it is digitised from a published figure, and that
publication is cited with each match.

---

## 7. Cross-file comparison

Peaks from every loaded spectrum are pooled and clustered along the $x$ axis
with a tolerance window. A cluster containing a peak from every spectrum is
reported as a **common band**; a cluster confined to a subset is reported as
**distinct**, with the contributing traces listed. This is the operation you
want when asking "what is present in the treated sample that is absent in the
control".

---

## 8. Curve fitting

All models minimise the (optionally weighted) sum of squared residuals

$$
\chi^2 = \sum_{i=1}^{N} w_i \bigl( y_i - f(x_i;\,\boldsymbol\theta) \bigr)^2,
\qquad
w_i = \begin{cases} 1/\sigma_i^2 & \text{if a Y-error column is supplied} \\ 1 & \text{otherwise.} \end{cases}
$$

| Model | Function | Solver |
|---|---|---|
| Linear | $y = a x + b$ | Exact weighted least squares |
| Polynomial (order $p$) | $y = \sum_{k=0}^{p} a_k x^k$ | Exact weighted least squares |
| Exponential | $y = A\,e^{b x} + c$ | Levenberg–Marquardt |
| Power | $y = a\,x^{b}$ | Levenberg–Marquardt ($x > 0$) |
| Logarithmic | $y = a \ln x + b$ | Exact weighted least squares ($x > 0$) |
| Gaussian | $y = y_0 + A \exp\!\left(-\dfrac{(x-x_0)^2}{2\sigma^2}\right)$ | Levenberg–Marquardt |
| Lorentzian | $y = y_0 + \dfrac{A\,\gamma^2}{(x-x_0)^2 + \gamma^2}$ | Levenberg–Marquardt |

**Linear-in-parameters models** are solved in one step. Before solving, $x$ is
centred and scaled to $t = (x - \bar{x})/s$ so that high polynomial orders on
large abscissae (e.g. wavenumbers near 2000) stay numerically well conditioned;
the coefficients and their covariance are then transformed back to plain powers
of $x$.

**Non-linear models** are refined by Levenberg–Marquardt from a data-driven
starting point: a log-linearisation for the exponential and power laws, and the
height, position and half-width of the dominant feature for the peak models.
Peaks may point up (emission, diffraction) or down (absorption dips). The
exponential is tried with its asymptote both below and above the data, so decays,
growths and charging curves ($y = c - A' e^{-x/\tau}$) are all handled, and the
better of the two solutions is kept. Because the final fit is made on the
original data rather than on a transformed copy, residuals are weighted
correctly.

Choose a peak model by physics, not by R². A Lorentzian is the natural lineshape
for a homogeneously broadened transition (lifetime broadening); a Gaussian arises
from inhomogeneous broadening across an ensemble of environments. Real bands are
often between the two: a Lorentzian will usually fit the tails better while a
Gaussian fits the core.

### Uncertainties and quality metrics

Parameter standard errors are the square roots of the diagonal of

$$
\mathbf{C} = \bigl(\mathbf{J}^{\mathsf T}\mathbf{W}\mathbf{J}\bigr)^{-1}\,\chi^2_\nu,
\qquad
\chi^2_\nu = \frac{\chi^2}{N - k},
$$

where $\mathbf{J}$ is the Jacobian of the model with respect to the $k$ parameters
at the optimum. Scaling by $\chi^2_\nu$ means the errors reflect the observed
scatter about the fit, which is the default convention of most analysis
packages. Derived quantities are propagated through $\mathbf{C}$ (delta method):
the time constant $\tau = 1/|b|$ for exponentials, and the FWHM
($2\sqrt{2\ln 2}\,\sigma$ or $2\gamma$) and integrated area
($\sqrt{2\pi}A\sigma$ or $\pi A\gamma$) for peaks.

$$
R^2 = 1 - \frac{\sum (y_i - \hat{y}_i)^2}{\sum (y_i - \bar{y})^2},
\qquad
\bar{R}^2 = 1 - (1 - R^2)\,\frac{N - 1}{N - k},
\qquad
\mathrm{RSS} = \sum_i (y_i - \hat{y}_i)^2
$$

When the fit is weighted, the reduced $\chi^2_\nu$ is also reported: a value near
1 means the model describes the data to within the stated errors; much larger
than 1 means the model is missing something or the errors are underestimated;
much smaller than 1 suggests the errors are overestimated. (It is hidden when Y
is normalised, because the errors are then no longer in the units of Y.)

$R^2$ rises whenever a parameter is added, so it cannot be used to choose between
models of different complexity — inspect the residuals for structure instead. A
good fit leaves residuals that look like noise; a poor one leaves a pattern.

---

## 9. Resonance tracking (XY mode)

For each spectrum, after smoothing and normalisation, the resonance is located
inside a user-defined window $[\lambda_a, \lambda_b]$:

* **Parabola fit.** Let $i^\*$ be the index of the extreme point. A parabola
  $y = c_0 + c_1(\lambda-\lambda_{i^\*}) + c_2(\lambda-\lambda_{i^\*})^2$ is fitted
  by least squares to the points with $|\lambda - \lambda_{i^\*}| \le h$, and the
  resonance is its vertex $\lambda_{\mathrm{res}} = \lambda_{i^\*} - c_1/(2c_2)$.
  If the parabola opens the wrong way or its vertex leaves the fitted range,
  the extreme point is used.
* **Centroid.** With depth $d = y_{\max} - y_{\min}$ inside the window, the
  contiguous region around the minimum with $y \le y_{\min} + d/2$ is taken and
  $\lambda_{\mathrm{res}} = \sum w_i\lambda_i / \sum w_i$, with
  $w_i = (y_{\min} + d/2) - y_i$.
* **Lowest point.** $\lambda_{\mathrm{res}} = \lambda_{i^\*}$.

Peaks are handled by applying the same rules to $-y$.

The position is found in **every replicate** and the replicates of a group are
then summarised by mean, SD and SEM. This is preferred over locating the
resonance of the averaged spectrum, because the replicate scatter of the
position is exactly what the error bar should describe.

The shift from a reference (blank) group is
$\Delta\lambda = \bar\lambda - \bar\lambda_{\mathrm{ref}}$, with
$\sigma_{\Delta} = \sqrt{\sigma^2 + \sigma_{\mathrm{ref}}^2}$ for every group other
than the reference.

Calibration models (weighted by $1/\sigma^2$, solved as in §8):

$$
\text{Langmuir: } \Delta\lambda = y_0 + \frac{A\,C}{K + C},
\qquad
\text{Hill: } \Delta\lambda = y_0 + \frac{A\,C^{\,n}}{K^{\,n} + C^{\,n}}
$$

$K$ is the concentration at half saturation (an apparent dissociation constant
when the surface response follows a 1:1 isotherm) and $A$ the response at
saturation. For a **linear** calibration the sensitivity is the slope $S$, and
the limit of detection is

$$
\mathrm{LOD} = \frac{3\,\sigma_{\mathrm{blank}}}{|S|},
$$

with $\sigma_{\mathrm{blank}}$ the SD of the blank group's replicate positions.
The LOD needs at least two blank replicates; more are better.

---

## 10. Shift calibration, excluded regions and derivatives

The shift correction $\delta$ is added to every abscissa before processing,
$\tilde\nu' = \tilde\nu + \delta$. Measured from a reference spectrum, the
band maximum within $\pm w$ of the literature position $\tilde\nu_{\mathrm{ref}}$
is refined by a parabola through the seven points around it, and
$\delta = \tilde\nu_{\mathrm{ref}} - \tilde\nu_{\mathrm{measured}}$.

Points inside excluded ranges are removed before despiking.

Derivatives use a Savitzky–Golay filter evaluated in the true abscissa offsets
$t_j = x_j - x_i$, so the result is in intensity per cm⁻¹ even for uneven
spacing: a local least-squares polynomial $\sum_k c_k t^k$ over the window
gives $dy/dx = c_1$ and $d^2y/dx^2 = 2c_2$.

## 11. Band fitting (deconvolution)

A region is modelled as
$y(x) = \sum_k A_k\,f(x; c_k, w_k) + b_0 + b_1 (x - \bar x)$ with
Gaussian $f = \exp[-4\ln 2\,(x-c)^2/w^2]$, Lorentzian
$f = 1/[1 + 4(x-c)^2/w^2]$ or pseudo-Voigt
$f = \eta L + (1-\eta) G$ ($w$ = FWHM, $0 \le \eta \le 1$ through a logistic
transform). Parameters are found by Levenberg–Marquardt. Start positions are
typed or taken from the deepest minima of the second derivative; start
heights from the data above a straight line through the region ends; start
widths from the half-height crossing. Standard errors come from
$(J^\top J)^{-1} s^2$ with $s^2 = \mathrm{RSS}/(n-p)$. Areas are
$1.0645\,A w$ (Gaussian), $\tfrac{\pi}{2} A w$ (Lorentzian) and their
η-weighted mean (pseudo-Voigt); their errors are propagated through the full
covariance matrix of $(A, w, \eta)$.

## 12. Band ratios and group tests

A band height is the maximum inside the band window, and its area the
trapezoidal integral; with *local baseline*, a straight line joining the
window ends is subtracted first. Two groups are compared by Welch's t-test,
$t = (\bar a - \bar b)/\sqrt{s_a^2/n_a + s_b^2/n_b}$ with the
Welch–Satterthwaite degrees of freedom; three or more by one-way ANOVA,
$F = [\mathrm{SS_B}/(k-1)]/[\mathrm{SS_W}/(N-k)]$. p-values come from the
regularised incomplete beta function. Pairwise tests after an ANOVA are not
corrected for multiple comparisons.

## 13. Principal component analysis

The $n$ spectra are interpolated onto the first spectrum's points, mean-centred
(optionally divided by the standard deviation at every point), and the $n\times n$
matrix $ZZ^\top$ is diagonalised by Jacobi rotations. With eigenvalues
$\lambda_k$ and unit eigenvectors $u_k$, the scores are $\sqrt{\lambda_k}\,u_k$,
the loadings $Z^\top u_k/\sqrt{\lambda_k}$, and the explained variance
$\lambda_k/\sum\lambda$. The 95 % ellipse of a group is
$\{z : (z-\bar z)^\top S^{-1}(z-\bar z) \le \chi^2_{2,0.95} = 5.991\}$ for its
score covariance $S$.

## 14. Difference spectra

$\Delta(x) = \bar y_A(x) - \bar y_B(x)$, with B linearly interpolated onto A's
points, and uncertainty $\sqrt{e_A^2 + e_B^2}$ with $e$ the SD or SEM of each
mean.

## 15. Resonance line shape, LOQ

For each replicate the depth is $D = |\bar y_{\mathrm{edge}} - y_{\mathrm{res}}|$,
with $\bar y_{\mathrm{edge}}$ the mean of the outer 5 % of the search window at
each end; the FWHM is the distance between the two half-depth crossings
(linearly interpolated), and $Q = \lambda_{\mathrm{res}}/\mathrm{FWHM}$.
$\mathrm{LOQ} = 10\,\sigma_{\mathrm{blank}}/|S|$. From the calibration
itself (ICH Q2), $\mathrm{LOD} = 3.3\,s_{y/x}/|S|$ and
$\mathrm{LOQ} = 10\,s_{y/x}/|S|$ with $s_{y/x} = \sqrt{\mathrm{RSS}/(n-2)}$.

## 16. Outlier diagnostics (Hotelling T², Q)

With a PCA model of $A$ components (scores $t_{ia}$, eigenvalues $\lambda_a$ of
the mean-centred data, $n$ spectra):
$T^2_i = \sum_a t_{ia}^2 / s_a^2$ with $s_a^2 = \lambda_a/(n-1)$, and
$Q_i = \lVert x_i - \hat x_i \rVert^2$, the squared residual after
reconstruction from $A$ components. Limits:
$T^2_\mathrm{lim} = \frac{A(n-1)}{n-A} F_{A,n-A;\alpha}$ and the
Jackson–Mudholkar limit
$Q_\mathrm{lim} = \theta_1\left[\frac{z_\alpha\sqrt{2\theta_2 h_0^2}}{\theta_1} + 1 + \frac{\theta_2 h_0(h_0-1)}{\theta_1^2}\right]^{1/h_0}$,
$\theta_j = \sum_{a>A}\lambda_a^{\,j}$ (with $\lambda$ the covariance
eigenvalues), $h_0 = 1 - 2\theta_1\theta_3/(3\theta_2^2)$. For $n \le 60$
each spectrum is projected onto a model built from the other $m = n-1$ spectra
(leave-one-out), with $T^2_\mathrm{lim} = \frac{A(m^2-1)}{m(m-A)}F_{A,m-A;\alpha}$
and $Q_\mathrm{lim}$ the median of the leave-one-out limits.

## 17. Hierarchical clustering

Distances: Euclidean $d_{ij} = \lVert x_i - x_j \rVert$, or correlation
$d_{ij} = 1 - r_{ij}$. Agglomeration by the Lance–Williams update; Ward's
method merges the pair with the smallest increase in within-cluster sum of
squares (on squared Euclidean distances, merge heights reported as
$\sqrt{\cdot}$), average linkage uses the mean and complete linkage the largest
member distance. The tree is cut into $k$ clusters at the $k-1$ highest merges.

## 18. Unmixing

**NNLS.** $\min_c \lVert y - Sc \rVert^2$ subject to $c \ge 0$, by the
Lawson–Hanson active-set algorithm; with *offset*, two extra columns (+1, −1)
allow a constant of either sign. Shares are $c_j/\sum_k c_k$; fit quality is
$R^2 = 1 - \mathrm{RSS}/\sum (y - \bar y)^2$.

**MCR-ALS.** $X \approx C S^\top$ with $C, S \ge 0$. Initial $S$ from $k$
mutually dissimilar rows (the strongest spectrum first, then each time the
spectrum with the smallest maximum $|\cos|$ to those already chosen); then
alternately $C \leftarrow \mathrm{NNLS}(S, X)$ and
$S \leftarrow \mathrm{NNLS}(C, X^\top)$, each row of $S$ scaled to a maximum
of 1, until the lack of fit
$\mathrm{LOF} = 100\sqrt{\sum (X - CS^\top)^2 / \sum X^2}$ % changes by less
than $10^{-6}$ or after 200 iterations.

## 19. Band tracking

In the window $[x_a, x_b]$: height $h = \max y$; area by the trapezoid rule;
position from the vertex of a least-squares parabola through the points
within ± the half-width of the maximum (set automatically unless given); FWHM
between the two half-height crossings, linearly interpolated. Group means ±
SD/SEM are fitted against the series value with the models of §8; LOD/LOQ as
in §9 and §15.

## 20. SERS enhancement factor

$\mathrm{EF} = \dfrac{I_\mathrm{SERS}/(c_\mathrm{SERS}P_\mathrm{SERS}t_\mathrm{SERS})}{I_\mathrm{RS}/(c_\mathrm{RS}P_\mathrm{RS}t_\mathrm{RS})}$
(analytical EF; Le Ru *et al.*, 2007), with $I$ the band height or area of
the processed spectrum (group mean when a group is chosen) and
$\sigma_\mathrm{EF}/\mathrm{EF} = \sqrt{(\sigma_S/I_S)^2 + (\sigma_R/I_R)^2}$.

## 21. Raman maps

Each pixel spectrum is processed with the current pipeline; the pixel value is
the band height, area, ratio, total (trapezoid) intensity, or the score on the
first principal component of the mean-centred pixel spectra. Uniformity:
$\mathrm{RSD} = 100\,\sigma/\bar v$ % over all pixels.

## 22. Binding kinetics (1:1 model)

Association ($t_0 \le t < t_1$):
$R(t) = R_0 + R_\mathrm{eq}\left[1 - e^{-k_\mathrm{obs}(t-t_0)}\right]$;
dissociation ($t_1 \le t \le t_2$):
$R(t) = R_\infty + (R_1 - R_\infty)\,e^{-k_d(t-t_1)}$, with
$R_\infty = R_0$ when the response returns to the starting level. Each phase
is fitted by Levenberg–Marquardt. $k_a$ is the slope of a weighted linear fit
of $k_\mathrm{obs} = k_a C + k_d$ (C in M); $k_d$ is the mean ± SD of the
dissociation fits; $K_D = k_d/k_a$ with
$\sigma_{K_D}/K_D = \sqrt{(\sigma_{k_d}/k_d)^2 + (\sigma_{k_a}/k_a)^2}$.
Steady state: $R_\mathrm{eq} = R_\mathrm{max}C/(K_D + C)$.

## 23. Classification (PCA–LDA, PLS-DA)

Spectra are interpolated onto the first spectrum's points in the chosen
region. Spectra in the group named under *Predict group* are excluded from
training. **Validation:** stratified k-fold (members of each group shuffled
with a seeded mulberry32 generator and dealt round the folds), leave-one-out,
or leave-one-sample-out (sample = file label without a trailing replicate
index after `_ - . #` or a space, or in parentheses). In every fold the column
means (and SDs, when autoscaling), the PCA or PLS model and the LDA are fitted
on the training rows only and applied to the held-out rows.

**PCA–LDA.** PCA via the eigenvectors of the $n\times n$ Gram matrix of the
centred training spectra; the first $A$ scores
($A \le n_\mathrm{train} - C$) feed a linear discriminant with pooled
within-group covariance $S = \sum_c\sum_{i\in c}(t_i-\mu_c)(t_i-\mu_c)^\top/(n-C)$
(plus $10^{-9}\,\mathrm{tr}(S)/A$ on the diagonal) and equal priors:
$\delta_c(t) = t^\top S^{-1}\mu_c - \tfrac12\mu_c^\top S^{-1}\mu_c$,
posterior $= \mathrm{softmax}(\delta)$. Discriminant directions are the
eigenvectors of $S^{-1}B$ (between-group scatter $B$), computed via the
Cholesky factor of $S$; the LD loading spectrum is
$\sum_a w_a\,\mathbf{p}_a$ over the PCA loadings $\mathbf{p}_a$.

**PLS-DA.** NIPALS PLS2 of the centred (or autoscaled) spectra on centred
one-hot indicators; $B_A = W_A(P_A^\top W_A)^{-1}Q_A^\top$; class = argmax of
$\hat y = \bar y + z^\top B_A$. VIP:
$\mathrm{VIP}_j = \sqrt{p\sum_a \mathrm{SSY}_a w_{ja}^2 / \sum_a \mathrm{SSY}_a}$
with $\mathrm{SSY}_a = (t_a^\top t_a)(q_a^\top q_a)$ (Wold *et al.*, 2001).

**Metrics** from the pooled cross-validated predictions: accuracy, balanced
accuracy (mean per-group sensitivity), Cohen's $\kappa$, per-group
sensitivity, specificity, precision and F1 (one-vs-rest), and ROC curves from
the cross-validated posterior (PCA–LDA) or predicted indicator (PLS-DA) with
AUC by the trapezoidal rule (equal to the Mann–Whitney statistic). CV accuracy
is also computed for $1\dots A_\mathrm{max}$ components in the same folds.
**Permutation test:** labels (per sample, in leave-one-sample-out) are shuffled
and the complete cross-validation repeated; $p = (k+1)/(N+1)$ with $k$ the
number of shuffles whose balanced accuracy reaches the observed one
(Westerhuis *et al.*, 2008). At most 30 s are spent; the number actually run is
reported.

## 24. Two-dimensional correlation (2D-COS)

Steps are ordered by the value in their group names (or by load order) and
replicates averaged; the region is resampled to at most $N$ evenly spaced
points. Dynamic spectra $\tilde y_j = y_j - r$ with $r$ the mean spectrum, the
first step, or zero. Synchronous
$\Phi = \tilde Y^\top\tilde Y/(m-1)$; asynchronous
$\Psi = \tilde Y^\top N\tilde Y/(m-1)$ with the Hilbert–Noda matrix
$N_{jk} = 1/(\pi(k-j))$, $N_{jj} = 0$ (Noda, 1993, 2000). Autopeaks are local
maxima of $\Phi(\nu,\nu)$ above 5 % of the largest, at least 12 cm⁻¹ apart
(top 6). For each pair, the change at $\nu_1$ precedes the change at $\nu_2$
when $\Phi(\nu_1,\nu_2)\Psi(\nu_1,\nu_2) > 0$, follows it when $< 0$, and
is simultaneous when $|\Psi| \le 0.05\max|\Psi|$.

## 25. Custom equations

The typed expression is tokenised and parsed by a recursive-descent parser
that accepts only numbers, $x$, parameter names, $+\,-\,\times\,/\,$^ and
parentheses, and the functions exp, ln, log₁₀, sqrt, sin, cos, tan, their
inverses and hyperbolic forms, abs, pow, min, max and erf (Abramowitz–Stegun
7.1.26). Powers bind tighter than a leading minus ($-x^2 = -(x^2)$). The model
is fitted by Levenberg–Marquardt from the user's start values (1 otherwise)
and from 40 further deterministic pseudo-random starts spread over the scales
of $x$ and $y$; the lowest (weighted) residual sum of squares is kept.
Uncertainties as in §8.

---

## Reporting checklist

For reproducibility, a methods section should state:

1. Despiking method, threshold, and repair window.
2. Baseline method, and its order (ModPoly), radius (rolling ball), λ and p (ALS), λ (arPLS, airPLS) or clipping window (SNIP).
3. Smoothing filter, window length, and polynomial order.
4. Normalisation basis (and the reference band, if used).
5. Number of replicates per group, and whether bands are SD or SEM.
6. Peak detection minimum prominence, and the band library used for assignment.
7. Fit model, whether it was weighted, the parameters with their standard errors, and R² (or reduced χ²).
8. Any shift correction, excluded regions and derivative order/window.
9. For chemometrics: the region, number of components, distance and linkage
   (clustering), confidence level (outlier limits), and the reference spectra
   used for unmixing.
10. For classification: the model and number of components, the validation
    scheme (and how samples were defined), accuracy, balanced accuracy,
    sensitivity, specificity and AUC, and the permutation p-value.

**File ▾ → Methods text** writes most of this from the settings in use.

---

## References

- Naik, R., & Srivastava, S. K. (2026). *RNSpectraX (Spectral Plotter and Analytics Suite)* (Version 3.4) [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.23593680
- Whitaker, D. A. & Hayes, K. (2018). A simple algorithm for despiking Raman spectra. *Chemometrics and Intelligent Laboratory Systems*, 179, 82–84.
- Savitzky, A. & Golay, M. J. E. (1964). Smoothing and differentiation of data by simplified least squares procedures. *Analytical Chemistry*, 36(8), 1627–1639.
- Eilers, P. H. C. & Boelens, H. F. M. (2005). *Baseline correction with asymmetric least squares smoothing*. Leiden University Medical Centre report.
- Welch, B. L. (1947). The generalization of 'Student's' problem when several different population variances are involved. *Biometrika*, 34(1–2), 28–35.
- ICH Q2(R1) (2005). *Validation of analytical procedures: text and methodology*. International Council for Harmonisation.
- Barnes, R. J., Dhanoa, M. S. & Lister, S. J. (1989). Standard normal variate transformation and de-trending of near-infrared diffuse reflectance spectra. *Applied Spectroscopy*, 43(5), 772–777.
- Lieber, C. A. & Mahadevan-Jansen, A. (2003). Automated method for subtraction of fluorescence from biological Raman spectra. *Applied Spectroscopy*, 57(11), 1363–1367.
- Movasaghi, Z., Rehman, S. & Rehman, I. U. (2007). Raman spectroscopy of biological tissues. *Applied Spectroscopy Reviews*, 42(5), 493–541.
- Talari, A. C. S., Movasaghi, Z., Rehman, S. & Rehman, I. U. (2015). Raman spectroscopy of biological tissues. *Applied Spectroscopy Reviews*, 50(1), 46–111.
- Nowakowska, A. M., Pieczara, A., Korona, W., Borek-Dorosz, A., Adamczyk, A., Dawiec, P., Leszczenko, P., Orleanska, J., Machalska, E., Orzechowska, B., Orzechowska, S., Brzozowski, K., Krynicka, W., Majzner, K., Malek, K. & Baranska, M. (2025). The Raman map of the human cell. *Analytical Chemistry*, 97, 16374–16382. https://doi.org/10.1021/acs.analchem.5c02035 (CC BY 4.0)
- Marquardt, D. W. (1963). An algorithm for least-squares estimation of nonlinear parameters. *Journal of the Society for Industrial and Applied Mathematics*, 11(2), 431–441.
- Jackson, J. E. & Mudholkar, G. S. (1979). Control procedures for residuals associated with principal component analysis. *Technometrics*, 21(3), 341–349.
- Ward, J. H. (1963). Hierarchical grouping to optimize an objective function. *Journal of the American Statistical Association*, 58(301), 236–244.
- Lawson, C. L. & Hanson, R. J. (1974). *Solving Least Squares Problems*. Prentice-Hall.
- de Juan, A. & Tauler, R. (2021). Multivariate curve resolution: 50 years addressing the mixture analysis problem – a review. *Analytica Chimica Acta*, 1145, 59–78.
- Le Ru, E. C., Blackie, E., Meyer, M. & Etchegoin, P. G. (2007). Surface enhanced Raman scattering enhancement factors: a comprehensive study. *Journal of Physical Chemistry C*, 111(37), 13794–13803.
- Karlsson, R., Michaelsson, A. & Mattsson, L. (1991). Kinetic analysis of monoclonal antibody-antigen interactions with a new biosensor based analytical system. *Journal of Immunological Methods*, 145(1–2), 229–240.
- Abramowitz, M. & Stegun, I. A. (1964). *Handbook of Mathematical Functions*. National Bureau of Standards.
- Baek, S.-J., Park, A., Ahn, Y.-J. & Choo, J. (2015). Baseline correction using asymmetrically reweighted penalized least squares smoothing. *Analyst*, 140(1), 250–257.
- Zhang, Z.-M., Chen, S. & Liang, Y.-Z. (2010). Baseline correction using adaptive iteratively reweighted penalized least squares. *Analyst*, 135(5), 1138–1146.
- Ryan, C. G., Clayton, E., Griffin, W. L., Sie, S. H. & Cousens, D. R. (1988). SNIP, a statistics-sensitive background treatment for the quantitative analysis of PIXE spectra in geoscience applications. *Nuclear Instruments and Methods in Physics Research B*, 34(3), 396–402.
- Morháč, M., Kliman, J., Matoušek, V., Veselský, M. & Turzo, I. (1997). Background elimination methods for multidimensional coincidence γ-ray spectra. *Nuclear Instruments and Methods in Physics Research A*, 401(1), 113–132.
- Fisher, R. A. (1936). The use of multiple measurements in taxonomic problems. *Annals of Eugenics*, 7(2), 179–188.
- Barker, M. & Rayens, W. (2003). Partial least squares for discrimination. *Journal of Chemometrics*, 17(3), 166–173.
- Wold, S., Sjöström, M. & Eriksson, L. (2001). PLS-regression: a basic tool of chemometrics. *Chemometrics and Intelligent Laboratory Systems*, 58(2), 109–130.
- Hanley, J. A. & McNeil, B. J. (1982). The meaning and use of the area under a receiver operating characteristic (ROC) curve. *Radiology*, 143(1), 29–36.
- Westerhuis, J. A., Hoefsloot, H. C. J., Smit, S., Vis, D. J., Smilde, A. K., van Velzen, E. J. J., van Duijnhoven, J. P. M. & van Dorsten, F. A. (2008). Assessment of PLSDA cross validation. *Metabolomics*, 4(1), 81–89.
- Noda, I. (1993). Generalized two-dimensional correlation method applicable to infrared, Raman, and other types of spectroscopy. *Applied Spectroscopy*, 47(9), 1329–1336.
- Noda, I. (2000). Determination of two-dimensional correlation spectra using the Hilbert transform. *Applied Spectroscopy*, 54(7), 994–999.
