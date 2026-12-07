type Rational = readonly [bigint, bigint]
type Polynomial = Map<string, Rational>
type FillMethod = 'scalar' | 'interval' | 'line' | 'pair'
export type Equivalence = 'equal' | 'different' | 'unknown'

const one: Rational = [1n, 1n]
const zero: Rational = [0n, 1n]
const scalarKey = '0,0,0,0,0'
const symbols = ['e', 'pi', 'ln2', 'x', 'y']

function gcd(left: bigint, right: bigint): bigint {
  while (right !== 0n) [left, right] = [right, left % right]
  return left < 0n ? -left : left
}

function rational(numerator: bigint, denominator = 1n): Rational {
  if (denominator === 0n) throw new RangeError('Zero denominator')
  if (numerator.toString().length + denominator.toString().length > 500) throw new RangeError('Expression too large')
  const factor = gcd(numerator, denominator) * (denominator < 0n ? -1n : 1n)
  return [numerator / factor, denominator / factor]
}

function add(a: Rational, b: Rational): Rational {
  return rational(a[0] * b[1] + b[0] * a[1], a[1] * b[1])
}

function mul(a: Rational, b: Rational): Rational {
  return rational(a[0] * b[0], a[1] * b[1])
}

function scalar(value: Rational): Polynomial {
  return value[0] === 0n ? new Map() : new Map([[scalarKey, value]])
}

function symbol(name: string): Polynomial {
  return new Map([[symbols.map((entry) => Number(name === entry)).join(','), one]])
}

function coefficient(value: Polynomial, key = scalarKey) {
  return value.get(key) ?? zero
}

function setTerm(target: Polynomial, key: string, value: Rational) {
  const updated = add(coefficient(target, key), value)
  if (updated[0] === 0n) target.delete(key)
  else target.set(key, updated)
  if (target.size > 64) throw new RangeError('Expression too large')
}

function sum(left: Polynomial, right: Polynomial, sign = 1n) {
  const result = new Map(left)
  for (const [key, value] of right) setTerm(result, key, [value[0] * sign, value[1]])
  return result
}

function product(left: Polynomial, right: Polynomial, divide = false) {
  if (divide && right.size !== 1) throw new RangeError('Unsupported divisor')
  const result: Polynomial = new Map()
  for (const [leftKey, leftValue] of left) {
    const exponents = leftKey.split(',').map(Number)
    for (const [rightKey, rightValue] of right) {
      const powers = rightKey.split(',').map((power, i) => exponents[i] + Number(power) * (divide ? -1 : 1))
      if (powers.some((power) => Math.abs(power) > 32)) throw new RangeError('Exponent too large')
      setTerm(result, powers.join(','), mul(leftValue, divide ? [rightValue[1], rightValue[0]] : rightValue))
    }
  }
  return result
}

function constant(value: Polynomial): Rational {
  if ([...value.keys()].some((key) => key !== scalarKey)) throw new RangeError('Expected a number')
  return coefficient(value)
}

function power(base: Polynomial, exponent: Polynomial): Polynomial {
  const [num, den] = constant(exponent)
  if (den !== 1n || num < -12n || num > 12n || (num <= 0n && !base.size)) throw new RangeError('Unsupported exponent')
  let result = scalar(one)
  for (let i = 0n; i < (num < 0n ? -num : num); i++) result = product(result, base)
  return num < 0n ? product(scalar(one), result, true) : result
}

function normalise(text: string) {
  if (text.length > 256) throw new RangeError('Expression too long')
  const superscripts = '⁰¹²³⁴⁵⁶⁷⁸⁹'
  let result = text.trim().replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, (group) =>
    '^(' + [...group].map((char) => char === '⁻' ? '-' : char === '⁺' ? '+' : String(superscripts.indexOf(char))).join('') + ')')
  result = result.normalize('NFKC').toLowerCase()
    .replace(/[−–﹣]/g, '-').replace(/[×·⋅]/g, '*').replace(/[÷⁄∕]/g, '/')
    .replace(/≤/g, '<=').replace(/≥/g, '>=')
    .replace(/\\(?:left|right)\b/g, '').replace(/\\(?:leq?|geq?)\b/g, (op) => op.startsWith('\\l') ? '<=' : '>=')
    .replace(/\\(?:cdot|times)\b/g, '*').replace(/\\ln\b/g, 'ln').replace(/(?:\\pi\b|π)/g, 'pi')
  // Turn nested TeX fractions into explicit grouped division, inside out.
  while (/\\(?:d|t)?frac\s*\{[^{}]*\}\s*\{[^{}]*\}/.test(result)) {
    result = result.replace(/\\(?:d|t)?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '(($1)/($2))')
  }
  return result.replace(/\{/g, '(').replace(/\}/g, ')').replace(/^\$([^$]+)\$$/, '$1').trim()
}

function expression(text: string, variables = false): Polynomial {
  const tokens = text.match(/(?:\d+(?:\.\d*)?|\.\d+)|pi|ln|exp|[exy()+*/^-]|\s+|./g)?.filter((token) => token.trim()) ?? []
  if (!tokens.length || tokens.length > 140) throw new SyntaxError('Invalid expression')
  let cursor = 0
  const take = (token: string) => tokens[cursor] === token && Boolean(++cursor)
  function expect(token: string) {
    if (!take(token)) throw new SyntaxError('Expected ' + token)
  }
  function startsFactor(token = '') {
    return token === '(' || /^(?:pi|ln|exp|[exy])$/.test(token)
  }
  function primary(): Polynomial {
    const token = tokens[cursor++]
    if (token === '(') {
      const value = additive()
      expect(')')
      return value
    }
    if (token === 'ln' || token === 'exp') {
      const argument = tokens[cursor] === '(' ? primary() : token === 'ln' && /^\d+$/.test(tokens[cursor] ?? '') ? primary() : null
      if (!argument) throw new SyntaxError('Expected a function argument')
      if (token === 'exp') return power(symbol('e'), argument)
      const [n, d] = constant(argument)
      if (n <= 0n) throw new RangeError('Log outside domain')
      const index = (value: bigint) => {
        if ((value & (value - 1n)) !== 0n) throw new RangeError('Unsupported logarithm base')
        return BigInt(value.toString(2).length - 1)
      }
      return product(scalar(rational(index(n) - index(d))), symbol('ln2'))
    }
    if (symbols.includes(token)) {
      if (!variables && (token === 'x' || token === 'y')) throw new SyntaxError('Expected a constant')
      return symbol(token)
    }
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token ?? '')) throw new SyntaxError('Unexpected symbol')
    const [integer, fraction = ''] = token.split('.')
    return scalar(rational(BigInt(integer + fraction), 10n ** BigInt(fraction.length)))
  }
  function unary(): Polynomial {
    if (take('+')) return unary()
    if (take('-')) return product(scalar([-1n, 1n]), unary())
    const value = primary()
    if (!take('^')) return value
    const exponent = unary()
    if (variables && variableTerms(value) && coefficient(exponent)[0] <= 0n) {
      throw new RangeError('Variable with undefined domain')
    }
    return power(value, exponent)
  }
  function multiplicative(): Polynomial {
    let value = unary()
    for (;;) {
      if (take('/')) {
        const divisor = unary()
        if (variableTerms(divisor)) throw new RangeError('Division by a variable')
        value = product(value, divisor, true)
      }
      else if (take('*') || startsFactor(tokens[cursor])) value = product(value, unary())
      else return value
    }
  }
  function additive(): Polynomial {
    let value = multiplicative()
    for (;;) {
      if (take('+')) value = sum(value, multiplicative())
      else if (take('-')) value = sum(value, multiplicative(), -1n)
      else return value
    }
  }
  const value = additive()
  if (cursor !== tokens.length) throw new SyntaxError('Unexpected trailing input')
  return value
}

function variableTerms(value: Polynomial) {
  return [...value.keys()].some((key) => !key.endsWith(',0,0'))
}

function sameRational(a: Rational, b: Rational) {
  return a[0] === b[0] && a[1] === b[1]
}

function sameExpression(left: Polynomial, right: Polynomial) {
  return left.size === right.size && [...left].every(([key, value]) => sameRational(value, coefficient(right, key)))
}

function orderedPairs(text: string) {
  if (!text.startsWith('(') || !text.endsWith(')')) throw new SyntaxError('Expected an ordered pair')
  const fields = text.slice(1, -1).split(',')
  if (fields.length !== 2) throw new SyntaxError('Expected two numbers')
  return fields.map((field) => constant(expression(field)))
}

function readInterval(text: string) {
  const curve = /^([[(])([^,]+),([^,]+)([\])])$/.exec(text)
  if (curve) {
    return { a: constant(expression(curve[2])), b: constant(expression(curve[3])), left: curve[1] === '[', right: curve[4] === ']' }
  }
  const inequality = /^(.+?)\s*(<=|>=|<|>)\s*x\s*(<=|>=|<|>)\s*(.+)$/.exec(text)
  if (!inequality) throw new SyntaxError('Expected an interval')
  const [, first, side1, side2, second] = inequality
  if (side1[0] !== side2[0]) return null
  const [a, b] = [constant(expression(first)), constant(expression(second))]
  if (side1[0] === '>') return { a: b, b: a, left: side2.length === 2, right: side1.length === 2 }
  return { a, b, left: side1.length === 2, right: side2.length === 2 }
}

function readLine(text: string) {
  const sides = text.split('=')
  if (sides.length !== 2) throw new SyntaxError('Expected an equation')
  const form = sum(expression(sides[0], true), expression(sides[1], true), -1n)
  const keys = ['0,0,0,1,0', '0,0,0,0,1', scalarKey]
  if ([...form.keys()].some((key) => !keys.includes(key))) return null
  const coefficients = keys.map((key) => coefficient(form, key))
  return coefficients.slice(0, 2).some(([n]) => n !== 0n) ? coefficients : null
}

export function compareFill(input: string, key: string, method: FillMethod): Equivalence {
  try {
    const student = normalise(input)
    const target = normalise(key)
    let match: boolean
    if (method === 'pair') {
      const a = orderedPairs(student)
      const b = orderedPairs(target)
      match = a.every((number, index) => sameRational(number, b[index]))
    } else if (method === 'interval') {
      const a = readInterval(student)
      const b = readInterval(target)
      match = Boolean(a && b && a.left === b.left && a.right === b.right && sameRational(a.a, b.a) && sameRational(a.b, b.b))
    } else if (method === 'line') {
      const a = readLine(student)
      const b = readLine(target)
      const pivot = b?.findIndex(([numerator]) => numerator !== 0n) ?? -1
      match = Boolean(a && b && pivot >= 0 && a[pivot][0] !== 0n && a.every((entry, index) => sameRational(mul(entry, b[pivot]), mul(b[index], a[pivot]))))
    } else {
      const a = expression(student)
      const b = expression(target)
      match = sameExpression(a, b)
    }
    return match ? 'equal' : 'different'
  } catch {
    return 'unknown'
  }
}
