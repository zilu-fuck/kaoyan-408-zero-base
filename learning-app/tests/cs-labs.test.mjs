import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as core from '../src/visuals/cs/cs-core.ts'

test('指针 · 改值与改地址、先连后断与丢失后继链', () => {
  assert.deepEqual(core.pointerVariableTrace(), [
    { values: { x: 7, y: 42 }, target: 'x', address: 0x1000, dereference: 7 },
    { values: { x: 19, y: 42 }, target: 'x', address: 0x1000, dereference: 19 },
    { values: { x: 19, y: 42 }, target: 'y', address: 0x1004, dereference: 42 },
  ])
  const [initial, connected, inserted] = core.listInsertionTrace('connect-first')
  assert.deepEqual(initial.reachable, ['A', 'B', 'C'])
  assert.equal(connected.links.A, connected.links.S)
  assert.deepEqual(inserted.reachable, ['A', 'S', 'B', 'C'])
  assert.deepEqual(inserted.orphans, [])
  assert.equal(inserted.loop, null)
  const [, disconnected, looped] = core.listInsertionTrace('overwrite-first')
  assert.deepEqual(disconnected.orphans, ['B', 'C'])
  assert.equal(disconnected.loop, null)
  assert.equal(looped.links.S, 'S')
  assert.equal(looped.loop, 'S')
  assert.deepEqual(looped.orphans, ['B', 'C'])
})

test('补码 · 256 个字的位权、极值、原码和反码', () => {
  for (let word = 0; word < 256; word++) {
    const byte = core.describeSignedByte(word)
    const weighted = [...byte.bits].reduce((sum, bit, index) => sum + Number(bit) * core.signedByteWeights[index], 0)
    assert.equal(weighted, byte.signed)
    assert.equal(byte.unsigned, parseInt(byte.bits, 2))
    assert.equal(byte.unsigned, parseInt(byte.hex, 16))
  }
  assert.deepEqual(core.describeSignedByte(255), {
    signed: -1, unsigned: 255, hex: '0xFF', bits: '11111111', signMagnitude: '10000001', onesComplement: '11111110', signPair: '11',
  })
  assert.equal(core.describeSignedByte(127).signed, 127)
  assert.equal(core.describeSignedByte(128).signed, -128)
  assert.equal(core.describeSignedByte(128).signMagnitude, null)
  assert.equal(core.describeSignedByte(128).onesComplement, null)
  assert.throws(() => core.describeSignedByte(256), RangeError)
})

test('补码 · 双符号位对全部 65,536 对操作数正确指示溢出', () => {
  for (let left = -128; left <= 127; left++) {
    for (let right = -128; right <= 127; right++) {
      const sum = left + right
      const pair = sum > 127 ? '01' : sum < -128 ? '10' : sum < 0 ? '11' : '00'
      const result = core.addSignedBytes(left, right)
      assert.equal(result.sum, sum)
      assert.equal(result.signPair, pair)
      assert.equal(result.overflow, sum > 127 || sum < -128)
      assert.equal(result.word, (sum + 256) % 256)
    }
  }
  assert.equal(core.describeSignedByte(core.addSignedBytes(90, 60).word).signed, -106)
  assert.equal(core.describeSignedByte(core.addSignedBytes(-90, -60).word).signed, 106)
})

test('循环队列 · 留一格、FIFO 顺序和双指针回绕', () => {
  const empty = core.createCircularQueue()
  const full = core.fillCircular(empty)
  assert.equal(core.circularQueueLength(full), 5)
  assert.deepEqual(full.slots, [1, 2, 3, 4, 5, null])
  assert.equal(core.circularQueueFull(full), true)
  assert.equal(core.enqueueCircular(full), full)
  assert.equal(core.dequeueCircular(empty), empty)
  let queue = core.enqueueCircular(core.dequeueCircular(full))
  assert.deepEqual([queue.front, queue.rear], [1, 0])
  assert.equal(core.circularQueueFull(queue), true)
  for (let expected = 2; expected <= 6; expected++) {
    assert.equal(queue.slots[queue.front], expected)
    queue = core.dequeueCircular(queue)
  }
  assert.deepEqual([queue.front, queue.rear, core.circularQueueLength(queue)], [0, 0, 0])
  assert.equal(core.circularQueueFull(core.enqueueCircular(core.createCircularQueue(2))), true)
  assert.throws(() => core.createCircularQueue(1), RangeError)
})

test('地址翻译 · 卷一 Q44 专用快表、位切分、三次 Cache 缺失、一次缺页', () => {
  let memory = core.createVmHierarchy()
  const results = core.vmQ44Addresses.map(address => {
    const access = core.simulateVmAccess(memory, address)
    memory = access.nextState
    return access
  })
  assert.deepEqual(results.map(item => [item.vpn, item.pageOffset, item.tlbHit]), [
    [0x12, 0xc4, true], [0x2a, 0xc7, false], [0x12, 0xc8, true], [0x3b, 0xc0, false],
  ])
  assert.deepEqual(results.slice(0, 3).map(item => [item.physicalAddress, item.tag, item.cacheSet, item.blockOffset, item.cacheHit, item.evictedTag]), [
    [0x09c4, 19, 4, 4, false, undefined], [0x0dc7, 27, 4, 7, false, 19], [0x09c8, 19, 4, 8, false, 27],
  ])
  const fault = results[3]
  assert.equal(fault.resident, false)
  assert.equal(fault.knownPage, true)
  assert.equal(fault.physicalAddress, undefined)
  assert.equal(fault.cacheHit, undefined)
  assert.equal(fault.nextState, results[2].nextState)
  assert.deepEqual(memory.tlb, { 0x12: 0x09, 0x2a: 0x0d })
  assert.deepEqual(memory.cache[4], [19])
})

test('地址翻译 · 两路组相联同时保留两块、命中后更新 LRU', () => {
  let memory = core.createVmHierarchy(2)
  const outcomes = [...core.vmQ44Addresses, 0x1244].map(address => {
    const access = core.simulateVmAccess(memory, address)
    memory = access.nextState
    return access
  })
  assert.deepEqual(outcomes.map(item => item.cacheHit), [false, false, true, undefined, false])
  assert.deepEqual(outcomes[2].previousTags, [19, 27])
  assert.deepEqual(outcomes[2].nextState.cache[4], [27, 19])
  assert.equal(outcomes[4].evictedTag, 27)
  assert.deepEqual(memory.cache[4], [19, 18])
  assert.equal(core.parseVmAddress(' 012c '), 0x012c)
  assert.equal(core.parseVmAddress('0x0000'), 0)
  assert.equal(core.parseVmAddress('0xFFFF'), 65535)
  assert.equal(core.parseVmAddress('0x10000'), null)
  assert.equal(core.parseVmAddress('0xZZ'), null)
})

test('408 注册表 · 12 个挂载 ID 唯一绑定 12 个独立 SVG 实验室', async () => {
  const dir = new URL('../src/visuals/cs/', import.meta.url)
  const registry = await readFile(new URL('registry.ts', dir), 'utf8')
  const annotations = JSON.parse(await readFile(new URL('../content/annotations/cs-visuals.json', import.meta.url), 'utf8'))
  const map = registry.match(/export const csLabComponents:[^\n]+\{\r?\n([\s\S]*?)\r?\n\}/)[1]
  const bindings = [...map.matchAll(/^\s+'(cs-[\w-]+)': (\w+),$/gm)].map(([, id, component]) => [id, component])
  assert.equal(bindings.length, 12)
  assert.deepEqual(bindings.map(([id]) => id).sort(), annotations.cs.map(({ id }) => id).sort())
  assert.equal(new Set(bindings.map(([, component]) => component)).size, 12)
  assert.doesNotMatch(registry, /CsVisualPreview/)
  for (const [, component] of bindings) {
    assert.ok(registry.includes(`import { ${component} } from './${component}'`))
    const source = await readFile(new URL(`${component}.tsx`, dir), 'utf8')
    assert.ok(source.includes(`export function ${component}(`))
    assert.match(source, /<CsSvg\b/)
  }
})


test('408 DS04 四种遍历按讲义的左右子树输出，层序保留真实队列', () => {
  const expected = { pre: 'ABDCE', in: 'BDAEC', post: 'DBECA', level: 'ABCDE' };
  for (const [order, sequence] of Object.entries(expected)) {
    assert.equal(core.traceTreeTraversal(order).map(step => step.node).join(''), sequence);
  }
  assert.deepEqual(core.traceTreeTraversal('in')[1].stack, ['A', 'B', 'D']);
  assert.deepEqual(core.traceTreeTraversal('level').map(step => step.queue.join('')), ['BC', 'CD', 'DE', 'E', '']);
});

test('408 DS08 Prim 从 D 跨边，Kruskal 在 AC 形成环时跳过，两者最小总权均为 8', () => {
  const prim = core.traceMinimumSpanningTree('prim');
  assert.deepEqual(prim.map(step => step.edge.id), ['CD', 'BC', 'AB']);
  assert.deepEqual(prim.map(step => step.total), [5, 7, 8]);
  assert.deepEqual(prim[0].connected, ['D', 'C']);
  const kruskal = core.traceMinimumSpanningTree('kruskal');
  assert.deepEqual(kruskal.map(step => [step.edge.id, step.accepted]), [['AB', true], ['BC', true], ['AC', false], ['CD', true]]);
  assert.deepEqual(kruskal.map(step => step.total), [1, 3, 3, 8]);
  assert.equal(kruskal.at(-1).selected.length, 3);
});

test('408 卷一 Q1 经过删除标记找到 15，插入 22 查重后复用槽 2', () => {
  const table = core.q1HashTable;
  const find = core.traceHashProbing(table, 'find', 15);
  assert.deepEqual(find.map(step => step.index), [1, 2, 3]);
  assert.deepEqual(find.map(step => step.result), ['occupied', 'marked', 'found']);
  const insert = core.traceHashProbing(table, 'insert', 22);
  assert.deepEqual(insert.map(step => step.index), [1, 2, 3, 4]);
  assert.equal(insert.at(-1).firstDeleted, 2);
  assert.equal(insert.at(-1).target, 2);
  assert.deepEqual(insert.at(-1).table, [null, 8, 22, 15, null, null, null]);
  assert.equal(table[2], 'deleted');
});

test('408 散列处理重复键、删除重查、负键、回绕和满表上限', () => {
  const { q1HashTable: table, traceHashProbing: trace } = core;
  assert.equal(trace(table, 'insert', 15).at(-1).result, 'duplicate');
  const removed = trace(table, 'delete', 8).at(-1).table;
  assert.equal(removed[1], 'deleted');
  assert.equal(trace(removed, 'find', 15).at(-1).result, 'found');
  assert.equal(trace(removed, 'find', 8).at(-1).result, 'missing');
  assert.equal(trace(table, 'insert', -1)[0].target, 6);
  const wrap = trace([3, 4, 5], 'insert', 8);
  assert.deepEqual(wrap.map(step => step.index), [2, 0, 1]);
  assert.equal(wrap.at(-1).result, 'full');
  const reuse = trace([3, 'deleted', 5], 'insert', 8);
  assert.equal(reuse.at(-1).target, 1);
  assert.deepEqual(reuse.at(-1).table, [3, 8, 5]);
});

test('408 五级流水线精确对齐 RAW/Load-Use 的各级、气泡和转发位置', () => {
  const cases = [
    ['alu', false, 8, [4, 5], null], ['load', false, 8, [4, 5], null],
    ['alu', true, 6, [], { fromCycle: 3, toCycle: 4 }], ['load', true, 7, [4], { fromCycle: 4, toCycle: 5 }],
  ];
  for (const [scenario, forwarding, cycles, bubbles, path] of cases) {
    const result = core.simulatePipelineHazard(scenario, forwarding);
    assert.equal(result.cycles, cycles);
    assert.deepEqual(result.bubbleCycles, bubbles);
    assert.deepEqual(result.forwarding, path);
    assert.equal(result.speedup, 10 / cycles);
    assert.deepEqual(result.producer.map(cell => [cell.cycle, cell.stage]), [[1, 'IF'], [2, 'ID'], [3, 'EX'], [4, 'MEM'], [5, 'WB']]);
    assert.deepEqual(result.consumer.map(cell => [cell.cycle, cell.stage]), [
      [2, 'IF'], [3, 'ID'], ...bubbles.map(cycle => [cycle, 'STALL']), [cycles - 2, 'EX'], [cycles - 1, 'MEM'], [cycles, 'WB'],
    ]);
  }
});

test('408 OS12 讲义序列的四种算法逐步算出缺页数、帧内容和缺页率', () => {
  const cases = { OPT: [5, [5, 2, 3]], FIFO: [5, [4, 5, 3]], LRU: [6, [5, 4, 2]], CLOCK: [5, [4, 2, 5]] };
  for (const [algorithm, [misses, finalFrames]] of Object.entries(cases)) {
    const trace = core.simulatePageReplacement(core.os12PageReferences, 3, algorithm);
    assert.equal(trace.misses, misses);
    assert.equal(trace.hits, 7 - misses);
    assert.equal(trace.rate, misses / 7);
    assert.deepEqual(trace.steps.slice(0, 3).map(step => step.hit), [false, false, false]);
    assert.equal(trace.steps[3].hit, true);
    assert.deepEqual(trace.steps.at(-1).frames, finalFrames);
  }
  assert.throws(() => core.simulatePageReplacement([1], 0, 'OPT'), RangeError);
});

test('408 CLOCK 命中不挪指针，缺页环扫清位再替换，FIFO 复现 Belady 反常', () => {
  const clock = core.simulatePageReplacement(core.os12PageReferences, 3, 'CLOCK').steps;
  assert.equal(clock[3].pointer, 0);
  assert.deepEqual(clock[3].bits, [1, 1, 1]);
  assert.deepEqual(clock[4].cleared, [0, 1, 2]);
  assert.equal(clock[4].evicted, 1);
  assert.equal(clock[4].pointer, 1);
  assert.deepEqual(clock[4].bits, [1, 0, 0]);
  assert.equal(clock[5].hit, true);
  assert.equal(clock[5].pointer, 1);
  assert.deepEqual(clock[6].bits, [1, 0, 1]);
  assert.equal(core.simulatePageReplacement(core.beladyPageReferences, 3, 'FIFO').misses, 9);
  assert.equal(core.simulatePageReplacement(core.beladyPageReferences, 4, 'FIFO').misses, 10);
});

test('IEEE 754 decodes the classic binary32 examples and exact 0.1 rounding', () => {
  const examples = [
    [0x3f800000, 1, 0, 127], [0xbf400000, -0.75, 1, 126], [0x40d00000, 6.5, 0, 129],
  ]
  for (const [word, expected, sign, exponent] of examples) {
    const decoded = core.decodeFloat32(word)
    assert.equal(core.float32Word(expected), word)
    assert.deepEqual([decoded.value, decoded.sign, decoded.exponent, decoded.kind], [expected, sign, exponent, 'normal'])
  }
  const rounded = core.decodeFloat32(core.float32Word(0.1))
  assert.equal(rounded.hex, '0x3DCCCCCD')
  assert.equal(rounded.value, Math.fround(0.1))
  assert.equal(rounded.exactDecimal, '0.100000001490116119384765625')
  assert.equal(core.flipFloat32Bit(0x40d00000, 0), 0xc0d00000)
  assert.equal(core.flipFloat32Bit(0x7f800000, 31), 0x7f800001)
})

test('IEEE 754 handles subnormals, signed zero, infinities and NaN payloads', () => {
  const minimum = core.decodeFloat32(1)
  assert.equal(minimum.kind, 'subnormal')
  assert.equal(minimum.value, 2 ** -149)
  assert.equal(core.decodeFloat32(0x7fffff).value, 2 ** -126 - 2 ** -149)
  assert.equal(core.decodeFloat32(0x800000).value, 2 ** -126)
  assert.equal(core.decodeFloat32(0x7f7fffff).value, (2 ** 24 - 1) * 2 ** 104)
  const negativeZero = core.decodeFloat32(0x80000000)
  assert.equal(negativeZero.kind, 'zero')
  assert.ok(Object.is(negativeZero.value, -0))
  assert.equal(negativeZero.exactDecimal, '-0')
  assert.equal(core.decodeFloat32(0xff800000).value, -Infinity)
  assert.equal(core.decodeFloat32(0x7f800000).value, Infinity)
  assert.equal(core.decodeFloat32(0x7f800001).kind, 'nan')
  assert.ok(Number.isNaN(core.decodeFloat32(0xffc00000).value))
})

test('FCFS, nonpreemptive SJF and RR compute completion and mean turnaround', () => {
  const fcfs = core.scheduleCpu(core.cpuDemoJobs, 'FCFS')
  const sjf = core.scheduleCpu(core.cpuDemoJobs, 'SJF')
  const rr = core.scheduleCpu(core.cpuDemoJobs, 'RR')
  assert.deepEqual(fcfs.metrics.map(row => row.finish), [5, 8, 9])
  assert.deepEqual(sjf.metrics.map(row => row.finish), [5, 9, 6])
  assert.deepEqual(rr.timeline.map(({ id, start, end }) => [id, start, end]), [
    ['甲', 0, 2], ['乙', 2, 4], ['丙', 4, 5], ['甲', 5, 7], ['乙', 7, 8], ['甲', 8, 9],
  ])
  assert.deepEqual(rr.metrics.map(row => row.finish), [9, 8, 5])
  assert.equal(fcfs.averageTurnaround, 19 / 3)
  assert.equal(sjf.averageTurnaround, 17 / 3)
  assert.equal(rr.averageTurnaround, 19 / 3)
  assert.ok(Math.abs(fcfs.averageWeightedTurnaround - 31 / 9) < 1e-12)
  assert.ok(Math.abs(sjf.averageWeightedTurnaround - 23 / 9) < 1e-12)
  assert.ok(Math.abs(rr.averageWeightedTurnaround - 107 / 45) < 1e-12)
})

test('CPU scheduling preserves idle intervals, stable ties and RR arrival order at the quantum boundary', () => {
  const rr = core.scheduleCpu([{ id: 'A', arrival: 2, service: 3 }, { id: 'B', arrival: 4, service: 1 }], 'RR', 2)
  assert.deepEqual(rr.timeline, [
    { id: null, start: 0, end: 2 }, { id: 'A', start: 2, end: 4 },
    { id: 'B', start: 4, end: 5 }, { id: 'A', start: 5, end: 6 },
  ])
  const same = core.scheduleCpu([{ id: 'Z', arrival: 0, service: 1 }, { id: 'A', arrival: 0, service: 1 }], 'SJF')
  assert.deepEqual(same.timeline.map(slice => slice.id), ['Z', 'A'])
  assert.throws(() => core.scheduleCpu(core.cpuDemoJobs, 'RR', 0), RangeError)
})

function pvFrames(scenario) {
  const frames = [core.createPvDemo(scenario)]
  while (!frames.at(-1).done) frames.push(core.stepPvDemo(frames.at(-1)))
  return frames
}

test('PV buffer semaphore queues block and wake without a circular wait', () => {
  const states = pvFrames('buffer')
  const [initial, blocked] = states
  assert.deepEqual(initial.slots, [null, null, null])
  assert.equal(initial.signals.empty.value, 3)
  assert.deepEqual(blocked.signals.full, { value: -1, blocked: ['消费者'] })
  assert.equal(blocked.mutexOwner, null)
  assert.equal(states[4].slots[0], '货物 A')
  assert.equal(states[6].last.woken, '消费者')
  assert.deepEqual(states[6].signals.full, { value: 0, blocked: [] })
  assert.ok(states.every(state => !state.deadlocked))
  assert.deepEqual(states.at(-1).slots, [null, null, null])
  assert.deepEqual(states.at(-1).signals, initial.signals)
})

test('PV full-buffer deadlock requires the producer and consumer to wait on each other', () => {
  const states = pvFrames('deadlock')
  assert.deepEqual(states[0].slots, ['货物 A', '货物 B', '货物 C'])
  assert.equal(states[1].mutexOwner, '生产者')
  assert.deepEqual(states[2].signals.empty, { value: -1, blocked: ['生产者'] })
  assert.equal(states[3].signals.full.value, 2)
  assert.deepEqual(states.map(state => state.deadlocked), [false, false, false, false, true])
  assert.deepEqual(states[4].signals.mutex, { value: -1, blocked: ['消费者'] })
  assert.equal(core.stepPvDemo(states[4]), states[4])
})

test('readers-writers allows two readers, then the last reader wakes the writer', () => {
  const states = pvFrames('readers')
  assert.deepEqual(states[6].readers, ['读者甲', '读者乙'])
  assert.deepEqual(states[8].signals.room, { value: -1, blocked: ['写者'] })
  assert.deepEqual(states[10].readers, ['读者乙'])
  assert.equal(states[10].roomOwner, '读者组')
  assert.equal(states[14].last.woken, '写者')
  assert.equal(states[14].roomOwner, '写者')
  assert.deepEqual(states[14].readers, [])
  assert.equal(states.at(-1).roomOwner, null)
  assert.equal(states.at(-1).signals.room.value, 1)
})

test('CIDR derives the /26 mask, network, broadcast and usable host range exactly', () => {
  const network = core.parseCidr('192.168.10.130/26')
  assert.equal(core.ipv4Bits(network.address), '11000000101010000000101010000010')
  assert.equal(core.formatIpv4(network.mask), '255.255.255.192')
  assert.equal(core.formatIpv4(network.network), '192.168.10.128')
  assert.equal(core.formatIpv4(network.broadcast), '192.168.10.191')
  assert.equal(core.formatIpv4(network.firstHost), '192.168.10.129')
  assert.equal(core.formatIpv4(network.lastHost), '192.168.10.190')
  assert.equal(network.usableHosts, 62)
})

test('CIDR handles /0, point-to-point /31, single-host /32 and malformed addresses', () => {
  const zero = core.parseCidr('255.255.255.255/0')
  assert.equal(zero.network, 0)
  assert.equal(zero.mask, 0)
  assert.equal(zero.broadcast, 0xffffffff)
  assert.equal(zero.usableHosts, 2 ** 32 - 2)
  const point = core.parseCidr('192.0.2.11/31')
  assert.equal(core.formatIpv4(point.firstHost), '192.0.2.10')
  assert.equal(core.formatIpv4(point.lastHost), '192.0.2.11')
  assert.equal(point.usableHosts, 2)
  assert.equal(point.broadcast, null)
  const host = core.parseCidr('255.255.255.255/32')
  assert.equal(host.firstHost, 0xffffffff)
  assert.equal(host.lastHost, 0xffffffff)
  assert.equal(host.usableHosts, 1)
  assert.equal(host.broadcast, null)
  for (const malformed of ['1.2.3.256/26', '192.0.2.1/33', '192.0.2.1/', '192.0.2/26', '192.0.2.-1/26']) {
    assert.equal(core.parseCidr(malformed), null)
  }
})

test('IPv4 routing chooses the longest matching prefix including the default and host route', () => {
  const lookup = addr => core.matchCidrRoutes(core.parseIpv4(addr))
  const match = lookup('192.168.10.130')
  assert.deepEqual(match.compared.map(route => route.matches), [true, true, false, true])
  assert.equal(match.compared[2].differentBit, 26)
  assert.equal(match.winner.interface, 'B')
  assert.equal(lookup('192.168.10.166').winner.interface, 'C')
  assert.equal(lookup('8.8.8.8').winner.interface, 'D')
  const routes = [{ subnet: '0.0.0.0/0', interface: 'Default' }, { subnet: '255.255.255.255/32', interface: 'Specific' }]
  assert.equal(core.matchCidrRoutes(0xffffffff, routes).winner.interface, 'Specific')
  assert.equal(core.matchCidrRoutes(0xfffffffe, routes).winner.interface, 'Default')
})

test('TCP SYNs consume one sequence number; cumulative ACK waits for a gap', () => {
  const steps = core.tcpHandshakeDemo()
  assert.deepEqual(steps.slice(0, 3).map(({ seq, ack }) => [seq, ack]), [[100, undefined], [500, 101], [101, 501]])
  assert.deepEqual(steps.filter(step => step.from === 'server').map(({ seq, ack }) => [seq, ack]),
    [[500, 101], [501, 104], [501, 104], [501, 110]])
  const blocked = core.receiveTcpBytes({ next: 104, buffered: [] }, 107, 3)
  assert.deepEqual(blocked, { next: 104, buffered: [{ start: 107, end: 110 }] })
  assert.deepEqual(core.receiveTcpBytes(blocked, 109, 3), { next: 104, buffered: [{ start: 107, end: 112 }] })
  assert.deepEqual(core.receiveTcpBytes(blocked, 103, 4), { next: 110, buffered: [] })
})

test('TCP follows the lecture’s Reno round model for growth, loss, recovery and timeout', () => {
  let window = core.initialTcpWindow()
  assert.throws(() => core.advanceTcpWindow(window, 'triple-ack'), RangeError)
  const windows = [window.cwnd]
  for (let i = 0; i < 5; i++) {
    window = core.advanceTcpWindow(window, 'ack')
    windows.push(window.cwnd)
  }
  assert.deepEqual(windows, [1, 2, 4, 8, 9, 10])
  assert.equal(window.phase, 'avoidance')
  const recovery = core.advanceTcpWindow(window, 'triple-ack')
  assert.deepEqual([recovery.cwnd, recovery.ssthresh, recovery.phase], [8, 5, 'recovery'])
  const recovered = core.advanceTcpWindow(recovery, 'ack')
  assert.deepEqual([recovered.cwnd, recovered.ssthresh, recovered.phase], [5, 5, 'avoidance'])
  assert.equal(core.advanceTcpWindow(recovered, 'ack').cwnd, 6)
  const directTimeout = core.advanceTcpWindow(window, 'timeout')
  assert.deepEqual([directTimeout.cwnd, directTimeout.ssthresh, directTimeout.phase], [1, 5, 'slow-start'])
  assert.equal(core.advanceTcpWindow(recovery, 'timeout').ssthresh, 5)
  assert.equal(core.advanceTcpWindow(recovered, 'timeout').ssthresh, 2)
})
