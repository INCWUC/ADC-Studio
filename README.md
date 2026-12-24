# ADC Studio v0.2

中文 ADC 分析、设计与研究工作台。**[下载离线版 HTML](https://github.com/INCWUC/ADC-Studio/releases/download/v0.2/ADC-Studio-v0.2.html)**，保存到本地后用 Chrome 或 Edge 打开。只需这一个文件，无需安装依赖或启动服务器。

[下载完整包（含源码、示例和预览）](https://github.com/INCWUC/ADC-Studio/releases/download/v0.2/ADC-Studio-v0.2.zip) · [发布说明与校验文件](https://github.com/INCWUC/ADC-Studio/releases/tag/v0.2) · [MIT 许可证](LICENSE)

已下载完整包或克隆仓库的用户可直接打开根目录的 `ADC Studio.html`。

**想先试一次 ViVA 导入？** 打开「频谱分析 → 导入数据」，在「用示例试一次」里点击 **ViVA VCSV**。检查蓝色波形、绿色取样点与橙色 EOC，再点「导入并分析」。默认得到 10 MS/s、1,024 点、基波 810.546875 kHz、SNDR 73.83 dB。三个格式的示例也可通过卡片右侧的按钮下载。

[格式选择](previews/Formats.png) · [波形与取样预览](previews/Cadence.png) · [导入后的 FFT](previews/FFT.png) · [手机取样预览](previews/Cadence-Mobile.png)

![频谱分析首屏](ADC-Studio-Preview.png)

[NTF 设计器](previews/NTF.png) · [参数扫描](previews/Sweep.png) · [性能地图](previews/Map.png) · [手机端](previews/Mobile.png)

## 先试三个实验

1. **查看 NS-SAR 的带内噪声**。在「频谱分析」标题旁点击文件名，选择 `NS_SAR_OSR16.csv`，打开「仅显示带内」。拖选频段可放大，单击锁定读数，双击复位。调整点数、窗函数或 OSR 后点击「应用并分析」。在「高级设置」里可以跳过启动段，或叠加采样率及数据长度匹配的另一份码流。
2. **观察零极点对频谱的影响**。打开「NTF 设计器」，拖动 Z 平面中的橙色极点，观察带内噪声、峰值和传递函数。下方闭环图叠加了线性白噪声模型与离散时间量化器的输出。使用「送入频谱分析」查看谐波与诊断。
3. **做一次架构筛选**。在「架构仿真」里切换 EF、CIFF 或无源模型，与普通 SAR 叠加。在「参数扫描」中选定架构，点击热力图上的工作点，再点「查看所选频谱」。扫描独立保存参数，每个点使用 4,096 个样本，架构页使用 16,384 个样本。

**保存工作**。当前会话保留三组合成示例和最近八组导入或仿真数据。切换工具可保留主要设置。刷新或关闭页面会清空样本、研究对比列表和实验参数。请先导出报告、采样段或配置。仅侧栏及紧凑布局偏好使用浏览器本地存储。打开论文 DOI、资料来源等外链需要联网。

快捷键包括 `Ctrl K` 搜索工具、`Ctrl O` 导入数据、`?` 使用指南和 `Esc` 关闭弹窗或全屏。

## 18 个工具

| 分区 | 主要功能 |
| --- | --- |
| 信号分析 | 频谱分析、时域波形、线性度分析、码字直方图 |
| 辅助设计 | 相干采样、噪声预算与 SAR 建立时间、CDAC 设计、SAR 转换演示、功耗估算 |
| NS-SAR 实验室 | NTF 设计器、架构仿真、非理想效应、参数扫描 |
| 研究工具 | 性能地图、文献库、架构对比、FoM 计算器、导出中心 |

## 从 Cadence 瞬态仿真导入

在 ViVA 波形窗口选中输出信号，可以同时选择 CLK 或 EOC。通过 Trace → Export 或 Trace → Save 另存 CSV 或 VCSV，保留信号名、时间和足够多的有效数字。也可在 Results Browser 里查找导出选项。参考 Cadence 关于[波形窗口与结果浏览器导出](https://community.cadence.com/cadence_blogs_8/b/cic/posts/things-you-didn-t-know-about-virtuoso-viva-part-3)和[CSV、VCSV 文件](https://community.cadence.com/cadence_technology_forums/f/custom-ic-design/18899/export-data-to-csv-format/1267431)的说明。

### 选文件格式

把文件拖进页面，或按 `Ctrl O`。默认自动识别，可以在导入前后手动切换「文件格式」。切换时会按新格式重新读文件并重设列映射。

| 选项 | 表头或内容特征 | 试用文件 |
| --- | --- | --- |
| Spectre CSV | 共用时间列，例如 `time (s),/DOUT<11:0>`。无列名时手动指定该格式会把首列当时间 | [12 位十进制码](examples/Spectre_12bit.csv) |
| ViVA CSV | 例如 `/VOUTP X,/VOUTP Y,/VOUTN X,/VOUTN Y`。每个 Y 可用独立的 X，也可共用一个 X | [差分输出与 CLK](examples/ViVA_Differential.csv) |
| ViVA VCSV | 分号开头的信号描述，包括 X/Y、类型、轴名和单位。支持实数、Logic 和 [LogicBus](https://community.cadence.com/cadence_technology_forums/f/custom-ic-design/51092/applying-multi-bit-vcsv-files-in-analog-virtuoso-schematic) | [乱序 12 路位线与 EOC](examples/ViVA_DOUT_EOC.vcsv) |

三份文件都是合成波形，验证了上述文本布局。第一、三份重建相同的 1,024 个码字，第二份的二次谐波为 −80 dBc。内置示例统一使用 Hann 窗。真实文件导入时沿用当前窗函数，可在「截取时间与 FFT 设置」里更换。应用只读取导出的时域数据。原始 PSF、PSFXL 数据库、ViVA 会话和复数频域数据需先在 Cadence 中选择并导出单个工况的瞬态波形。

### 选择信号和取样时刻

1. **信号设置**。单端电压或差分 P − N 按 `(电压 − 直流中点) / 满量程峰值` 归一化。2 Vpp 差分正弦对应峰值 1 V。0 到 1 V 单端信号的中点和峰值均为 0.5 V。带 mV 等电压单位的列会换算为 V。
2. **数字输出**。可选十进制整数、单列二进制或十六进制、多列数字电平。核对真实位宽、偏移二进制或补码编码。位线如 `DOUT<11>`、`DOUT[0]` 和 `D7` 会按位号分组。点击「检查映射」可单独改动位序。用电压表示的位线需核对高电平阈值。自动推算的位宽可能受码字幅度限制。
3. **取样方式**。按下表选取转换完成后的稳定输出。时间单位支持 s、ms、µs、ns、ps、fs。预览前 13 点，移动鼠标或展开表格查看绝对时间、码字或电压和归一化结果。
4. **截取时间与 FFT 设置**。可限定绝对起止时间，再跳过启动样本，排除复位和未知态。默认选择开头一段可用的最大 2 的幂次个样本。分析 NS-SAR 请设置实际 OSR，此时默认按带内峰识别基波。导入后，点文件下方的「重新取样」可改用其他信号、相位或时间范围。
5. **复核结果**。检查采样率与时钟是否一致、波形是否超量程。展开来源栏核对有效区间。修改主界面的采样率只改变 FFT 频率标定，取样点与原始时间戳保持不变。调整取样频率请用「重新取样」。

| 方式 | 适用情况 | 处理方法 |
| --- | --- | --- |
| 逐行取样 | 每次转换已经存为一个等间隔样本 | 按时间推算采样率，步长最大偏差容限为 0.5%。若无时间列，请填实际采样率，单位 MHz |
| 固定采样率 | 知道转换周期与数据稳定相位 | 从起始时间加首点延时开始，每隔 1/Fs 取一次，限定在各信号共同覆盖的时段内 |
| 时钟边沿 | 有 CLK、EOC、VALID 等触发信号 | 选择方向、时钟阈值、相对延时和边沿间隔 N。正延时在边沿后取样，负值在边沿前。用实际时刻取样，频率轴按平均周期标定。周期最大偏差超过 0.5% 会提示，超过 20% 会停止以便检查漏沿 |

对于变步长输出，模拟电压可选线性插值或前值保持，逻辑信号和已编码的字始终前值保持。不同长度的 X/Y 波形按各自时间轴对齐，取样位置含 X/Z 或缺失值时会提示。插值、降采样与时钟相位都会影响结果，导入器不做抗混叠滤波。高精度测量可让仿真直接保存所需时间点，见 [Cadence 对 Spectre strobe 的介绍](https://community.cadence.com/cadence_blogs_8/b/cic/posts/spectre-tech-tips-using-the-spectre-strobe-feature)。

### 其他输入和限制

- 通用 CSV、TXT、TSV 或 DAT 支持逗号、分号、制表符和空白分隔。文本单文件上限 256 MiB，最多 256 列、8,388,608 行和 2,000 万个单元格。建议只导出所需波形与时间段。读取和取样预览使用内嵌 Web Worker。
- MAT 支持小端 MATLAB Level 5、v5 至 v7.2 常见压缩或未压缩实数向量和稠密数值矩阵。MAT 文件上限 36 MiB，最多 500 万个数值。v7.3、复数、结构体或稀疏变量请先转为普通实数矩阵或 CSV。
- 每个数据源最终保留 64 至 2,097,152 个样本。FFT 每段支持 64 至 1,048,576 的整数点数。若样本多于单段上限，可取较短一段或做多段功率平均。
- 线性度分析默认展示独立斜坡样例。分析自己的慢斜坡时，在「分析输入」选择「当前文件」，并核对位宽。正弦波的直方图不能直接套用均匀斜坡公式。

### 其他可复现实验

除三份 Cadence 格式示例，项目包内的 `examples` 目录另有以下合成信号。

| 文件 | 导入设置 | 正常结果 |
| --- | --- | --- |
| [tone_1MSps_H2_minus80dBc.csv](examples/tone_1MSps_H2_minus80dBc.csv) | 电压，峰值 1，时间列 time_s，4,096 点，Hann 窗 | 基波第 201 bin，49.072265625 kHz，SNDR 80.00 dB，THD −80.00 dBc。未加随机噪声，SNR 可能受数值精度限制 |
| [bus_10MSps_12bit.csv](examples/bus_10MSps_12bit.csv) | 单列二进制码选 word，或多列数字电平从 D11 开始，MSB 在前，12 bit | 两种导入方式均为 10 MS/s，Hann 窗下 SNDR 约 73.68 dB |
| [ramp_8bit.csv](examples/ramp_8bit.csv) | 无符号码字，8 bit，进入线性度分析选择当前文件 | 每码 64 次，内部码 DNL 和 INL 峰值均为 0 LSB |

## 计算口径与边界

- **FFT** 面向单音低通测量。可选全谱最强峰、带内最强峰或指定输入频率。每段扣除窗加权均值，使用周期窗。显示幅度按窗的相干增益校正，积分功率按窗能量校正。多段模式按连续不重叠区间计算，逐频点平均线性功率，最多 128 段。分辨率 Δf = Fs / N。
- **积分范围** 默认从第一个非直流频点至 Fs / (2 × OSR)，也可在「高级设置」开启「按带宽设置」并输入 kHz。可增设直流保护点数和谱线积分半宽。矩形窗默认半宽 0，Hann 和 Hamming 为 2，四项与七项 Blackman-Harris 分别为 4 和 7。若存在频谱泄漏，应核对相干采样或采用低旁瓣窗。OSR 设置只影响分析带宽，不执行抽取。
- **动态指标** SNDR 分母为带内全部非基波交流功率。SNR 排除指定阶数的可分离谐波。THD 按折叠到带内的谐波相对基波计算。SFDR 比较基波与带内最强杂散的积分功率。ENOB = (SNDR − 1.76) / 6.02，未补偿输入幅度。多音或带外强峰可能影响基波识别。谱线重叠时不可分离的 SNR、THD 等结果以横线提示。参阅 [ADI 动态指标介绍](https://www.analog.com/en/resources/technical-articles/defining-and-testing-dynamic-parameters-in-highspeed-adcs-part-1.html)。
- **噪声与杂散** 点击 PSD 查看单边功率谱密度 dBFS/Hz，按实际分辨率与窗等效噪声带宽校正。F1 标签保留积分电平 dBFS。杂散排行在带内选择最多 10 组互不重叠的局部峰，不设显著性检验。点击谐波或杂散的 Bin 定位频谱。噪声斜率是对部分带内频点的拟合，不能直接当作调制器阶数。
- **静态指标** 以均匀斜坡内部码平均宽度归一，忽略两端饱和码。CDAC 页的静态线性度来自电容权重转移曲线，两者的测量方法不同。
- **设计与仿真** 采用简化行为模型。包括一至三阶 EF、一阶 CIFF 及一阶无源等效反馈。NTF 理论值假定量化误差为独立白噪声，闭环测试使用理想均匀量化器。极点在单位圆内无法保证非线性环路的稳定性。器件噪声、建立时间、失配与功耗估算需结合实际拓扑和工艺核查。CDAC 共心排布用于检查离散分组，未包含布线、寄生提取或版图规则验证。
- **文献** 来自 [B. Murmann, ADC Performance Survey 1997–2026](https://github.com/bmurmann/ADC-survey)，采用 2026-08-01 修订表中的 751 条 ISSCC / VLSI 记录，其中 707 条有 DOI。不同工作点可能来自同篇论文。NS-SAR 标签由标题和架构字段辅助筛选，引用前请核对原文。未附论文全文。随附[原作者说明](data/SURVEY-README.md)和[数据许可](data/SURVEY-LICENSE)。
- **导出** 包括 HTML 报告，可用浏览器打印为 PDF，另有 CSV、JSON、SVG、PNG。采样 CSV 保留实际取样时间、归一化样本及可用的偏移二进制码。导入文件还会保存转换前编码的整数码字 `input_code` 或归一化前的电压 `input_value`，差分模式为 P − N。频谱 CSV 提供每个频点的 dBFS、相对满量程功率与 PSD。JSON 记录导入和 FFT 设置。Python 和 MATLAB 绘图脚本读取 `*_samples.csv`，使用与页面相同的分段、加权去均值和窗系数。Verilog-A 提供按归一化基波生成的正弦激励。CDAC 设计页可生成 Spectre 电容网络模板，需自行接入开关、激励、电源和工艺模型。MATLAB、Verilog-A、Spectre 导出尚未在对应环境中运行验证。

## 继续开发

项目使用 React、TypeScript、esbuild 和浏览器 SVG。已生成的 HTML 包含字体、图标、代码与研究数据。修改源码后在项目根目录构建，建议使用带 npm 的 Node.js 22 或更新版本。

```powershell
npm ci
npm run build
npm run verify
```

`verify` 依次执行严格类型检查、数值测试、打包、离线浏览器交互测试及多宽度布局检查。测试使用本机 Chrome 或 Edge，可通过环境变量 `CHROME_PATH` 指定路径。可选的 MAT 兼容性测试需要本机 Python、NumPy 和 SciPy，在运行前设置 `$env:ADC_MAT_TEST='1'`。测试输出位于 `test-results`。完整验证通过后，可以运行 `python tests/verify_exports.py`，用 NumPy 和 Matplotlib 交叉验证输出的频率、功率、幅度、PSD 和 Python 绘图脚本。另可运行 `npm run test:large` 验证 1,048,576 行文件的离线导入、预览与分析。

- `src/main.tsx` 与 `src/nav.tsx` 管理页面、路由、数据源和工具搜索。
- `src/cadence.ts`、`src/data.ts`、`src/capture.ts` 分别处理文本与 ViVA 格式、MAT 文件、时间对齐与取样。`src/reader.worker.ts` 和 `src/import.tsx` 连接后台计算与导入界面。
- `src/dsp.ts` 和 `src/models.ts` 分别负责频谱分析与 ADC 行为模型。
- `src/analyzer.tsx`、`src/spectrum.tsx`、`src/charts.tsx` 负责频谱、诊断及绘图。
- `src/design.tsx`、`src/studio.tsx`、`src/research.tsx`、`src/exports.tsx` 对应辅助设计、NS-SAR、研究和导出。
- `npm run examples` 可重新生成六份演示文件。`npm run format` 整理源码格式。
- 如需重建研究数据，可下载[原始工作簿](https://raw.githubusercontent.com/bmurmann/ADC-survey/main/xls/ADCsurvey_rev20260801.xlsx)，安装 openpyxl 后运行 `python scripts/survey.py ADCsurvey_rev20260801.xlsx`，再执行 `npm run build`。更新工作簿时请复核列定义、缺失标志和版本标注。

## 许可证

ADC Studio 的原创代码和文档采用 [MIT 许可证](LICENSE)，版权归 INCWUC 所有。B. Murmann 的 ADC Performance Survey 数据沿用 [BSD 3-Clause 许可证](data/SURVEY-LICENSE)。第三方代码、图标和字体保留各自的许可证，可在离线版「使用指南 → 项目许可、第三方许可与数据来源」中查阅。
