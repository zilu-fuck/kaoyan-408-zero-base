const chartSources = {
  'advice-channels': {
    title: '课表咨询的首次联系方式',
    figcaption: '每年各 1,000 次课表咨询，每次只计一种首次联系方式。',
    header: ['First contact channel', '2021', '2023', '2025'],
    rows: [
      ['Visit to the desk', '50%', '38%', '28%'],
      ['Email', '35%', '32%', '27%'],
      ['Online chat', '15%', '30%', '45%'],
      ['Total', '100%', '100%', '100%'],
    ],
    sample: /每年各有 1,000 次咨询，每次只计一种首次联系方式/,
  },
  'seat-preference': {
    title: '最想使用的座位',
    figcaption: '每年各调查 100 名学生，每人只选一种。两次受访者可能不同。',
    header: ['最想使用的座位', '2023年', '2026年'],
    rows: [
      ['开放阅览室里的书桌', '50%', '40%'],
      ['小组学习室里的学习桌', '35%', '35%'],
      ['独立小隔间里的书桌', '15%', '25%'],
    ],
    sample: /在2023年和2026年各问了100名学生，每人只选一种最想使用的学习座位。两次受访者可能不同/,
  },
  'umbrella-returns': {
    title: '校园共享雨伞按时归还率',
    figcaption: '每年各记录 200 次借伞。按时指在约定当天闭馆前归还。',
    header: ['柱子对应年份', '记录的借伞次数', '按时归还率'],
    rows: [['2022', '200', '54%'], ['2023', '200', '68%'], ['2024', '200', '82%']],
    sample: /每一年各记录 200 次借伞，按时归还指在约定当天闭馆前归还/,
  },
  'campus-activities': {
    title: '在校内有空闲的一小时，你首选什么活动？',
    figcaption: '共调查 400 名学生，每人只选一种活动。',
    header: ['扇区对应选项', '人数占比'],
    rows: [['Take a walk', '40%'], ['Read', '30%'], ['Play a sport', '20%'], ['Other activities', '10%'], ['合计', '100%']],
    sample: /调查 400 名学生，问“在校内有空闲的一小时，你首选什么活动？”每人只选一项/,
  },
}

function tableCells(line) {
  return line?.startsWith('|') ? line.trim().slice(1, -1).split('|').map(cell => cell.trim()) : []
}

export function compileChart(id, sourceText) {
  const config = chartSources[id]
  if (!config) throw new Error(`未知配图 ${id}`)
  const lines = sourceText.split(/\r?\n/)
  const headerAt = lines.findIndex(line => tableCells(line)[0] === config.header[0])
  const fail = reason => {
    throw new Error(`chart ${id} L${headerAt + 1}：图表百分比、样本和原表校对失败（${reason}）`)
  }
  if (headerAt < 1) fail('缺少原表')
  const header = tableCells(lines[headerAt])
  if (JSON.stringify(header) !== JSON.stringify(config.header)) fail('列名不匹配')
  if (!config.sample.test(lines.slice(headerAt - 4, headerAt).join('\n'))) fail('题面样本说明不匹配')
  if (tableCells(lines[headerAt + 1]).some(cell => !/^:?-+:?$/.test(cell))) fail('缺少表格分隔线')
  const rows = []
  for (let i = headerAt + 2; lines[i]?.startsWith('|'); i += 1) rows.push(tableCells(lines[i]))
  if (JSON.stringify(rows) !== JSON.stringify(config.rows)) fail('原表行或数值变动')
  const percent = value => Number(value.slice(0, -1))
  const { title, figcaption } = config
  switch (id) {
    case 'advice-channels':
      return {
        title, figcaption, groups: header.slice(1),
        series: rows.slice(0, -1).map(([label, ...values]) => ({ label, values: values.map(percent) })),
      }
    case 'seat-preference':
      return {
        title, figcaption, groups: rows.map(row => row[0]),
        series: header.slice(1).map((label, index) => ({ label, values: rows.map(row => percent(row[index + 1])) })),
      }
    case 'umbrella-returns':
      return {
        title, figcaption, groups: rows.map(row => row[0]),
        series: [{ label: '按时归还率', values: rows.map(row => percent(row[2])) }],
      }
    case 'campus-activities':
      return {
        title, figcaption, groups: ['散步', '阅读', '运动', '其他'],
        series: [{ label: '人数占比', values: rows.slice(0, -1).map(row => percent(row[1])) }],
      }
  }
}
