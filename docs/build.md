# 构建、检查与本地打包

[English](build.en.md) · [首页](../README.md) · [算法](algorithms.md) · [验证记录](verification.md)

## 运行离线版

把 [ADC Studio.html](<../ADC Studio.html>) 保存到本地，双击后用 Chrome 或 Edge 打开。分析、示例和帮助都可断网使用。打开 DOI 或外部文献链接才需要联网。页面使用中文。完整工程会携带原始文件，分享前请检查内容，必要时只保存精简工程或模板。

## 从源码开始

使用 Node.js 24、npm 和 [MoonBit 工具链](https://www.moonbitlang.com/download/)。本次复现使用 moon 0.1.20261218、moonc 1.0.0-rc3+59b6157b9。它是[官方发布候选版](https://www.moonbitlang.com/blog/moonbit-1-0-rc/)。Linux x86-64 的 [CI 安装脚本](../scripts/ci-moon.sh)将编译器和 core 下载到临时目录，按固定 SHA-256 核对。开发机需把 `moon` 加入 PATH。构建脚本也支持用 `ADC_MOON` 指定可执行文件。

在仓库根目录或解压后的源码目录运行下列命令。首次安装 npm 依赖通常需要联网。Windows PowerShell 限制执行脚本时可用 `npm.cmd`。

```sh
node --version
moon version --all
npm ci
npm run check
npm run build
```

`npm run build` 会更新根目录的 HTML。修改源码后请重建，再刷新本地页面。工作区由 [moon.work](../moon.work) 连接，两个 MoonBit 模块在本地解析。构建会核对 npm 锁文件、两个模块及浏览器依赖使用的版本号。

| 目录 | 分工 |
| --- | --- |
| [moonbit](../moonbit) | 可独立打包的算法、测量、文献查询、图表和会话模型 |
| [browser/web](../browser/web) | 将 JS 文件列、工程与分析对象连接到 MoonBit 类型，校验外部字段 |
| [browser/view](../browser/view) | 频谱、导入、SAR、性能地图、报告、导航、设置及操作状态 |
| [browser/react](../browser/react)、[browser/format](../browser/format) | React 绑定、事件和数值格式 |
| [browser/boot](../browser/boot) | 校验并解压单文件中的应用负载 |
| [src](../src) | 类型声明、React 挂载与组件接线、浏览器文件和线程、Canvas、压缩适配及 CSS |
| [scripts](../scripts) | MoonBit 编译、esbuild 打包、字体和数据压缩、示例生成与发布件复现 |

[编译入口](../scripts/moon.mjs)以 JavaScript 后端构建三个入口，UI 依赖不进入采样线程。[打包器](../scripts/build.mjs)把工作线程、代码、字体、样式与数据合并为单个 HTML，检查无损还原并限制在 750,000 字节内。Wasm GC 用于独立算法库验证。

## 验证层次

| 命令 | 检查内容 |
| --- | --- |
| `npm run test:moon` | MoonBit JS 与 Wasm GC 单元、边界和错误输入 |
| `npm run test:library` | 本地归档的 MIT 许可、清单和版本，解包后运行 README 示例和五份仓库文件 |
| `npm test` | 数值、导入、工程引用、导出、记录恢复和设计对标 |
| `npm run scenarios` | 从示例文件及确定性模型复算[六个工作流](scenarios.md) |
| `npm run verify` | 类型与数字回归、重建、13 组浏览器测试及 27 页 × 11 种视口 × 2 个主题的布局检查 |
| `npm run test:parity`、`npm run test:views` | 从完整 Git 历史读取 v0.8.0，分别核对数值与离线 UI |
| `npm run test:exports` | 用 Python 独立复算浏览器下载文件，先运行 `npm run verify`，中间不要清理 |
| `npm run test:large` | 百万行导入、奇数长度 FFT、128 段平均和工程回读，先构建 |
| `npm run test:rebuild` | 在临时目录执行离线 npm 安装、检查和重建，逐字节核对当前 HTML，需要完整的本机 npm 缓存 |
| `npm run stats` | 按 Git 对象统计当前提交的源码比例，传入标签可复算历史版本 |
| `npm run test:clean` | 仅删除测试程序列出的临时结果，包括本地数值报告 |

浏览器检查使用本机 Chromium、Chrome 或 Edge，可设置 `CHROME_PATH`。全量检查还需要 Git 历史、Python 及下列依赖。请在自己的 Python 虚拟环境安装。Windows 设置 `$env:ADC_MAT_TEST='1'` 可同时启用 SciPy MAT 读写对照，其他系统可用 `export ADC_MAT_TEST=1`。

```sh
python -m pip install numpy scipy matplotlib openpyxl pillow
npm run verify:full
```

完整检查依次执行格式与编译、双后端、隔离打包、浏览器、基线、工作流、独立复算、大文件和离线重建。GitHub Actions 运行其中适合托管环境的部分，详见[工作流](../.github/workflows/verify.yml)。主分支成功检查保留源码统计、数值误差、六个实验三份 JSON 报告 14 天。默认离线运行无需安装上述开发依赖。

## 复现下载附件

在含目标标签的 Git 克隆中运行 `npm run dist -- v0.18.0`。省略版本时使用 HEAD。程序从指定提交读取已经构建的 HTML，检查版本、许可证与压缩包结构，然后写入 `test-results/dist-v0.18.0/`。未提交的修改不会进入附件。重复运行会核对同名文件，遇到内容不同的文件会中止。命令不改动标签和远端仓库。

同一 Git 版本和时区下可以复核 ZIP 的字节。归档工具或时区变化可能影响 ZIP 元数据。可以在下载目录用 PowerShell 的 `Get-FileHash -Algorithm SHA256 .\ADC-Studio-v0.18.0.html` 核对 HTML，或在支持的系统运行 `sha256sum -c SHA256SUMS.txt` 核对两件附件。

## 可复用模块

独立包名为 `incwuc/adc_studio`。运行 `npm run test:library` 会执行 `moon -C moonbit package`，在 `_build/publish/` 生成本地源码包，并在临时目录构建公开 API 的调用示例。只包含 MoonBit 源码、测试、模块和包清单、README 与 MIT 许可。浏览器模块标记为私有，文献数据、用户数据和离线程序不随库打包。请参阅[可运行示例](../moonbit/README.mbt.md)和[官方包管理说明](https://docs.moonbitlang.com/en/latest/toolchain/moon/package-manage-tour.html)。实际对外发布前需由维护者确认命名空间权限和版本可用性。

## 维护数据与截图

- `npm run examples` 重建十五个合成 CSV/VCSV 示例。请先保留自行修改的同名文件。
- `node scripts/previews.mjs --check` 预演当前离线版的 30 张截图，`npm run previews` 重建 HTML 并覆盖仓库内的预览图。
- 更新研究数据时可从 [ADC Survey 源工作簿](https://raw.githubusercontent.com/bmurmann/ADC-survey/main/xls/ADCsurvey_rev20260801.xlsx) 开始，核对列定义、版本和缺失标记后，运行 `python scripts/survey.py ADCsurvey_rev20260801.xlsx` 并重建。NS-SAR 书目另见[数据来源](../data/NS-SAR-README.md)。
