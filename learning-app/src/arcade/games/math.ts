import type { MathCode } from '../../types/index.ts';
import type { ArcadeGameDefinition, ArcadeTurn, ArcadeVariant } from '../types.ts';
import { flowParts, flowSubstitution, polarExample, signedLineArea } from '../../visuals/math/math-core.ts';
import { fractionText, piTex } from '../../visuals/math/exact.ts';

const tex = String.raw;

interface MathMethod {
  id: string;
  label: string;
  tex?: string;
  reason?: string;
}

export interface MathCard {
  id: string;
  level: number;
  code?: MathCode;
  title: string;
  prompt: string;
  tex: readonly string[];
  lecture: { id: string; line?: number };
  questionId?: string;
  correctMethod: string;
  methods: readonly [MathMethod, MathMethod, MathMethod, MathMethod];
  transformed: readonly string[];
  result: readonly string[];
  explanation: string;
}

const up = (section: string, line?: number) => ({ id: `math.calc-up.s${section}`, line });
const down = (section: string) => ({ id: `math.calc-down.s${section}` });
const qid = (question: number) => `math.l1.q${question}`;
const variantId = (question: number) => `math.mock.302.q${question}`;

export const mathCards: readonly MathCard[] = [
  {
    id: 'Q1', level: 1, title: '平方差', prompt: '用恒等变形消去分母里的 x−3，再求极限。',
    tex: [tex`\lim_{x\to3}(x^2-9)/(x-3)`], lecture: up('04'), questionId: qid(1),
    correctMethod: 'factor',
    methods: [
      { id: 'factor', label: '分解平方差并约去公共因子' },
      { id: 'zero', label: '直接代入并判为零', reason: '直接代入得到的是 0/0 未定式，不能把它当成零。' },
      { id: 'square', label: '把分子写成平方', tex: tex`(x-3)^2`, reason: '这个平方展开会多出 −6x，原分子没有一次项。' },
      { id: 'differentiate', label: '分子分母分别求导', reason: '洛必达可以求值。本卡练的是用恒等变形消去 x−3，请先分解平方差。' },
    ],
    transformed: [tex`\frac{\cancel{(x-3)}(x+3)}{\cancel{x-3}}=x+3\quad(x\ne3)`], result: ['6'],
    explanation: '极限看 x 靠近 3 时的取值。只要 x 不等于 3，就能约去共同的 x−3。',
  },
  {
    id: 'Q2', level: 1, title: '根式差', prompt: '保持式子的值不变，先消去分子上的根式差。',
    tex: [tex`\lim_{x\to0}(\sqrt{4+x}-2)/x`], lecture: up('04'), questionId: qid(2),
    correctMethod: 'conjugate',
    methods: [
      { id: 'conjugate', label: '分子分母同乘加号共轭', tex: tex`\sqrt{4+x}+2` },
      { id: 'numerator-only', label: '只给分子乘加号共轭', reason: '只乘分子会改变分式的值，分子分母要同时乘同一个非零式子。' },
      { id: 'same-sign', label: '分子分母同乘原减式', reason: '减式乘自身会保留根式的交叉项。需要一加一减才能得到平方差。' },
      { id: 'split-root', label: '把被开方的加法拆开', tex: tex`2+\sqrt{x}`, reason: '根号不能分配到加法的每一项，对负的 x 还会把有定义的式子变成无定义。' },
    ],
    transformed: [tex`\frac{x}{x(\sqrt{4+x}+2)}=1/(\sqrt{4+x}+2)`], result: [tex`1/4`],
    explanation: '乘共轭后，分子变成 (4+x)−4，和分母约去 x，剩下的式子可以直接代入。',
  },
  {
    id: 'Q3', level: 1, title: '正弦基本极限', prompt: '角度用弧度。把分母配成与正弦里的角一致。',
    tex: [tex`\lim_{x\to0}\frac{\sin(3x)}{2x}`], lecture: up('04'), questionId: qid(3),
    correctMethod: 'trig-limit',
    methods: [
      { id: 'trig-limit', label: '配出角度 3x 的基本极限', tex: tex`\frac{\sin(3x)}{3x}` },
      { id: 'drop-three', label: '用一阶等价量 x', tex: tex`\sin(3x)\sim x`, reason: '小角等价于角本身，角是 3x，不能漏掉系数 3。' },
      { id: 'square-small', label: '用二阶等价量', tex: tex`\sin(3x)\sim3x^2`, reason: '正弦在零点附近与角度同阶，是一阶量。' },
      { id: 'degrees', label: '按角度制套基本极限', reason: '基本极限 sin t / t = 1 的 t 用弧度。角度制会多一个换算系数。' },
    ],
    transformed: [tex`\frac{3}{2}\lim_{x\to0}\frac{\sin(3x)}{3x}`], result: [tex`3/2`],
    explanation: '替换分母时要补上比例 3/2。正弦与同一个弧度角的比趋于 1。',
  },
  {
    id: 'Q11', level: 1, title: '洛必达的使用条件', prompt: '用洛必达求值，先交代为什么可以用。',
    tex: [tex`\lim_{x\to0}\frac{\ln(1+x)}{x}`], lecture: up('04'), questionId: qid(11),
    correctMethod: 'verify-lhopital',
    methods: [
      { id: 'verify-lhopital', label: '先验 0/0、去心邻域可导、分母导数非零，再取导数比' },
      { id: 'derivative-of-quotient', label: '对整个商求导', reason: '洛必达比较分子导数和分母导数的比值，整个商的导数是另一个式子。' },
      { id: 'skip-check', label: '跳过条件，直接取导数比', reason: '这里确实能用洛必达，但题目还要求交代未定式、可导和分母导数非零。' },
      { id: 'zero-over-zero', label: '直接把 0/0 看成 1', reason: '两个量都趋于零时，结果取决于它们趋零的快慢，不能把 0/0 当成数值。' },
    ],
    transformed: [tex`\lim_{x\to0}\frac{1/(1+x)}{1}=\lim_{x\to0}\frac{1}{1+x}`], result: ['1'],
    explanation: '分子分母都趋于零，在零点附近可导，分母的导数恒为 1，导数比的极限存在。',
  },
  {
    id: 'Q4', level: 2, title: '分段函数连续', prompt: '让分段函数在 x=2 连续。先列左右函数值衔接的等式。',
    tex: [tex`f(x)=\begin{cases}ax+1&x<2\\x^2+3&x\ge2\end{cases}`], lecture: up('02'), questionId: qid(4),
    correctMethod: 'match-values',
    methods: [
      { id: 'match-values', label: '两段分别代入 2，令左右极限相等', tex: '2a+1=7' },
      { id: 'match-derivatives', label: '只令两段导数相同', reason: '连续看接头处的函数值。斜率相同的两段也可能接不上。' },
      { id: 'drop-x', label: '令 a 加 1 等于右段值', tex: 'a+1=7', reason: '左段是 ax+1，趋于接头 x=2 时还有一个系数 2。' },
      { id: 'change-point', label: '只改点值，不比较左右极限', reason: '若两侧极限不同，只改点上的值仍接不上两段。' },
    ],
    transformed: [tex`2a+1=2^2+3=7`], result: ['a=3'],
    explanation: '接头处的函数值已经取右段的 7。让左段也趋于 7 就能连续。',
  },
  {
    id: 'Q5', level: 2, title: '导数定义', prompt: '按定义求 f 在 1 处的导数。先把差商化到可以取极限。',
    tex: [tex`f(x)=x^2+3x,\quad f'(1)=\,?`], lecture: up('06'), questionId: qid(5),
    correctMethod: 'difference-quotient',
    methods: [
      { id: 'difference-quotient', label: '写差商并约去非零增量 h', tex: tex`\frac{f(1+h)-f(1)}{h}` },
      { id: 'h-zero-first', label: '在原差商里先令 h=0', reason: '差商此时分母为零。先对非零的 h 化简，再令它趋于零。' },
      { id: 'plus-value', label: '把两个函数值相加', tex: 'f(1+h)+f(1)', reason: '差商分子是函数值的变化量，应拿新值减去原值。' },
      { id: 'coordinate-denominator', label: '用横坐标 1 作分母', reason: '分母是横坐标的变化量 h。横坐标 1 只是出发点。' },
    ],
    transformed: [tex`\frac{f(1+h)-f(1)}{h}=\frac{5h+h^2}{h}`, tex`=5+h\quad(h\ne0)`], result: ["f'(1)=5"],
    explanation: '分子展开后有共同因子 h。约去它，差商就能取极限。',
  },
  {
    id: 'U04', level: 2, title: '幂指极限', prompt: '先把幂指式化为一个好处理的乘积，再求原极限。',
    tex: [tex`\lim_{x\to0^+}x^x`], lecture: up('04', 110),
    correctMethod: 'take-log',
    methods: [
      { id: 'take-log', label: '先取对数，让指数乘到对数前', tex: tex`\ln(x^x)=x\ln x` },
      { id: 'lhopital-power', label: '直接对这个幂用洛必达', reason: '洛必达需要相应的商形式。这里先取对数，把指数变成因子。' },
      { id: 'multiply-exponent', label: '把底数与指数相乘', tex: tex`x\cdot x`, reason: '幂与乘积不是同一运算，指数要从对数公式里移到前面。' },
      { id: 'zero-power-zero', label: '把 0⁰ 判成零', reason: '底数和指数同时趋于零时，结果未定。先看指数与底数对数的乘积。' },
    ],
    transformed: [tex`\ln(x^x)=x\ln x=\frac{\ln x}{1/x}\longrightarrow 0`], result: ['e^0=1'],
    explanation: '乘积改写成商后可取导数比 −x，极限为 0。最后用指数还原原来的幂。',
  },
  {
    id: 'U05', level: 2, title: '找回相消的项', prompt: '找出分子里第一个没有抵消的项，再与分母比较。',
    tex: [tex`\lim_{x\to0}\frac{e^x-1-\sin x}{x^2}`], lecture: up('05', 135),
    correctMethod: 'expand-second-order',
    methods: [
      { id: 'expand-second-order', label: '把指数和正弦都展开到二阶' },
      { id: 'first-order-cancel', label: '只留一阶，相消后判极限为零', reason: '分母是二阶。一阶项消掉之后仍应检查二阶项。' },
      { id: 'no-factorial', label: '把指数的二阶系数写成 1', reason: '指数的二阶系数有 2! 作分母，所以是 1/2。' },
      { id: 'sine-square', label: '给正弦补上二阶项', tex: 'x^2/2', reason: '正弦在零点的二阶导数为零，泰勒展开没有二次项。' },
    ],
    transformed: [tex`e^x=1+x+x^2/2+o(x^2)`, tex`\sin x=x+o(x^2)`, tex`e^x-1-\sin x=x^2/2+o(x^2)`], result: [tex`1/2`],
    explanation: '常数和一次项都抵消，只留下指数的二阶项。余项除以 x² 后趋于零。',
  },
  {
    id: 'Q12', level: 3, title: '多项式逐项积分', prompt: '给三个项分别找原函数，并保留积分常数。',
    tex: [tex`\int (6x^2-4x+3)\,dx`], lecture: up('09'), questionId: qid(12),
    correctMethod: 'integrate-terms',
    methods: [
      { id: 'integrate-terms', label: '每项升一幂并除以新指数' },
      { id: 'lower-power', label: '每项降一幂并乘原指数', reason: '降幂并乘原指数是在求导。找原函数要把求导过程倒过来。' },
      { id: 'old-power', label: '升一幂但仍除以旧指数', reason: '求导会乘升幂之后的指数，所以积分时要除以新指数。' },
      { id: 'keep-constant', label: '常数项仍写成 3', reason: '常数的导数是零。要得到常数 3，原函数里应有 3x。' },
    ],
    transformed: [tex`6\frac{x^3}{3}-4\frac{x^2}{2}+3x+C`], result: ['2x^3-2x^2+3x+C'],
    explanation: '逐项求导能还原被积式。积分常数 C 的导数是零。',
  },
  {
    id: 'Q13', level: 3, title: '原函数代端点', prompt: '先取原函数，再用上下限求定积分。',
    tex: [tex`\int_1^3(2x+1)\,dx`], lecture: up('10'), questionId: qid(13),
    correctMethod: 'antiderivative',
    methods: [
      { id: 'antiderivative', label: '原函数在上端的值减去下端的值', tex: 'F(3)-F(1)' },
      { id: 'reverse-endpoints', label: '下端的值减去上端的值', tex: 'F(1)-F(3)', reason: '当前积分是从 1 到 3。下端减上端会把结果的符号翻转。' },
      { id: 'upper-only', label: '只算原函数的上端值', tex: 'F(3)', reason: '原函数在下端的值不为零。只算上端漏掉了它。' },
      { id: 'integrand-endpoints', label: '改算被积函数的端点差', tex: 'f(3)-f(1)', reason: '定积分等于原函数的端点差。这里的被积函数 2x+1 不是原函数。' },
    ],
    transformed: [tex`\Bigl[x^2+x\Bigr]_1^3=12-2`], result: ['10'],
    explanation: '原函数是 x²+x，在 3 和 1 的值分别是 12 和 2。',
  },
  {
    id: 'Q14', level: 3, title: '换元也换边界', prompt: '把括号里的式子换成 u，同时换掉微分和积分上下限。',
    tex: [tex`\int_0^1 2x(1+x^2)^3\,dx`], lecture: up('09'), questionId: qid(14),
    correctMethod: 'substitute-bounds',
    methods: [
      { id: 'substitute-bounds', label: '凑出 d(1+x²)，上下限改用 u 值', tex: 'u=1+x^2' },
      { id: 'old-bounds', label: '换成 u 后仍用 0、1 作上下限', reason: '旧的 0 和 1 是 x 的值。新变量 u 在那里分别等于 1 和 2。' },
      { id: 'half-differential', label: '把微分写成 du=x dx', reason: 'x² 的导数是 2x，所以 du=2x dx。' },
      { id: 'drop-factor', label: '丢掉 2x，只换括号里的部分', reason: '2x dx 要一起变成 du。单独去掉 2x 会改变原积分。' },
    ],
    transformed: [tex`u=1+x^2,\quad du=2x\,dx`, tex`\int_1^2 u^3\,du`], result: [fractionText(flowSubstitution())],
    explanation: '用 x=0、1 分别算出 u=1、2。新的积分上、下限都属于 u。',
  },
  {
    id: 'Q15', level: 3, title: '分部积分降次', prompt: '做一次分部积分，让余下积分里的多项式降一次。',
    tex: [tex`\int_0^1 xe^x\,dx`], lecture: up('09'), questionId: qid(15),
    correctMethod: 'parts-lower-degree',
    methods: [
      { id: 'parts-lower-degree', label: '求导的一边选 x', tex: tex`u=x,\quad dv=e^x\,dx` },
      { id: 'parts-increase', label: '求导的一边选指数函数', tex: tex`u=e^x,\quad dv=x\,dx`, reason: '这也能分部，但余下的积分含 x²，比原来的 x 次数更高。' },
      { id: 'parts-plus', label: '端点乘积加上剩余积分', tex: tex`[uv]_0^1+\int_0^1 v\,du`, reason: '乘积求导有两项，把 v du 移到等式另一边会变成减号。' },
      { id: 'multiply-integrals', label: '拆成两个积分再相乘', reason: '积分能对加减法逐项拆分，乘积一般不能拆成两份积分的乘积。' },
    ],
    transformed: [tex`\Bigl[xe^x\Bigr]_0^1-\int_0^1 e^x\,dx`, tex`=e-(e-1)`], result: [String(flowParts())],
    explanation: 'x 的导数是 1。分部之后只需对指数函数积分。',
  },
  {
    id: 'Q16', level: 4, title: '求总几何面积', prompt: '求图线与 x 轴在这段区间围出的总面积，面积都记正。',
    tex: [tex`y=x-1,\quad 0\le x\le3`], lecture: up('11'), questionId: qid(16),
    correctMethod: 'split-zero',
    methods: [
      { id: 'split-zero', label: '在 x=1 分段，两段分别取正' },
      { id: 'signed-sum', label: '算全段带符号积分', reason: '在横轴下的部分会算成负数，和横轴上的面积发生抵消。' },
      { id: 'absolute-after', label: '先算全段积分，再取绝对值', reason: '两块面积已经在积分里相抵。最后取绝对值不能把抵消的面积找回来。' },
      { id: 'split-two', label: '在 x=2 处换号', reason: '过 x 轴时才换号。直线 x−1 等于零的地方在 1。' },
    ],
    transformed: [tex`-\int_0^1(x-1)\,dx+\int_1^3(x-1)\,dx`], result: [fractionText(signedLineArea().geometric)],
    explanation: '零点左侧在轴下，取负号把那段变成正面积，再加上零点右侧的面积。',
  },
  {
    id: 'Q21', level: 4, title: '矩形上先积 x', prompt: '在给定矩形上积分。固定 y，先对 x 积分。',
    tex: [tex`D=[0,2]\times[0,1]`, tex`\iint_D(x+2y)\,dA`], lecture: down('04'), questionId: qid(21),
    correctMethod: 'inner-x',
    methods: [
      { id: 'inner-x', label: '固定 y，内层让 x 从 0 到 2' },
      { id: 'swap-x-bound', label: '把 x 上界也设成 1', reason: '1 是 y 的上界。矩形的 x 一直走到 2。' },
      { id: 'slanted-x-bound', label: '把 x 上界设为 2−y', reason: '2−y 描述斜边。这里是矩形，固定任意 y 后 x 的上界都是 2。' },
      { id: 'assume-y-one', label: '第一层把 2y 直接写成 2', reason: '第一层 y 暂当参数，仍要在外层走遍 0 到 1。固定 y 不等于把它设为 1。' },
    ],
    transformed: [tex`\int_0^1\int_0^2(x+2y)\,dx\,dy`, tex`=\int_0^1(2+4y)\,dy`], result: ['4'],
    explanation: '固定 y 切出一条水平带。每一条带上，x 都从 0 到 2。',
  },
  {
    id: 'Q22', level: 4, title: '三角形上先积 y', prompt: '对第一象限的三角形积分，先对 y 积分，再对 x 积分。',
    tex: [tex`x\ge0,\quad y\ge0,\quad x+y\le2`, tex`\iint_D y\,dA`], lecture: down('04'), questionId: qid(22),
    correctMethod: 'triangle-y',
    methods: [
      { id: 'triangle-y', label: '固定 x，y 从横轴走到斜边', tex: tex`0\le y\le2-x` },
      { id: 'rectangle', label: '让每条竖线的 y 都取 0 到 2', reason: '那样会算成矩形，包含 x+y 大于 2 的区域。' },
      { id: 'line-y-x', label: '让 y 从 0 到 x', reason: '这把斜边换成了 y=x。原来的斜边是 x+y=2。' },
      { id: 'x-to-two', label: '让 y 从 x 到 2', reason: '竖线应从横轴 y=0 开始，到 y=2−x 为止。' },
    ],
    transformed: [tex`\int_0^2\int_0^{2-x}y\,dy\,dx`, tex`=\frac12\int_0^2(2-x)^2\,dx`], result: [tex`4/3`],
    explanation: '外层的 x 从 0 到 2。固定 x 后，竖线高度由斜边 x+y=2 决定。',
  },
  {
    id: 'Q23', level: 4, title: '极坐标面元', prompt: '在半径为 2 的第一象限圆盘上，用极坐标写出积分。',
    tex: [tex`\iint_D(x^2+y^2)\,dA`], lecture: down('05'), questionId: qid(23),
    correctMethod: 'polar-jacobian',
    methods: [
      { id: 'polar-jacobian', label: '平方和变 r²，面元再乘一个 r，角扫四分之一圈' },
      { id: 'drop-r', label: '面元只用 dr dθ', reason: '极坐标里小格的弧长约为 r dθ，所以面元还要乘 r。' },
      { id: 'full-circle', label: '角度从 0 扫满一整圈', reason: '区域只在第一象限。整圈会把另外三个象限也算进去。' },
      { id: 'radius-four', label: '把半径上界设成 4', reason: '4 是半径的平方，极坐标的 r 本身最大是 2。' },
    ],
    transformed: [tex`r^2\cdot r=r^3`, tex`\int_0^{\pi/2}\int_0^2r^3\,dr\,d\theta`], result: [piTex(polarExample(true).integralPi)],
    explanation: '被积式给 r²，面积小格再给一个 r。第一象限对应 0 到 π/2。',
  },
  {
    id: 'Q24', level: 5, code: '301', title: '等比级数', prompt: '认出首项与公比，用等比级数求和。',
    tex: [tex`5+\frac53+\frac59+\cdots`], lecture: down('06'), questionId: qid(24),
    correctMethod: 'geometric',
    methods: [
      { id: 'geometric', label: '首项取 5，后一项除以前一项求公比', tex: 'r=1/3' },
      { id: 'inverse-ratio', label: '前一项除以后项，公比取 3', reason: '公比是下一项与上一项的比。这里每一步缩小到原来的三分之一。' },
      { id: 'skip-first', label: '把第二项 5/3 当作首项', reason: '序列从 5 开始。把 5/3 当首项会漏算最前面的一项。' },
      { id: 'zero-limit-zero-sum', label: '通项趋零，把总和判成零', reason: '通项趋零只说明后面的单项变小。它不能给出级数的和。' },
    ],
    transformed: [tex`\sum_{n=0}^\infty5(1/3)^n=\frac{5}{1-1/3}`], result: [tex`15/2`],
    explanation: '公比的绝对值小于 1，等比级数的和等于首项除以 1 减公比。',
  },
  {
    id: 'Q25', level: 5, code: '301', title: '幂级数的两个端点', prompt: '确定收敛半径，逐个判断区间端点。',
    tex: [tex`\sum_{n=1}^\infty\frac{(x-1)^n}{n2^n}`], lecture: down('07'), questionId: qid(25),
    correctMethod: 'test-endpoints',
    methods: [
      { id: 'test-endpoints', label: '先得半径 2，再代入两个端点分别检验' },
      { id: 'include-endpoints', label: '找到半径后把两端都包含进去', reason: '比值等于 1 时比值法不判断收敛性。两个端点必须分别代入。' },
      { id: 'reciprocal-radius', label: '看到分母里的 2ⁿ 就取半径 1/2', reason: '每次乘进去的因子是 (x−1)/2。它的绝对值小于 1 等价于离中心不到 2。' },
      { id: 'alternate-right', label: '对右端应用交错级数判别', reason: '右端代入 3 后通项是正的 1/n，属于发散的调和级数。' },
    ],
    transformed: [tex`|x-1|<2`, tex`x=-1:\;\sum_{n=1}^\infty\frac{(-1)^n}{n}`, tex`x=3:\;\sum_{n=1}^\infty\frac{1}{n}`],
    result: ['[-1,3)'],
    explanation: '左端是收敛的交错调和级数，右端是发散的调和级数。',
  },
  {
    id: 'Q27', level: 5, code: '301', title: '线段上的弧长微元', prompt: '沿给定线段做第一型曲线积分。选参数并写对弧长微元。',
    tex: [tex`C:(0,0)\longrightarrow(2,2)`, tex`\int_C(x+y)\,ds`], lecture: down('10'), questionId: qid(27),
    correctMethod: 'arc-length',
    methods: [
      { id: 'arc-length', label: '令 x=y=t，从 0 走到 2，按勾股定理求 ds' },
      { id: 'length-one-axis', label: '把弧长微元写成 ds=dt', reason: 'x 和 y 都改变了 dt，只算一条坐标轴的变化会低估弧长。' },
      { id: 'add-components', label: '水平竖直变化直接相加，取 ds=2dt', reason: '直线走斜边，长度来自勾股定理，不能把两个直角边直接相加。' },
      { id: 'half-segment', label: '令 x=y=t，但只让 t 走到 1', reason: 't=1 到达的是线段中点，原线段终点要走到 (2,2)。' },
    ],
    transformed: [tex`ds=\sqrt{1^2+1^2}\,dt=\sqrt2\,dt`, tex`\int_0^2 2t\sqrt2\,dt`], result: [tex`4\sqrt2`],
    explanation: '横坐标和纵坐标同时以速度 1 沿直线变化，合起来的弧长速度是 √2。',
  },
  {
    id: 'Q29', level: 5, code: '301', title: '斜面上的面积微元', prompt: '求这块平面的真实面积。先把投影的小矩形换成斜面小格。',
    tex: [tex`z=x+2y,\quad D=[0,1]\times[0,2]`, tex`\iint_S 1\,dS`], lecture: down('11'), questionId: qid(29),
    correctMethod: 'surface-area',
    methods: [
      { id: 'surface-area', label: '按平面在 x、y 两向的坡度修正面积', tex: tex`\sqrt{1+1^2+2^2}` },
      { id: 'projection', label: '面积系数取 1', reason: '这只得到水平投影的面积，漏掉了斜面面积比投影更大。' },
      { id: 'slopes-only', label: '面积系数取两项坡度的平方和开根', tex: tex`\sqrt5`, reason: '根号里还有一个来自水平投影的 1，不能只留两项坡度。' },
      { id: 'no-root', label: '面积系数直接取 6', reason: '1+1²+2² 是面积系数的平方。还需要开平方。' },
    ],
    transformed: [tex`dS=\sqrt{1+1^2+2^2}\,dx\,dy`, tex`\int_0^2\int_0^1\sqrt6\,dx\,dy`], result: [tex`2\sqrt6`],
    explanation: '投影面积是 1×2，斜面小格的面积是对应投影小格的 √6 倍。',
  },
  {
    id: 'B1', level: 5, code: '302', title: '指数二阶项 · 变式', prompt: '找出分子里第一个没抵消的项。',
    tex: [tex`\lim_{x\to0}\frac{e^{3x}-1-3x}{x^2}`], lecture: up('05'), questionId: variantId(1),
    correctMethod: 'expand-second-order',
    methods: [
      { id: 'expand-second-order', label: '把 3x 整体代入指数的二阶展开', tex: '(3x)^2/2!' },
      { id: 'first-order-only', label: '只留一阶，抵消后判为零', reason: '分母是二阶，需要再看分子的二阶项。' },
      { id: 'no-square', label: '二阶系数取 3/2', reason: '二阶项要平方整个 3x，系数的 3 也要平方。' },
      { id: 'no-factorial', label: '二阶系数取 9', reason: '指数展开二阶项的分母还有 2!，所以系数是 9/2。' },
    ],
    transformed: [tex`e^{3x}=1+3x+\frac{(3x)^2}{2!}+o(x^2)`, tex`\frac{e^{3x}-1-3x}{x^2}=\frac92+o(1)`], result: [tex`9/2`],
    explanation: '常数和一次项抵消了，二阶项除以 x² 后留下 9/2。',
  },
  {
    id: 'B4', level: 5, code: '302', title: '绝对值分段 · 变式', prompt: '找到绝对值内项的零点，分两段消掉绝对值。',
    tex: [tex`\int_0^3x\lvert x-2\rvert\,dx`], lecture: up('10'), questionId: variantId(4),
    correctMethod: 'split-zero',
    methods: [
      { id: 'split-zero', label: '在 2 分段，左用 2−x、右用 x−2' },
      { id: 'force-positive', label: '整段都用 x−2', reason: 'x 在 2 左边时 x−2 小于零，绝对值要用 2−x。' },
      { id: 'force-negative', label: '整段都用 2−x', reason: 'x 在 2 右边时 x−2 大于零，绝对值要保留 x−2。' },
      { id: 'split-one', label: '在 1 分段取不同符号', reason: '1 不是括号里的零点。只有在 x=2 才换号。' },
    ],
    transformed: [tex`\int_0^2x(2-x)\,dx+\int_2^3x(x-2)\,dx`], result: [tex`8/3`],
    explanation: '两段的被积式都非负。分段积分各得到 4/3，加起来就是 8/3。',
  },
  {
    id: 'B17', level: 5, code: '302', title: '分部降幂递推 · 变式', prompt: '对 n≥1 做一次分部积分，写出降幂递推，并求 J₂、J₃。',
    tex: [tex`J_n=\int_0^1 x^n e^{2x}\,dx`], lecture: up('09'), questionId: variantId(17),
    correctMethod: 'recurrence-parts',
    methods: [
      { id: 'recurrence-parts', label: '对 xⁿ 求导，对指数函数积分，扣掉降幂余项', tex: tex`v=\tfrac12 e^{2x}` },
      { id: 'add-lower', label: '分部后把降幂余项加起来', reason: '分部积分公式是端点乘积减去余下的积分。' },
      { id: 'drop-half', label: '把指数函数的原函数直接取成自身', reason: 'e²ˣ 求导会带出 2，所以积分得到它的一半。' },
      { id: 'drop-boundary', label: '只写降幂项，丢掉端点乘积', reason: '下端 xⁿ 在 n≥1 时等于零，但上端 x=1 的乘积是 e²/2，不能丢。' },
    ],
    transformed: [tex`J_n=\Bigl[\tfrac12 x^n e^{2x}\Bigr]_0^1-\tfrac n2J_{n-1}`],
    result: [tex`J_n=\frac{e^2}{2}-\frac n2J_{n-1}`, tex`J_2=\frac{e^2-1}{4}`, tex`J_3=\frac{e^2+3}{8}`],
    explanation: '从 J₀=(e²−1)/2 出发，端点项始终为 e²/2，再减去前一项的 n/2 倍。',
  },
  {
    id: 'B20', level: 5, code: '302', title: '两条曲线的夹域 · 变式', prompt: '在第一象限所围区域先积 y、再积 x。先确定竖切的上下边界。',
    tex: [tex`y=x^3,\quad x=y^3`, tex`\iint_D(x+y)\,dA`], lecture: down('04'), questionId: variantId(20),
    correctMethod: 'cubic-boundaries',
    methods: [
      { id: 'cubic-boundaries', label: '固定 x，从三次函数走到立方根', tex: tex`x^3\le y\le\sqrt[3]{x}` },
      { id: 'line-as-lower', label: '用直线 y=x 作下界', reason: '下边是 y=x³。把直线作为下界，会少算下边与直线之间的面积。' },
      { id: 'line-as-upper', label: '用直线 y=x 作上界', reason: '上边由 x=y³ 解得 y=∛x。用直线作上界会漏掉靠上的部分。' },
      { id: 'reverse-y', label: '从立方根积到三次函数', reason: 'x 在 0 和 1 之间时，立方根在上，三次函数在下。互换界限会反转积分符号。' },
    ],
    transformed: [tex`\int_0^1\int_{x^3}^{\sqrt[3]{x}}(x+y)\,dy\,dx`], result: [tex`16/35`],
    explanation: '两曲线交于 (0,0) 与 (1,1)。在这两点之间，立方根比三次函数高。',
  },
];

const levelTitles = ['极限引线', '导数与展开', '积分线路', '面积与积分域', '分卷拆弹'];
export const MATH_CARD_TIME = 10_000;
export const MATH_CARDS_PER_RUN = 4;
export type MathMode = 'standard' | 'calm';

export interface MathRun {
  mathCode: MathCode;
  level: number;
  seed: number;
  mode: MathMode;
  cursor: number;
  phase: 'play' | 'solved' | 'complete';
  struck: boolean;
  score: number;
  streak: number;
  deadline: number;
  lastMethodId?: string;
}

export type MathAction = { type: 'choose'; methodId: string; elapsed: number }
  | { type: 'timeout' | 'next'; elapsed: number }
  | { type: 'mode'; mode: MathMode; elapsed: number };

export function mathCardsFor(mathCode: MathCode, level?: number) {
  return mathCards.filter(card => (!card.code || mathCode === card.code) && (level === undefined || level === card.level));
}

function shuffle<T>(values: readonly T[], seed: number) {
  const ordered = [...values];
  let random = seed >>> 0;
  for (let index = ordered.length - 1; index > 0; index--) {
    random = (Math.imul(random, 1_664_525) + 1_013_904_223) >>> 0;
    const picked = Math.floor(random / 0x100000000 * (index + 1));
    [ordered[index], ordered[picked]] = [ordered[picked], ordered[index]];
  }
  return ordered;
}

export function mathMethodsFor(card: MathCard, seed: number) {
  let salt = 0;
  for (const character of card.id) salt = Math.imul(salt, 31) + character.charCodeAt(0);
  return shuffle(card.methods, seed ^ salt);
}

export function createMathRun(level: number, seed: number, mathCode: MathCode = '301', mode: MathMode = 'standard'): MathRun {
  if (!Number.isInteger(level) || level < 1 || level > levelTitles.length) throw new RangeError('这关不存在。');
  return { mathCode, level, seed: seed >>> 0, mode, cursor: 0, phase: 'play', struck: false, score: 0, streak: 0, deadline: MATH_CARD_TIME };
}

export function currentMathCard(state: MathRun): MathCard {
  return shuffle(mathCardsFor(state.mathCode, state.level), state.seed)[state.cursor];
}

export function mathTimerRunning(state: MathRun) {
  return state.phase === 'play' && state.mode === 'standard' && !state.struck;
}

export function stepMath(level: number, state: MathRun, action: MathAction): ArcadeTurn<MathRun> {
  const ignore: ArcadeTurn<MathRun> = { state, kind: 'ignore', message: '' };
  if (state.phase === 'complete' || state.level !== level || !Number.isFinite(action.elapsed) || action.elapsed < 0) return ignore;
  if (action.type === 'mode') {
    if (state.mode === action.mode) return ignore;
    return {
      state: { ...state, mode: action.mode, deadline: action.elapsed + MATH_CARD_TIME },
      kind: 'notice', message: action.mode === 'calm' ? '舒缓模式已开启。' : '标准模式已开启。',
    };
  }
  if (action.type === 'next') {
    if (state.phase !== 'solved') return ignore;
    if (state.cursor === MATH_CARDS_PER_RUN - 1) return {
      state: { ...state, phase: 'complete' }, kind: 'complete', message: `四张牌已拆完，共 ${state.score} 分。`, optimal: state.score === 100,
    };
    return {
      state: { ...state, cursor: state.cursor + 1, phase: 'play', struck: false, lastMethodId: undefined, deadline: action.elapsed + MATH_CARD_TIME },
      kind: 'notice', message: '',
    };
  }
  if (state.phase !== 'play') return ignore;

  const card = currentMathCard(state);
  const expired = mathTimerRunning(state) && action.elapsed >= state.deadline;
  if (expired) return {
    state: { ...state, struck: true, streak: 0 }, kind: 'mistake', message: `10 秒到了。${card.explanation} 拍中正确方法可继续。`,
  };
  if (action.type !== 'choose') return ignore;

  const method = card.methods.find(item => item.id === action.methodId);
  if (!method) return ignore;
  if (method.id !== card.correctMethod) return {
    state: { ...state, struck: true, streak: 0, lastMethodId: method.id },
    kind: state.struck ? 'notice' : 'mistake', message: method.reason ?? '',
  };
  const streak = state.struck ? 0 : state.streak + 1;
  const points = streak * 10;
  return {
    state: { ...state, phase: 'solved', score: state.score + points, streak, lastMethodId: method.id },
    kind: 'advance', message: points ? `拆除成功，+${points} 分。${card.explanation}` : `拆除成功。${card.explanation}`,
  };
}

function codeFor(variant?: ArcadeVariant): MathCode {
  return variant && 'mathCode' in variant ? variant.mathCode : '301';
}

function canResumeMath(level: number, board: unknown, variant?: ArcadeVariant) {
  if (!board || typeof board !== 'object') return false;
  const state = board as MathRun;
  return state.level === level && state.mathCode === codeFor(variant) && Number.isInteger(state.seed) &&
    Number.isInteger(state.cursor) && state.cursor >= 0 && state.cursor < MATH_CARDS_PER_RUN &&
    ['play', 'solved', 'complete'].includes(state.phase) && ['standard', 'calm'].includes(state.mode) &&
    typeof state.struck === 'boolean' && Number.isFinite(state.deadline) &&
    Number.isInteger(state.score) && state.score >= 0 && state.score <= 100 &&
    Number.isInteger(state.streak) && state.streak >= 0 && state.streak <= MATH_CARDS_PER_RUN;
}

export const mathGame: ArcadeGameDefinition<MathRun, MathAction> = {
  levels: levelTitles.map(title => ({ title, goal: '辨认四张式子的第一步。', lectures: [], questions: [], solution: '' })),
  create: (level, seed, variant) => createMathRun(level, seed, codeFor(variant)),
  canResume: canResumeMath,
  step: stepMath,
  recap(_level, state) {
    const card = currentMathCard(state);
    const method = card.methods.find(item => item.id === state.lastMethodId);
    const correct = card.methods.find(item => item.id === card.correctMethod)!;
    return {
      lectures: [card.lecture],
      questions: card.questionId ? [card.questionId] : [],
      tutorPrompt: `${card.prompt} ${card.tex.map(line => `$${line}$`).join(' ')}`,
      userAnswer: method?.label,
      solution: `先选「${correct.label}」。${card.explanation}`,
    };
  },
};
