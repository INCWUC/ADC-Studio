# ADC Studio measurement conventions

[中文](algorithms.md) · [Six workflows](scenarios.en.md) · [Numerical verification](verification.en.md)

## From transients to a record

The [waveform library](../moonbit/wave) keeps column values, physical units, logic types and time axes separate. Spectre CSV can share one time column. ViVA CSV can pair X and Y per signal. VCSV can describe logic lanes and packed buses. Differential capture samples P and N at each requested instant before subtraction. Analog channels use linear interpolation by default. Logic signals and buses use the preceding value. Check the first and last sample in the preview after changing the clock edge, threshold, delay, skipped edges or capture interval.

- A full-scale sine has peak amplitude one. An N-bit offset binary word C maps to `C / 2^(N−1) − 1`. Two's complement is interpreted as a signed integer first. The waveform importer supports 1–24 bit digital inputs. The library's code conversion accepts 1–32 bits.
- The record retains its timestamps. Editing the sampling rate changes the frequency scale without rebuilding the time vector. Split records with reversing time axes into separate runs. Check or resample irregular clocks before using a uniform FFT.
- The [MAT reader](../moonbit/mat) supports little-endian Level 5 real vectors and dense numerical matrices. Convert v7.3, complex, structured or sparse inputs first. Export one transient trace from PSF, PSFXL or a ViVA session before import.

## FFT, window normalization and averaging

The [FFT planner](../moonbit/dsp/fft.mbt) uses radix-2 transforms for power-of-two lengths and Bluestein convolution otherwise. The workbench accepts 64 to 1,048,576 points per frame and up to 128 contiguous, non-overlapping frames within the available record. The bin spacing is `Δf = Fs / N`. The low-pass band ends at `Fs / (2 × OSR)`.

For a periodic window w, let `S = Σw` and `U = Σw²`. Subtract `Σ(wx) / S` from each frame, apply w, then take the unnormalized DFT X. One-sided bin power is referenced to the power of a full-scale sine.

```text
P[k] = c[k] × |X[k]|² / (N × U)
c[0] = 2
c[N/2] = 2     even N only
c[k] = 4       remaining positive frequencies
ENBW = N × U / S²       in bins
```

The [averager](../moonbit/dsp/periodogram.mbt) averages linear bin powers before taking logarithms. The displayed line spectrum is `10 log10(P × ENBW)`. One-sided density is `10 log10(P / Δf)` dBFS/Hz. Integrated measurements sum P directly. The last bin at an odd length retains its negative-frequency partner.

| Periodic window | Default integration half-width in bins |
| --- | ---: |
| Rectangular | 0 |
| Hann, Hamming | 2 |
| Four-term Blackman-Harris | 4 |
| Seven-term Blackman-Harris | 7 |

The [half-width function](../moonbit/dsp/window.mbt) serves the spectrum editor, library measurements, calibration and loop scans. DC exclusion and manual integration widths can prevent separation of adjacent lines. The UI displays a dash when a metric cannot be resolved.

## Dynamic performance

The [mask and alias logic](../moonbit/dsp/integrate.mbt) identifies the fundamental, folded harmonics and remaining noise in the selected band. In the table S is the integrated fundamental power, D the in-band harmonic power, R the residual noise power, and M the strongest in-band spur power.

| Metric | Definition |
| --- | --- |
| SNDR | `10 log10(S / (R + D))` |
| SNR | `10 log10(S / R)` |
| SFDR | `10 log10(S / M)` dBc |
| THD | `10 log10(D / S)` dBc |
| ENOB | `(SNDR − 1.76) / 6.02` without an input amplitude correction |

[Multitone analysis](../moonbit/dsp/multitone.mbt) groups carriers, harmonics and intermodulation products at their folded frequencies. Aggregate SNDR, IMD2 and near-carrier IMD3 use total carrier power. Per-line dBc and SFDR use the strongest carrier. Products with fewer than 12 local background bins or less than 6 dB above the estimated background are unresolved. Inspect leakage, overlapping masks and strong out-of-band peaks before interpreting the result.

## Static linearity

[Code density](../moonbit/linearity/code_density.mbt) covers 2–16 bits. For cumulative probability F below a transition, estimate the threshold as `2F − 1` for a ramp or `−cos(πF)` for a sine. Exclude the first and last occupied widths. Fit an endpoint or least-squares line. DNL is the adjacent threshold spacing divided by its reference slope minus one. INL is the threshold residual divided by that slope. An interior code with zero hits and at least 16 expected hits is flagged as potentially missing. This is a screening criterion.

DC mode reports the distribution and population standard deviation. The SAR model instead intersects decision intervals, includes the rails and uses a nominal reference line. Interpret modeled INL separately from fitted code-density INL.

## SAR, noise shaping and decimation

- [SAR](../moonbit/sar) models a differential capacitor network, successive trials, mismatch, parasitics, offset, first-order settling and redundancy. D1 is the first comparison. Calibration uses Householder QR with an intercept or normalized LMS. The target is `VIN × 2^N / Vref − 0.5`. Training RMS and validation SNDR measure separate records. A final DOUT word cannot recover redundant decisions.
- The [closed loop](../moonbit/shaping) updates feedback and integrator states per sample. Calibration and rounding follow the physical DAC feedback tap. Seeded streams reproduce comparator noise during replay. Theoretical NTF noise assumes white quantization error. Linear pole stability cannot ensure stability of a quantized loop.
- The [half-band FIR](../moonbit/dsp/fir.mbt) cascades 2× stages. D is a power of two from 2 through 128. L taps per stage give `(L−1)(D−1)/2` input samples of group delay. Valid mode discards transients. Cyclic mode requires a periodic record divisible by D. The analysis band extends to `ρ Fs / (2D)`. Same-band comparisons require a carrier at or above the first output bin and strictly below the passband edge.

## Delay, PVT and literature comparisons

[Delay and PVT analysis](../moonbit/bench) lock the sampling and FFT plans. A stable interval has at least three contiguous valid points with the same fundamental bin and an SNDR spread within tolerance. Digital runs also require unchanged words and no intervening transitions. Wide intervals near the best minimum SNDR are preferred. Batch files are mapped by signal name. A rate mismatch over 1 ppm is reported per row. Comparing a captured record to a simulated loop uses a separate relative rate tolerance of 10⁻⁷ and an independently located peak within 0.45 bins of the intended excitation.

Design points use Hz and W. The workbench computes `Walden = P × 10^15 / (2 BW × 2^ENOB)` in fJ/step and `Schreier = SNDR + 10 log10(BW / P)` in dB. Missing power leaves both figures blank. Literature points keep the figures from the [Murmann survey](../data/SURVEY-README.md). Records missing an axis value can remain in the table. Hybrid architectures can carry several tags. Verify input frequency, effective bandwidth and power accounting when comparing designs.
