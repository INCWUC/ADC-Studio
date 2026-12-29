import { useLayoutEffect, useRef, useState } from 'react'
import { BookOpen, ExternalLink } from 'lucide-react'
import { version } from '../package.json'
import { Modal, Select } from './ui'

declare const STUDIO_LICENSES: string
function articles() {
  return [
    {
      title: '从一段码流开始',
      body: (
        <>
          <p>
            点击工具标题旁的「使用说明」查看当前功能的操作步骤、示例和注意事项。导入数据时也可以直接打开说明，按
            Esc 返回正在编辑的设置。
          </p>
          <p>
            工作台自带三组合成码流。点击标题旁的文件名切换数据，或直接拖入
            CSV、VCSV、TXT、TSV、MAT。文件格式可自动识别或手动选择。ViVA 窗口中选定信号后使用 Trace →
            Export，部分版本为 Trace → Save。保留完整的时间轴。每条独立 X/Y 波形会按自己的时间列计算。
          </p>
        </>
      ),
    },
    {
      title: '从 Cadence 瞬态波形取样',
      body: (
        <>
          <p>
            已按转换时钟保存的数据选择逐行取样。自适应步长波形请设定转换采样率，或选 CLK / EOC
            的触发边沿并设置延时。拖动预览滑块核对任意 13
            点的波形与取样位置。点击超量程或时钟提示可跳到异常处。逻辑总线码字采用前值保持。在源文件名称下方点击「重新取样」可修改设置。
          </p>
        </>
      ),
    },
    {
      title: '查看频谱',
      body: (
        <>
          <p>
            悬停读取频点，单击锁定，横向拖动放大，双击重置。点击 PSD 切换为功率谱密度。修改窗函数、点数和 OSR
            后点击「应用并分析」。在「高级设置」可指定基波、设定带宽、跳过启动段、分段平均或叠加其他数据。点击谐波或杂散的频点可在图中定位。多段平均时，点击「定位最低段」查看
            SNDR 最低的一段，检查后可返回平均结果。
          </p>
        </>
      ),
    },
    {
      title: '动态指标的计算口径',
      body: (
        <>
          <p>
            适用于低通单音测试。每段扣除加权均值，取各段的线性功率平均。频谱按窗的相干增益修正，功率按窗能量修正。基波可选全谱最强峰、带内最强峰或指定频率。默认积分区间为矩形窗中心点，Hann
            和 Hamming 窗 ±2 点，四项和七项 Blackman-Harris 窗分别为 ±4 和 ±7 点。在频谱页，OSR
            只限定积分带宽。
          </p>
          <p>
            SNDR 包含所有带内非基波失真与噪声。SNR 排除指定阶数以内可分离的谐波。THD
            按折叠到带内的指定谐波相对于基波计算。ENOB
            未做输入幅度补偿。多音、信号过弱、非相干或谐波重叠时仅供初筛。
          </p>
        </>
      ),
    },
    {
      title: '多音与互调',
      body: (
        <>
          <p>
            选择「载入双音示例」，检查 1.001 和 1.123 MHz 两条载波及其近端 IMD3。实际测试可自动识别 1–8
            个峰，也可按 Hz 或 Bin 指定载波。 选择「自定义带通」后，点击表中频点可定位折叠产物。合计 IMD
            以全部载波功率为基准。谱线重叠、缺失或接近背景时，合计值显示横线。
          </p>
        </>
      ),
    },
    {
      title: '数字抽取',
      body: (
        <>
          <p>
            可选择任一 FFT 分段，默认处理第一段。多级半带 FIR 支持 2–128
            倍抽取。默认裁掉首尾瞬态，输出时间已补偿群延迟。
            只有相干、周期连续且长度能被倍率整除的记录才适合周期延拓。抽取前后的 SNDR 在相同带宽下比较。
          </p>
        </>
      ),
    },
    {
      title: '静态测量与时域检查',
      body: (
        <>
          <p>
            线性度和直方图共用激励设置。导入数字输出码后选择均匀慢斜坡、正弦或直流，核对位宽和满量程。时域页的框选区间可直接用于
            FFT 或静态分析。打开「工程」可保存包含原始文件的本地工程，也可只导出参数模板。
          </p>
        </>
      ),
    },
    {
      title: '扫描、批量分析与论文绘图',
      body: (
        <>
          <p>
            导入时选择固定采样率或时钟边沿，在「采样延时扫描」比较取样位置。进入「PVT
            批量分析」可复用当前取样和 FFT
            设置，勾选多个工况后送入「论文绘图」。在频谱下方打开「智能诊断」查看依据和复核建议。
          </p>
        </>
      ),
    },
    {
      title: 'SAR ADC 实验室',
      body: (
        <>
          <p>
            从 CDAC
            设计器打开「设计参数」，选择二进制或额外比较拍数。按顺序检查位权、残差、开关电荷与冗余，在数字校准页下载训练和验证示例。训练表需有
            VIN 和每拍 0/1 判决 D1、D2
            等，验证使用独立单音记录。静态指标由行为模型计算。顶部「工程」可保存共享设计及原始输入。
          </p>
        </>
      ),
    },
    {
      title: 'NS-SAR 闭环',
      body: (
        <>
          <p>
            在「架构仿真」切换 EF、CIFF 或混合反馈，比较普通 SAR 和理论噪声。也可从 NTF
            设计器送入零极点，或选择「共享 SAR」接入阵列和校准系数。
            「逐拍回放」可定位最大残差和越界样本。「非理想效应」与「参数扫描」沿用同一设计。请先核对时序和限幅提示，再比较
            SNDR。
          </p>
        </>
      ),
    },
    {
      title: '文献与架构对比',
      body: (
        <>
          <p>
            在性能地图点选 ADC
            类型，再选采样速度与信号带宽范围，匹配的点会高亮。多选时切换到「同时满足」可查混合架构。点彩色圆点核对测量条件，点「重置」清除全部筛选。
          </p>
          <p>
            点「我的 ADC」从已应用的 FFT
            读取设计点，也可手填指标。选择「放大」展开邻近区域，「相近」在全图中高亮同一组记录，「总览」恢复全部筛选结果。完整工程会保存设计点、筛选条件和坐标轴。
          </p>
          <p>
            在 PVT 页勾选工况后点「送入性能地图」，或在地图上点加号，可同时比较最多 6 个设计。点 A–F
            编号切换基准。图下的设计对比表显示各项相对基准的差值和倍率，缺少功耗时保留
            SNDR。点编辑图标可修改或移除对应设计。
          </p>
          <p>
            在文献库切换「NS-SAR 专题」和「ADC 性能表」，从性能记录中选择 2 至 4
            条进行对比。不同论文的测量条件可能不同，请先核对带宽、频率和功耗口径。
          </p>
        </>
      ),
    },
    {
      title: '保存与恢复',
      body: (
        <>
          <p>
            按 Ctrl+S
            查看保存大小。完整工程包含原始文件，精简保存只保留当前采样值、时间戳和设置，模板用于换一份输入继续测量。
            在「管理会话数据」查看波形大小、改名、备份或移除。每次会话可加 8 组波形，可读 v0.4 至 v0.8
            系列工程。数据仅在本机处理，刷新前请保存。
          </p>
        </>
      ),
    },
    {
      title: '外观与快捷操作',
      body: (
        <>
          <p>
            点顶部的月亮或太阳切换外观。在「工作台设置」里可选「跟随系统」，也能收起侧栏或调整控件密度。按
            Ctrl+K 搜索工具，按 Esc 关闭当前对话框。
          </p>
          <p>
            频谱保留深色绘图区，时域波形可单独切换底色。论文绘图和独立分析报告使用便于打印的浅色样式。工作台外观不会改变数据和导出结果。
          </p>
        </>
      ),
    },
    {
      title: '版本与数据',
      body: (
        <>
          <p>
            v{version} ·
            本地单文件版。计算器、架构与误差模型用于早期估算和教学，不能替代晶体管级或流片验证。研究工具收录
            B. Murmann 的{' '}
            <a href="https://github.com/bmurmann/ADC-survey" target="_blank" rel="noreferrer">
              ADC Performance Survey 1997–2026 <ExternalLink />
            </a>{' '}
            公开数据。
            <a
              href="https://www.analog.com/en/resources/app-notes/an-1393.html"
              target="_blank"
              rel="noreferrer"
            >
              动态参数参考 <ExternalLink />
            </a>
          </p>
          <details>
            <summary>项目许可、第三方许可与数据来源</summary>
            <pre>{STUDIO_LICENSES}</pre>
          </details>
        </>
      ),
    },
  ]
}

export function Help({ close }: { close: () => void }) {
  const [topics] = useState(articles)
  const [active, set] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    ref.current?.parentElement?.querySelector('nav [aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [active])
  function go(i: number) {
    const box = ref.current!
    set(i)
    box.scrollTop = (box.children[i] as HTMLElement).offsetTop
  }
  function onScroll() {
    const box = ref.current!
    // A short final section may share the last viewport with the previous one.
    const end = box.scrollTop + box.clientHeight >= box.scrollHeight - 2
    if (end && (box.children[active] as HTMLElement).offsetTop >= box.scrollTop - 2) return
    let i = 0
    while (i < topics.length - 1 && (box.children[i + 1] as HTMLElement).offsetTop <= box.scrollTop + 2) i++
    set(end ? topics.length - 1 : i)
  }
  return (
    <Modal title="使用指南" close={close} wide icon={<BookOpen />}>
      <div className="guide">
        <nav aria-label="指南目录">
          {topics.map(({ title }, i) => (
            <button key={title} aria-current={active === i ? 'location' : undefined} onClick={() => go(i)}>
              {title}
            </button>
          ))}
        </nav>
        <Select
          label="选择指南章节"
          items={topics.map(({ title }, i) => [i, title] as [number, string])}
          value={active}
          change={go}
        />
        <div className="help" ref={ref} tabIndex={0} aria-label="指南正文" onScroll={onScroll}>
          {topics.map(({ title, body }, i) => (
            <section key={title}>
              <h3>
                <span aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                {title}
              </h3>
              {body}
            </section>
          ))}
        </div>
      </div>
    </Modal>
  )
}
