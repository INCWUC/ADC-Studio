# MoonBit 迁移核验记录

[English](verification.en.md) · [项目首页](../README.md) · [六个操作实验](scenarios.md) · [完整提交差异](https://github.com/INCWUC/ADC-Studio/compare/v0.8.0...v0.17.10)

## 比较对象

原始实现来自本仓库 [v0.8.0 的 TypeScript 与 React 源码](https://github.com/INCWUC/ADC-Studio/tree/a774b904544961c79f38d927d23903051eb636c4)，已有多设计对标、采样、FFT、SAR 和文献功能。迁移保留原有 Git 历史、[MIT 许可](../LICENSE)和 [Murmann 数据许可](../data/SURVEY-LICENSE)。本期工作包含 MoonBit 重新实现、可复用 API、浏览器交互、离线装载、兼容性和验证。开发、测试与文档整理有 AI 辅助。已有功能和原始文献数据不计为本期发明。

以下源码统计固定在 [v0.17.10](https://github.com/INCWUC/ADC-Studio/tree/0f0ecbe4e446aca4badaba77cd04dee8e5dcd93f)。从 v0.8.0 到该版本有 107 次非合并提交。对 `moonbit browser src tests scripts .github` 运行 Git 差异统计得到 407 个变更文件，增加 57,613 行，删除 23,109 行。行数包含测试与重构，只用于追踪变更规模。下方的核验工具随 v0.17.9 引入，`npm run stats` 可复算当前提交。

## 复现

完整 Git 克隆需要含 v0.8.0 的对象和对应标签。独立源码 ZIP 可以构建、运行单元测试及六个实验，缺少 Git 历史。使用 Node.js 24、MoonBit、Chrome 或 Edge，必要时指定 `CHROME_PATH`。

```sh
npm ci
node scripts/source-stats.mjs v0.8.0
node scripts/source-stats.mjs v0.17.10
npm run stats
git log --reverse --format="%h %aI %s" v0.8.0..HEAD
git diff --shortstat v0.8.0..v0.17.10 -- moonbit browser src tests scripts .github
git diff v0.8.0..HEAD -- .gitattributes LICENSE
npm run test:moon
npm run test:library
npm run test:parity
npm run test:views
npm run scenarios
```

[统计脚本](../scripts/source-stats.mjs)直接读取指定提交的 Git 对象，按字节计数，避开工作区换行、缓存和未提交修改。对照期间 `.gitattributes` 和根许可证均无变化。

| 范围 | 文件数 | 字节 |
| --- | ---: | ---: |
| 便携算法库 `moonbit/` | 85 | 406,750 |
| 浏览器模块 `browser/` | 138 | 776,133 |
| MoonBit 生产源码合计 | 223 | 1,182,883 |
| `src/` 下 TypeScript 与 TSX 实现 | 62 | 166,550 |
| MoonBit 测试，单列 | 63 | 93,848 |
| CSS、声明、导出模板及构建维护脚本 | 32 | 296,227 |

生产实现口径使用非测试 `.mbt` 与 `src/` 下的 TS、TSX 和 JS 实现。MoonBit 从 v0.8.0 的 0 字节变为 1,182,883 / 1,349,433，比例 **87.658%**。将 253 行 `#|` 接口正文的 10,841 字节归到 JavaScript 后，分母保持不变，比例为 **86.854%**。在生产实现之外也计入表中最后一项，文件口径为 **71.879%**。不计测试、数据、图片、成品 HTML、旧压缩包和文档。GitHub 语言条依据自身规则统计整个仓库，还会受缓存影响。这里的比例不表示功能完成度。v0.18.0 沿用这组生产源码，增加了打包脚本，扩展口径请用对应标签复算。

## 数值与界面对照

2026-12-30 在 Windows、Node.js 24.15.0、moonc 1.0.0-rc3+59b6157b9 上使用 v0.17.10 的验证脚本。[参考构建](../tests/reference.mjs)从固定的 v0.8.0 提交读出原实现，内存打包后向两个实现传入相同数据。[对照程序](../tests/parity.mjs)对有限值使用 `abs(新值 − 旧值) ≤ atol + rtol × abs(旧值)`。[Linux 上的独立运行](https://github.com/INCWUC/ADC-Studio/actions/runs/52683023656)使用 Node.js 24.22.3，全部组的误差表与六个实验输出和 Windows 一致。非有限值须同为 NaN 或同号无穷，数组长度与对象字段单独检查。

共 109 组，11,333,420 次数值比较，其中 534,924 次为非有限值，另有 312,924 次其他标量比较。计数包含同一波形的多个中间结果。全组仅 NS-SAR 逐拍状态出现非零误差，最大绝对值 6.939 × 10⁻¹⁸。零表示这批输入下未测到差值，不保证其他平台或数据逐比特一致。

| 报告字段 | 数值比较次数 | atol | rtol | 最大绝对误差 |
| --- | ---: | ---: | ---: | ---: |
| `window radii` | 5 | 0 | 0 | 0 |
| `complex FFT` | 544,960 | 1e-9 | 1e-12 | 0 |
| `spectrum dB` | 214,410 | 1e-7 | 1e-12 | 0 |
| `power bins` | 214,410 | 1e-14 | 1e-12 | 0 |
| `dynamic metrics` | 3,720 | 1e-9 | 1e-12 | 0 |
| `histograms` | 399,768 | 0 | 0 | 0 |
| `static linearity` | 2,399,023 | 1e-10 | 1e-12 | 0 |
| `Cadence records` | 9,048 | 1e-13 | 1e-13 | 0 |
| `scope channel grids` | 202,868 | 0 | 0 | 0 |
| `calibration weights` | 52 | 1e-10 | 1e-12 | 0 |
| `calibration spectra` | 395,184 | 1e-7 | 1e-12 | 0 |
| `delay sweep` | 292 | 1e-9 | 1e-12 | 0 |
| `PVT corners` | 295 | 1e-9 | 1e-12 | 0 |
| `FIR outputs` | 517,698 | 1e-13 | 1e-12 | 0 |
| `intermodulation` | 840 | 1e-8 | 1e-12 | 0 |
| `NS-SAR sample state` | 811,296 | 1e-10 | 1e-12 | 6.939e-18 |
| `NS-SAR matched records` | 49,648 | 1e-7 | 1e-12 | 0 |
| `Murmann classification and links` | 6,940 | 0 | 0 | 0 |
| `ADCP Float64 round-trip` | 142,426 | 0 | 0 | 0 |

- `test-results/parity.json` 含全部组别、容限和极值。`test-results/scenarios.json` 含实验输入规模与输出。主分支的[持续集成](../.github/workflows/verify.yml)保留这两份报告及提交源码统计 14 天。
- 工作区 JS 和 Wasm GC 各执行 138 项 MoonBit 测试。将 `moon package` 归档解到独立目录，额外执行 5 个 README 示例、波形组和 SAR 文件组，每个后端共 145 项。两组共读 5 个仓库文件。浏览器使用 JS 后端。
- [界面对照](../tests/view-parity.mjs)让同一浏览器分别打开两个离线版本，核对 231 项状态、文本和下载内容，忽略版本号等预期变化。这是操作对照，不保证像素级一致。历史 v0.15.2 的导航测试曾在切页完成前操作，v0.16.0 起等待目标页面就绪，保留了[失败记录](https://github.com/INCWUC/ADC-Studio/actions/runs/52672677811)和[修复后的检查](https://github.com/INCWUC/ADC-Studio/actions/runs/52673608155)。
- 合成波形和公开文献用于回归。未接入用户实际网表、Cadence 仿真器或 MATLAB，移动端使用 Chromium 视口模拟。独立 NumPy 计算的误差与上表的旧版对照分开报告。

## v0.18.0 导出与离线验证

以下结果来自 `npm run verify:full`，启用了 `ADC_MAT_TEST=1`。Python 3.12.7、NumPy 1.26.4、SciPy 1.13.1、Matplotlib 3.9.2、openpyxl 3.1.5 和 Pillow 10.4.0 读取本地浏览器实际下载的文件。这些脚本独立计算期望值，表中的误差不与上面的旧版本回归混用。

| 检查 | 最大绝对差 | 脚本阈值 |
| --- | ---: | ---: |
| [四段 10,001 点 BH7，5,000 个非直流频点](../tests/verify_exports.py) | 3.28e-7 dB | 1e-4 dB |
| [36 个延时点和 5 个 PVT 工况的 SNDR](../tests/verify_v03.py) | 3.15e-11 dB | 1e-8 dB |
| [正弦码密度 DNL 与 INL](../tests/verify_v04.py) | 9.84e-13 LSB | 1e-9 LSB |
| [网表位权与校准系数](../tests/verify_v05.py) | 3.00e-10 与 5.42e-11 LSB | 1e-8 LSB |
| [98,304 次判决的状态与 SNDR](../tests/verify_v06.py) | 0 LSB 与 7.27e-11 dB | 1e-8 LSB 与 1e-7 dB |
| [四级 FIR，有效区间与周期延拓](../tests/verify_v06.py) | 1.11e-15 FS | 2e-14 FS |
| [四段 1,001 点的分段 SNDR](../tests/verify_v061.py) | 6.03e-12 dB | 1e-7 dB |

[浏览器布局](../tests/layout.mjs)覆盖 27 页、11 种视口、2 个主题共 594 种组合。[大文件验证](../tests/large.mjs)覆盖 1,048,576 行文件导入、1,048,575 点 BH7、数字抽取和 128 段工程恢复。单次本机记录中，导入与预览耗时 839 ms，确认至 FFT 绘制完成耗时 530 ms，奇数长度 FFT 的页面更新耗时 1,981 ms。耗时受浏览器与硬件影响。

独立临时目录内离线安装锁定的 npm 依赖并重新编译，生成的 HTML 与工作区的 666,422 字节完全一致。浏览器验证使用合成数据。MAT 通过 SciPy 生成和核对，导出的 MATLAB、Verilog-A 和 Spectre 文件未在各自的执行环境内运行。

## 开发记录选摘

| 提交 | 实际变更 |
| --- | --- |
| [5625a4c](https://github.com/INCWUC/ADC-Studio/commit/5625a4c7aaae5c61b3061af06e9eeeadcd7c5057) | 在原仓库建立 MoonBit 工作区和码字换算 |
| [982ad62](https://github.com/INCWUC/ADC-Studio/commit/982ad62b88cdfdd1ab2c6927c3bd50f52ff20f3b) | 基 2 与 Bluestein FFT |
| [b632d71](https://github.com/INCWUC/ADC-Studio/commit/b632d710b7de7ed3f5185485e9baae3a18d83527) | 周期窗、线性功率平均、谐波掩码与动态指标 |
| [a4970ad](https://github.com/INCWUC/ADC-Studio/commit/a4970ad6eef6ff8f7d82ed2de0f9c1536328246e) | 直方图、DNL、INL 与缺码判断 |
| [16beb4e](https://github.com/INCWUC/ADC-Studio/commit/16beb4e1a7f06dcf5bab562cca4398137e9dcd93) | 半带 FIR 与分级抽取 |
| [47682ab](https://github.com/INCWUC/ADC-Studio/commit/47682ab014de3a0c2c3f1d8d94a683392163d08d) | Spectre、ViVA 独立或共用时间列、流式 VCSV |
| [925019f](https://github.com/INCWUC/ADC-Studio/commit/925019f4068108a46a29676d6df41b14d15b9c01) | 边沿、位线、转换时刻与预览 |
| [cad5b54](https://github.com/INCWUC/ADC-Studio/commit/cad5b54195e994942762863933efc4dc9fe558dc) | 差分 CDAC、SAR 判决、转移曲线和良率 |
| [8f2a608](https://github.com/INCWUC/ADC-Studio/commit/8f2a608e72506e9402a673edde2b5200407b574f) | 逐拍判决、Householder QR 和 LMS |
| [f602aae](https://github.com/INCWUC/ADC-Studio/commit/f602aaeb2b376ed6f0ab5f21f0ac40ccbbe5fe7f) | 固定编译器、GitHub Actions 与数值回归 |
| [fc61201](https://github.com/INCWUC/ADC-Studio/commit/fc612019a3ba56cc0f32e9b08503396aeac059b9) | 取样延时稳定区间与 PVT 统计 |
| [94b9a54](https://github.com/INCWUC/ADC-Studio/commit/94b9a54a9db83af08f54c175fc1454cd7bf8cb27) | 九种 NS-SAR 架构和可重复的噪声回放 |
| [fab08af](https://github.com/INCWUC/ADC-Studio/commit/fab08af1c166670fc779e43f3d654900cc283daf) | Murmann 架构标签、工况筛选与设计点比较 |
| [6ccf1ca](https://github.com/INCWUC/ADC-Studio/commit/6ccf1ca09435ce6a19c57221a30133ac6ef28d5c) | 频谱编辑、分段查看和已应用配置 |
| [64c005f](https://github.com/INCWUC/ADC-Studio/commit/64c005fceee91f87e2074fee8af33fc3670c93fe) | 离线压缩包的 MoonBit 解码与大小检查 |
| [4144be9](https://github.com/INCWUC/ADC-Studio/commit/4144be9e6cb2b5ee9ddeb0d4e8ef7cd99ae8f8a4) | 主工作台状态和跨页传递 |
| [e96d5dc](https://github.com/INCWUC/ADC-Studio/commit/e96d5dc7b4e781c8a4ec817116435ebbf4dd02fb) | 库级波形到频谱 API 与解包测试 |
| [8716b8a](https://github.com/INCWUC/ADC-Studio/commit/8716b8aaee2d7619be8f9e01d004de570d749678) | 抽取后的时标补偿与通带复测 |
| [3467890](https://github.com/INCWUC/ADC-Studio/commit/34678903d7709538827063cb449a0e2aca0ab1db) | 多时间轴 SAR 顶板波形对齐 |
| [91cd17d](https://github.com/INCWUC/ADC-Studio/commit/91cd17d265385fc811994f9a6e7257d1d724c71f) | PVT 快照与多设计基准顺序 |
| [c777149](https://github.com/INCWUC/ADC-Studio/commit/c77714968f1dbad9b40ed3d9b3da2ead61c48903) | 工程块读取与共享引用校验 |
| [140eb96](https://github.com/INCWUC/ADC-Studio/commit/140eb9630788d9b1de9f8d92110aff84309edffa) | 独立 SAR 文件校准与 EF2 可执行示例 |
| [ab15fff](https://github.com/INCWUC/ADC-Studio/commit/ab15fff52e0fcdbf32959a1f9891f169321f369c) | 按 Git 对象统计源码、逐组记录误差及远程离线 UI 对照 |
| [0f0ecbe](https://github.com/INCWUC/ADC-Studio/commit/0f0ecbe4e446aca4badaba77cd04dee8e5dcd93f) | 统一窗函数积分半宽与仿真记录参数 |

[版本与提交记录](https://github.com/INCWUC/ADC-Studio/commits/main/)持续更新。上表用于定位实现与测试，提交是否计入赛事由主办方审核。
