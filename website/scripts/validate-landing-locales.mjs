import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import ts from 'typescript'

const python = process.platform === 'win32' ? 'python' : 'python3'
execFileSync(python, ['-X', 'utf8', '../scripts/validate_localizations.py'], { stdio: 'inherit' })

const root = path.resolve('lib')
const localeAuthority = await readFile(path.join(root, 'locales.ts'), 'utf8')
const locales = [...localeAuthority.matchAll(/code: '([^']+)', short:/g)].map(match => match[1])
assert.equal(locales[0], 'en', 'English is the canonical landing dictionary')
assert.equal(locales.length, new Set(locales).size, 'Locale codes must be unique')
assert(localeAuthority.includes('AWS не спонсирует и не участвует в нём.'), 'approved Russian downstream sentence changed')

async function dictionary(locale) {
  const file = path.join(root, 'landing', `${locale}.ts`)
  const tree = ts.createSourceFile(file, await readFile(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const declaration = tree.statements.filter(ts.isVariableStatement)
    .flatMap(statement => [...statement.declarationList.declarations])
    .find(node => node.name.getText(tree) === 'landing')
  assert(declaration?.initializer && ts.isObjectLiteralExpression(declaration.initializer), `${locale} landing dictionary missing`)
  const values = new Map()
  for (const field of declaration.initializer.properties) {
    assert(ts.isPropertyAssignment(field) && ts.isStringLiteral(field.initializer), `${locale} must contain literal copy`)
    const key = field.name.getText(tree)
    const value = field.initializer.text
    assert(!values.has(key), `${locale} repeats ${key}`)
    assert(value.trim() && !/\b(TODO|TBD|TRANSLATE|Lorem ipsum)\b/i.test(value), `${locale} missing copy for ${key}`)
    values.set(key, value)
  }
  return values
}

const canonical = await dictionary('en')
const stable = new Set(['workflow', 'source'])
for (const locale of locales.slice(1)) {
  const values = await dictionary(locale)
  assert.deepEqual(new Set(values.keys()), new Set(canonical.keys()), `${locale} landing keys differ from English`)
  for (const [key, value] of values) {
    assert(stable.has(key) || value !== canonical.get(key), `${locale} silently copied English for ${key}`)
  }
}
console.log(JSON.stringify({ locales: locales.length, canonicalKeys: canonical.size }))
