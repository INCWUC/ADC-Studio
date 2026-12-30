# Six reproducible workflows

[中文](scenarios.md) · [Project overview](../README.en.md)

Open [ADC Studio.html](<../ADC Studio.html>) in desktop Chrome or Edge. Start each section in a fresh window. Save any work before reloading. The first five workflows use synthetic records or deterministic models. The last one uses the included bibliography and survey. The interface is in Chinese. Button labels below match the application.

With Node.js 24 and MoonBit on PATH, run the same measurements from the source directory.

```sh
npm ci
npm run scenarios
```

The [runner](../tests/scenarios.mjs) reads the existing files, checks the numerical results and writes full precision values to `test-results/scenarios.json`. The figures below are rounded for readability.

## 1. Compare three Cadence export formats

1. Go to 频谱分析 → 导入数据. Open [Spectre_12bit.csv](../examples/Spectre_12bit.csv) with automatic detection. Use the 12-bit output, 1,024 samples, a periodic Hann window, one frame and OSR 1.
2. Import [ViVA_DOUT_EOC.vcsv](../examples/ViVA_DOUT_EOC.vcsv). Check the order of the 12 digital lanes and the rising EOC edge. Keep the default delay and click 导入并分析.
3. Both measurements should show 10 MS/s, bin 83, bin center 810,546.875 Hz and SNDR of about 73.833386 dB. Compare the exported samples. The runner checks all 1,024 values for exact equality and timestamps within 10⁻¹⁸ s.
4. Import [ViVA_Differential.csv](../examples/ViVA_Differential.csv) with P−N mapping. Expect SNDR of about 80 dB and THD of about −80 dB.

Export time-domain CSV or VCSV from the simulator first. Native PSF, PSFXL and ViVA sessions need conversion in the source application.

## 2. Choose a sampling delay

1. Open 采样延时扫描 and use the built-in EOC example, also available as [SAR_EOC_settling.csv](../examples/SAR_EOC_settling.csv).
2. Scan from 0 to 90 ns in steps of 2.5 ns. Use a 0.5 dB tolerance and a 1,024-point FFT. Click 开始扫描.
3. The selected plateau spans 12.5–87.5 ns. The last of the 37 trials has insufficient trailing data. The midpoint is 50 ns after the trigger.
4. Click 应用推荐延时. The first conversion should be at 60 ns and SNDR about 73.833386 dB. For real measurements, independently check clock polarity, settling and converter latency.

## 3. Review PVT failures

1. Open PVT 批量分析. Select all five files in [examples/PVT](../examples/PVT) or click 加载示例.
2. Use 首个有效文件 for the sampling template, 自动统一 for FFT length, a Hann window and OSR 1. Click 恢复示例门限 or set SNDR ≥ 65 dB, SFDR ≥ 75 dBc and ENOB ≥ 10.5 bits. Click 开始批量分析.
3. Inspect the table or export Excel. The demonstration limits pass three corners. SS has the lowest SNDR. SF fails only the SFDR limit.

| Corner | SNDR (dB) | SFDR (dBc) | ENOB (bits) | Result |
| --- | ---: | ---: | ---: | --- |
| TT 1.8 V 27 °C | 72.49 | 84.10 | 11.75 | Pass |
| SS 1.62 V 125 °C | 60.58 | 66.31 | 9.77 | Fail |
| FF 1.98 V −40 °C | 68.37 | 76.78 | 11.06 | Pass |
| FS 1.8 V 27 °C | 70.51 | 79.78 | 11.42 | Pass |
| SF 1.8 V 27 °C | 68.30 | 72.04 | 11.05 | Fail |

## 4. Validate SAR calibration on a separate record

1. Open 数字校准. Keep the default 10-bit, 12-decision, 1.2 V, 10 MS/s array. Choose 最小二乘 · 全位权.
2. Use 导入训练判决 for [SAR_train.csv](../examples/SAR/SAR_train.csv) and 导入验证判决 for [SAR_test.csv](../examples/SAR/SAR_test.csv). Each has 8,192 rows. VIN is in volts and D1 is the first decision.
3. Training RMS falls from about 0.467462 to 0.288882 LSB. On the independent validation recording, the Hann-windowed SNDR rises from 58.727077 to 59.396179 dB. The improvement is about 0.669 dB.
4. Export weights and reconstructed samples. A final DOUT word alone cannot uniquely recover the internal decisions.

## 5. Inspect noise shaping and decimation

1. Open 架构仿真 with the default second-order EF loop, independent binary quantizer, 8 bits, 16 MS/s, OSR 16, 16,384 samples, Hann, −3 dBFS and seed 2099.
2. With the tone in bin 185, integration to 500 kHz gives about 93.87 dB SNDR. Click 数字抽取.
3. Use 16×, 127 taps per stage, a passband fraction of 0.8 and 有效区间. Expect 906 samples at 1 MS/s and about 99.08 dB SNDR using BH7 and a 400 kHz band. Both bandwidth and window change, so this difference alone cannot isolate the filter's effect.

## 6. Inspect hybrid architectures in the survey

1. Open 性能地图 and click 重置. Select SS with bandwidth on X and SNDR HF on Y. Of the 751 rows, five match. Four dots light up because one match has no high-frequency SNDR.
2. Also select SAR and switch 类型匹配方式 to 同时满足. Three records remain. Change the Y axis to power and click a highlighted point to inspect its conditions.
3. In 文献库 search for `ISSCC 2023 10.7` and follow the link to the performance table. Of the 305 topic references, 47 match the original DOI field directly. One reviewed correction brings the total to 48. See the [source notes](../data/NS-SAR-README.md) and [survey license](../data/SURVEY-LICENSE).
