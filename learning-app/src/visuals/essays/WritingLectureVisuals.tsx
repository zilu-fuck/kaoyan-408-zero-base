import { useId } from 'react'
import type { ChartData } from '../../types'
import { ChartTable, GroupedBarChartSvg } from './GroupedBarChartSvg'
import { Illustration, PanelRoom, Student } from './Illustration'

function Manuscript({ x, y, marks = false }: { x: number; y: number; marks?: boolean }) {
  return <g transform={`translate(${x} ${y})`} strokeWidth="1.5">
    <path d="M3 3h102l-4 95H0Z" fill="#e2d6bd" />
    <path d="M0 0h102l-4 92H-3Z" fill="#fffcf5" />
    <path d="M12 14h60" stroke="#606960" strokeWidth="2.8" />
    {[27, 33, 39, 45, 51, 57, 63, 69, 75].map((yy, i) => <path key={yy} d={`M10 ${yy}h${i === 8 ? 48 : 80 - i % 3 * 5}`} stroke="#9d9c8d" strokeWidth="1.8" />)}
    {marks && <path d="M45 25l-1 17m24 11-1 18" stroke="#9a5439" strokeWidth="3.8" />}
  </g>
}

function AudienceDesk({ x, y, expression }: { x: number; y: number; expression: 'frown' | 'listen' }) {
  return <g transform={`translate(${x} ${y})`}>
    <Student x={0} y={0} turn={-1} expression={expression} coat="#9a8a73" bob />
    <Student x={60} y={13} turn={-1} expression={expression} coat="#929c82" />
    <path d="m-30 100 134 14-4 19-133-12Z" fill="#bba589" />
    <path d="m-22 123-2 47m111-38-2 40" stroke="#8d795d" />
  </g>
}

export function SpeechRevisionCartoonSvg() {
  return <Illustration title="演讲改稿，两格漫画"
    description="左格学生在讲台前，听众皱眉，他的稿纸上挤着长长的一段。右格同一学生在这段上用铅笔画两条停顿线，并请同学再听一次。"
    caption="再改一遍">
    <PanelRoom x={24}>
      <path d="M20 326h407" stroke="#c8bfab" strokeWidth="1.5" />
      <Student x={111} y={86} expression="down" coat="#64816f" />
      <path d="m54 178 123 0 19 24H42Z" fill="#b19772" />
      <path d="M48 202h141l-16 117H64Z" fill="#9b8060" />
      <path d="M60 213h117l-10 88H71Z" fill="#b69e7b" strokeWidth="1.65" />
      <path d="M83 223l3 66m67-66-3 66m-46-10 35-1" fill="none" stroke="#8f7658" strokeWidth="1.5" />
      <path d="M132 178v-20l20-24m0 0 12-5" strokeWidth="4.4" fill="none" />
      <path d="M155 131l11-5" strokeWidth="9" />
      <AudienceDesk x={319} y={151} expression="frown" />
      <path d="M157 180q34-24 77-26" fill="none" stroke="#a29882" strokeDasharray="3 5" />
      <Manuscript x={209} y={50} />
      <path d="m305 149 7-7m47 13 10-6" stroke="#8e795d" strokeWidth="1.6" />
    </PanelRoom>
    <PanelRoom x={490}>
      <path d="M20 326h407" stroke="#c8bfab" strokeWidth="1.5" />
      <Student x={115} y={109} expression="focus" coat="#64816f" lean={13} />
      <Student x={326} y={119} turn={-1} expression="listen" coat="#9a8a73" bob lean={-9} />
      <path d="M48 242h356l16 34H30Z" fill="#ddd0b4" />
      <path d="M30 276h390v15H30Z" fill="#a68d6b" />
      <path d="M54 292h13l-5 53H52ZM386 292h13l3 53h-10Z" fill="#b6a17f" />
      <path d="M131 188q-2 18 15 22l51 11 3 16-58-4q-22-2-36-22" fill="#64816f" />
      <Manuscript x={193} y={173} marks />
      <path d="m183 225 17-3 11 3 8 6-4 5-13-2-14 6-8-4Z" fill="#f0dcc6" strokeWidth="1.8" />
      <path d="m205 230 30-23 4 2-27 25-10 2Z" fill="#b2834f" strokeWidth="1.2" />
      <path d="M132 179q11-5 24-2l31 3 17-15q4-1 5 2l-3 10 9-2q5 0 4 4l-11 10-14 3-35 5" fill="#64816f" />
      <path d="m183 181 12-4 13-14q3-2 4 2l-4 11 11-4q4 0 3 4l-10 10-17 7-11-2Z" fill="#f0dcc6" strokeWidth="1.7" />
      <path d="M322 204q-15 12-26 25l-14 6 3 12 20-4q17-9 35-26" fill="#9a8a73" />
      <path d="m164 133 11-6m-8 17 12-1" stroke="#8e795d" strokeWidth="1.6" />
    </PanelRoom>
    <path d="M36 409h888" stroke="#cdc3af" strokeWidth="1" />
  </Illustration>
}

function StudyChair({ x, pack }: { x: number; pack?: string }) {
  return <g transform={`translate(${x} 0)`}>
    <path d="M6 242h43l9 38H-3Z" fill="#aba17e" />
    <path d="M-3 280h61v10H-3Z" fill="#83795e" />
    <path d="M1 291l-3 51m52-51 4 51" strokeWidth="3.8" />
    <path d="M8 224V190q0-9 10-10h19q10 1 11 10v34Z" fill="#bfa683" />
    <path d="M13 195h30m-29 8h28m-28 8h28" stroke="#a48c6b" strokeWidth="1.3" />
    <path d="M10 223v32m36-32 4 31" strokeWidth="3" />
    {pack && <g>
      <path d="M9 278q-10-8-4-26l7-10m29 13q13 4 14 21" fill="none" strokeWidth="4" />
      <path d="M8 269l3-24q1-12 12-13l16 3q10 3 11 15l1 19q-3 9-14 10l-21-2q-7 0-8-8Z" fill={pack} />
      <path d="M20 232q1-8 8-7t9 8m-22 14q8-8 27-1m-24 10 20 2q5 1 5 6l-1 5-26-2Z" fill="none" strokeWidth="1.55" />
      <path d="m36 246 1 5m4 7-1 4" fill="none" stroke="#ece3ce" strokeWidth="1.5" />
    </g>}
  </g>
}

export function StudyRoomCartoonSvg() {
  return <Illustration title="自习室，座已满？"
    description="自习室里四把椅子，三把上有书包，无人坐着。门边有人抱书等候。墙上钟表指向上午十点。"
    caption="座已满？" viewBox="0 0 800 400">
    <rect x="21" y="18" width="758" height="358" rx="9" fill="#fffcf5" />
    <path d="M23 282h754v85q0 7-7 7H30q-7 0-7-7Z" fill="#e8e3d7" stroke="none" />
    <path d="M23 282h754m-754 8h756M83 290l-22 80m152-80-10 80m143-80 5 80m120-80 22 80m109-80 44 80" stroke="#c5bda9" strokeWidth="1.45" />
    <g stroke="#aab19e" strokeWidth="1.6">
      <rect x="57" y="46" width="262" height="122" rx="3" fill="#e7ece5" />
      <path d="M66 55h244v105H66ZM188 56v104M66 108h244m-259 66h274" fill="none" />
      <path d="m78 82 16-17m-15 26 24-24m109 80 27-27m-21 31 13-13m48-49 16-17" fill="none" stroke="#c5d0c2" />
    </g>
    <g transform="translate(455 89)">
      <circle r="33" fill="#e3d7bb" />
      <circle r="27" fill="#fffcf5" strokeWidth="1.2" />
      {Array.from({ length: 12 }, (_, i) => <path key={i} d="M0-23v4" transform={`rotate(${i * 30})`} strokeWidth="1.2" />)}
      <path d="M0 0-16-9M0 0v-21" fill="none" strokeWidth="2.7" />
      <circle r="2.6" fill="#343b35" />
    </g>
    <text x="455" y="141" fill="#565b51" stroke="none" textAnchor="middle" fontSize="15">上午 10:00</text>
    <path d="M629 283V80h112v203m-103-1V88h94v195" fill="#c2ab87" />
    <path d="M639 90h91v191h-91Z" fill="#d7ddd0" />
    <path d="M734 89l35 15v203l-35-24Z" fill="#a88b66" />
    <path d="M741 107l21 9v166l-21-14Z" stroke="#8a7054" strokeWidth="1.55" fill="#b79b78" />
    <path d="m743 208 11 3" strokeWidth="3.8" />
    <Student x={671} y={136} turn={-1} expression="down" coat="#778d81" bob />
    <path d="m646 253 1 45-5 34h18l8-53 9 53h20l-8-57-1-23" fill="#767d67" />
    <path d="M641 332h19l1 7h-28q-1-5 8-7m37 0h18l8 7h-30Z" fill="#514e42" />
    <path d="m632 200 23-11 42 13-18 39-45-12Z" fill="#9b805f" />
    <path d="m640 201 17-8 33 10-4 8-41-8m-6 9 42 12-4 9-38-12" fill="#f2e5ce" strokeWidth="1.35" />
    <path d="M700 205q1 13-10 23l-30 8-5-9 27-12q3-4 4-13" fill="#778d81" />
    <path d="m654 225-13-2-6 6 8 7 14-1" fill="#f0dcc6" strokeWidth="1.6" />
    <path d="M90 216h450l30 30H63Z" fill="#d2c09e" />
    <path d="M63 246h507v12H63Z" fill="#a28b69" />
    <path d="M74 258h15l-3 85H74m473-85h13l4 85h-14" fill="#ac9879" />
    <path d="M109 226h85m41 9h107m61-9h89" fill="none" stroke="#b5a27e" strokeWidth="1.55" />
    <StudyChair x={116} pack="#789487" /><StudyChair x={223} pack="#b48d65" />
    <StudyChair x={330} pack="#8e9aa0" /><StudyChair x={437} />
    <path d="M36 359h721" stroke="#c3baaa" strokeWidth="1.35" />
  </Illustration>
}

const donutColors = ['#356453', '#a87451', '#84929f', '#d4b77d']

function CampusActivitiesSvg({ chart }: { chart: ChartData }) {
  const id = useId()
  const values = chart.series[0].values
  return <figure className="essay-figure essay-chart">
    <div className="essay-scroll" tabIndex={0} aria-label="可按方向键横向查看图表">
      <svg viewBox="0 0 720 420" className="essay-illustration" role="img" aria-labelledby={id + '-title ' + id + '-desc'}>
        <title id={id + '-title'}>{chart.title}</title>
        <desc id={id + '-desc'}>{chart.groups.map((group, index) => `${group}${values[index]}%`).join('，')}</desc>
        <rect width="720" height="420" rx="15" fill="#fffcf5" />
        <text x="35" y="46" fontSize="23" fontWeight="700" fill="#252b26">{chart.title}</text>
        <text x="35" y="75" fontSize="15" fill="#515e55">占受访学生的百分比</text>
        <g transform="translate(220 237) rotate(-90)">
          {values.map((value, index) => <circle key={chart.groups[index]} r="106" fill="none" stroke={donutColors[index]} strokeWidth="65"
            pathLength="100" strokeDasharray={`${value} ${100 - value}`} strokeDashoffset={-values.slice(0, index).reduce((sum, part) => sum + part, 0)} />)}
          {values.map((value, index) => <line key={`${index}-${value}`} x1="73.5" x2="138.5" stroke="#fffcf5" strokeWidth="2.5"
            transform={`rotate(${3.6 * values.slice(0, index).reduce((sum, part) => sum + part, 0)})`} />)}
        </g>
        <text x="220" y="233" textAnchor="middle" fontSize="37" fontWeight="700" fill="#252b26">{chart.figcaption.match(/\d+/u)?.[0] ?? ''}</text>
        <text x="220" y="259" textAnchor="middle" fontSize="16" fill="#515e55">名学生</text>
        {chart.groups.map((group, index) => <g key={group} transform={`translate(429 ${139 + index * 57})`}>
          <rect width="31" height="26" fill={donutColors[index]} rx="4" stroke="#343b35" strokeWidth=".65" />
          <text x="45" y="20" fontSize="21" fill="#252b26">{group}</text>
          <text x="212" y="20" textAnchor="end" fontSize="22" fontWeight="700" fill="#252b26">{values[index]}%</text>
        </g>)}
      </svg>
    </div>
    <figcaption>{chart.figcaption}</figcaption>
    <details><summary>查看数据表</summary><ChartTable chart={chart} /></details>
  </figure>
}

export function WritingLectureVisuals({ id, chart }: { id: string; chart?: ChartData }) {
  switch (id) {
    case 'speech-rewrite': return <SpeechRevisionCartoonSvg />
    case 'vacant-seats': return <StudyRoomCartoonSvg />
    case 'umbrella-returns': return chart ? <GroupedBarChartSvg chart={chart} withTable /> : null
    case 'campus-activities': return chart ? <CampusActivitiesSvg chart={chart} /> : null
    default: return null
  }
}
