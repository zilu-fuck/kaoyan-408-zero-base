import { useId, useState } from 'react'
import type { ChartData } from '../../types'
import './essays.css'

const colors = ['#356453', '#b27c51', '#7d8c9a']
const textColor = '#252b26'
function labelParts(label: string) {
  const breakAt = label.indexOf('里的')
  return breakAt > 0 && label.length > 8
    ? [label.slice(0, breakAt + 2), label.slice(breakAt + 2)]
    : [label]
}

export function ChartTable({ chart }: { chart: ChartData }) {
  return <div className="table-scroll essay-data-table" tabIndex={0} aria-label="图表数据">
    <table>
      <thead><tr><th scope="col">分类</th>{chart.series.map(series => <th scope="col" key={series.label}>{series.label}</th>)}</tr></thead>
      <tbody>{chart.groups.map((group, index) => <tr key={group}>
        <th scope="row">{group}</th>
        {chart.series.map(series => <td key={series.label}>{series.values[index]}%</td>)}
      </tr>)}</tbody>
    </table>
  </div>
}

export function GroupedBarChartSvg({ chart, withTable = false }: { chart: ChartData; withTable?: boolean }) {
  const id = useId()
  const [selected, setSelected] = useState('')
  const plot = { x: 82, y: 63, width: 594, height: 258 }
  const slot = plot.width / chart.groups.length
  const barWidth = Math.min(chart.series.length === 1 ? 73 : 44, (slot - 34) / chart.series.length - 8)
  const y = (value: number) => plot.y + plot.height * (1 - value / 100)
  return <figure className="essay-figure essay-chart">
    <div className="essay-scroll" tabIndex={0} aria-label="可按方向键横向查看图表">
      <svg viewBox="0 0 720 460" className="essay-illustration" role="group" aria-labelledby={id + '-title ' + id + '-description'}>
        <title id={id + '-title'}>{chart.title}</title>
        <desc id={id + '-description'}>百分比从零至一百。按 Tab 可逐柱读取数值。</desc>
        <defs>
          <pattern id={id + '-stripe'} width="7" height="7" patternTransform="rotate(37)" patternUnits="userSpaceOnUse">
            <path d="M0 0V7" stroke="#fff5e1" strokeWidth="2.4" opacity=".55" />
          </pattern>
          <pattern id={id + '-dots'} width="7" height="7" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.1" fill="#f1f3ec" opacity=".64" />
          </pattern>
        </defs>
        <rect width="720" height="460" rx="15" fill="#fffcf5" />
        <text x="36" y="37" fill={textColor} fontSize="23" fontWeight="700">{chart.title}</text>
        {[0, 20, 40, 60, 80, 100].map(value => <g key={value}>
          <line x1={plot.x} x2={plot.x + plot.width} y1={y(value)} y2={y(value)} stroke={value === 0 ? '#687166' : '#d9d3c5'} strokeWidth={value === 0 ? '1.8' : '1'} strokeDasharray={value === 0 ? undefined : '3 4'} />
          <text x={plot.x - 12} y={y(value) + 5} textAnchor="end" fill="#49584e" fontSize="16">{value}%</text>
        </g>)}
        <line x1={plot.x} x2={plot.x} y1={plot.y} y2={y(0)} stroke="#687166" strokeWidth="1.6" />
        {chart.groups.map((group, groupIndex) => {
          const middle = plot.x + slot * (groupIndex + .5)
          return <g key={group}>
            {labelParts(group).map((part, i) => <text x={middle} y={350 + i * 20} textAnchor="middle" fontSize="17" fill={textColor} key={part}>{part}</text>)}
            {chart.series.map((series, seriesIndex) => {
              const value = series.values[groupIndex]
              const left = middle - ((barWidth + 8) * chart.series.length - 8) / 2 + seriesIndex * (barWidth + 8)
              const label = `${group} · ${series.label} ${value}%`
              const choose = () => setSelected(label)
              const pattern = seriesIndex === 1 ? 'stripe' : seriesIndex === 2 ? 'dots' : undefined
              return <g key={series.label} className="chart-bar" data-selected={selected === label} role="button" aria-label={label} tabIndex={0} onClick={choose}
                onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose() } }}>
                <title>{label}</title>
                <rect x={left} y={y(value)} width={barWidth} height={y(0) - y(value)} fill={colors[seriesIndex]} stroke="#343b35" strokeWidth=".9" />
                {pattern && <rect x={left} y={y(value)} width={barWidth} height={y(0) - y(value)} fill={`url(#${id}-${pattern})`} />}
                <text x={left + barWidth / 2} y={y(value) - 8} textAnchor="middle" fill={textColor} fontSize="17" fontWeight="650">{value}%</text>
                <rect className="chart-focus" x={left - 3} y={y(value) - 24} width={barWidth + 6} height={y(0) - y(value) + 28} rx="4" />
              </g>
            })}
          </g>
        })}
        {chart.series.map((series, index) => {
          const legendWidth = 588 / chart.series.length
          const left = 82 + legendWidth * index
          return <g transform={`translate(${left} 406)`} key={series.label}>
            <rect width="20" height="20" rx="3" fill={colors[index]} />
            {index > 0 && <rect width="20" height="20" rx="3" fill={`url(#${id}-${index === 1 ? 'stripe' : 'dots'})`} />}
            <text x="30" y="15" fill={textColor} fontSize="17">{series.label}</text>
          </g>
        })}
      </svg>
    </div>
    <figcaption>{chart.figcaption}{selected && <span className="chart-selection" aria-live="polite">{selected}</span>}</figcaption>
    {withTable && <details><summary>查看数据表</summary><ChartTable chart={chart} /></details>}
  </figure>
}
