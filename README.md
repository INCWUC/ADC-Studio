# ADC Studio · v0.18.0

**[下载 v0.18.0 离线 HTML](https://github.com/INCWUC/ADC-Studio/releases/download/v0.18.0/ADC-Studio-v0.18.0.html)** · [完整源码与示例 ZIP](https://github.com/INCWUC/ADC-Studio/releases/download/v0.18.0/ADC-Studio-v0.18.0.zip) · [SHA-256 校验文件](https://github.com/INCWUC/ADC-Studio/releases/download/v0.18.0/SHA256SUMS.txt) · [English](README.en.md)

ADC Studio 是面向 ADC 设计与验证的中文离线工作台。下载后双击 **[ADC Studio.html](<ADC Studio.html>)**，用 Chrome 或 Edge 打开。单文件约 666 KB，包含 27 个工具、字体、演示波形和文献数据，分析时无需联网或安装软件。文件与计算结果保留在本机。

[操作手册](GUIDE.md) · [六个可复现实验](docs/scenarios.md) · [计算口径](docs/algorithms.md) · [编译与测试](docs/build.md) · [迁移核验](docs/verification.md) · [版本记录](CHANGELOG.md)

![ADC Studio 离线频谱分析与测量结果](ADC-Studio-Preview.png)

## 先试一次 ViVA 导入

1. 在「频谱分析」点「导入数据」，选择内置 **ViVA VCSV**，或使用 [ViVA_DOUT_EOC.vcsv](examples/ViVA_DOUT_EOC.vcsv)。
2. 确认 12 条位线、EOC 上升沿和取样标记，选择 Hann 窗、1,024 点、单段、OSR 1，点「导入并分析」。
3. 预期得到 10 MS/s、基波 810.546875 kHz、SNDR 约 73.83 dB。再导入 [Spectre CSV](examples/Spectre_12bit.csv)，两份示例可重建相同的 1,024 个样本。

随附波形为合成记录。实际仿真请先从 Spectre 或 ViVA 导出单个瞬态工况，核对时间单位、转换边沿和有效码宽。原始 PSF、PSFXL 和 ViVA 会话需先导出。按 `Ctrl+K` 搜索页面，点「使用说明」查看当前功能的操作与限制。刷新前按 `Ctrl+S` 保存工程。

## 工作台

| 任务 | 入口与能力 |
| --- | --- |
| 检查单音、互调和噪声 | 任意整数点 FFT、五种窗、功率平均、PSD、分段查看、多音与数字抽取 |
| 定位采样与静态误差 | 波形示波器、CLK/EOC 延时扫描、码字直方图、DNL、INL 和疑似缺码 |
| 验证 SAR 与 NS-SAR | CDAC、开关能量、冗余、数字校准、良率、NTF、闭环仿真、非理想效应及扫描 |
| 比较工况与文献 | PVT 批量分析、架构与速度筛选、A–F 设计点、FoM、文献库和性能地图 |
| 输出并复用结果 | CSV、JSON、XLSX、SVG、PNG、PDF、HTML 报告、完整或精简工程与模板 |

[取样预览](previews/Cadence.png) · [数字校准](previews/SAR-Calibration.png) · [五个 PVT 工况对标](previews/PVT-Map.png) · [手机布局](previews/Mobile.png) · [论文图稿](previews/PaperStudio.png)

## MoonBit 实现

基于同一仓库的 [v0.8.0](https://github.com/INCWUC/ADC-Studio/tree/v0.8.0) 迁移。[便携模块](moonbit)负责波形解析、测量、仿真、工程和文献模型。[浏览器模块](browser)负责交互状态、页面、校验和离线装载，采用 MoonBit JavaScript 后端。React 挂载、文件与工作线程、组件接口及样式保留在 [src](src)。独立算法库另在 Wasm GC 上测试。

按 Git 对象字节统计，MoonBit 占生产实现源码的 **87.658%**。将内嵌的 JavaScript 接口正文另计后为 **86.854%**。[核验记录](docs/verification.md)列出统计范围、主要提交、逐组误差和重现命令。

## 从源码构建

安装 Node.js 24 和 [MoonBit 工具链](https://www.moonbitlang.com/download/)，把 `moon` 加入 PATH。在项目根目录运行下列命令。

```sh
npm ci
npm run build
npm run test:moon
npm run test:library
npm run scenarios
```

需要全部检查时，在完整 Git 克隆中按[开发说明](docs/build.md)准备浏览器和 Python，执行 `npm run verify:full`。只想复现实验可查看[库的可运行示例](moonbit/README.mbt.md)。`npm run dist -- v0.18.0` 在本地从 Git 标签生成 HTML、源码 ZIP 和 SHA-256 清单，不向外部服务上传文件。

## v0.18.0 · MoonBit 离线工作台

27 个工具仍可双击单个 HTML 离线使用。新增完整本地验证和按 Git 标签复现附件的命令，更新中英文算法说明、构建步骤、操作手册和 30 张离线界面预览。MoonBit 实现覆盖测量、仿真、文献对标、会话状态和界面交互。

[历次发布](https://github.com/INCWUC/ADC-Studio/releases) · [GitHub Actions](https://github.com/INCWUC/ADC-Studio/actions/workflows/verify.yml)

## 数据与许可

ADC Studio 原创代码和文档采用 [MIT](LICENSE)，版权归 INCWUC。B. Murmann 的 [ADC Performance Survey](data/SURVEY-README.md) 沿用 [BSD 3-Clause](data/SURVEY-LICENSE)。离线收录 751 个工作点和 [305 篇 NS-SAR 专题出版物](data/NS-SAR-README.md)。同篇论文可能有多个工作点，使用前请核对原始测量条件。第三方许可见 [third_party](third_party) 及应用内「使用指南」。
