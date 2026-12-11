import { mkdir, readFile, writeFile } from 'node:fs/promises'
import Ajv2020 from 'ajv/dist/2020.js'
import standalone from 'ajv/dist/standalone/index.js'

const target = new URL('../generated/', import.meta.url)
const schema = JSON.parse(await readFile(new URL('../content/schema/progress.schema.json', import.meta.url), 'utf8'))
const ajv = new Ajv2020({ allErrors: true, strict: true, code: { source: true, esm: true, lines: true } })
const compiled = standalone(ajv, ajv.compile(schema))
const imports = new Map()
const moduleSource = compiled.replace(/require\("(ajv\/dist\/runtime\/[a-zA-Z0-9_]+)"\)/g, (_, path) => {
  if (!imports.has(path)) imports.set(path, 'runtime' + imports.size)
  return imports.get(path)
})
if (moduleSource.includes('require(')) throw new Error('The generated validator requires an unresolved runtime dependency')
const declarations = [...imports].map(([path, name]) => 'import ' + name + ' from ' + JSON.stringify(path + '.js') + ';').join('\n')
await mkdir(target, { recursive: true })
await writeFile(new URL('progress-validator.mjs', target), '// Generated from progress.schema.json by Ajv.\n' + declarations + '\n' + moduleSource)
await writeFile(new URL('progress-validator.d.mts', target),
  "import type { ValidateFunction } from 'ajv'\nimport type { Progress } from '../src/types/index.js'\ndeclare const validate: ValidateFunction<Progress>\nexport { validate }\nexport default validate\n")
console.log('存档 Schema Draft 2020-12：预编译完成')
