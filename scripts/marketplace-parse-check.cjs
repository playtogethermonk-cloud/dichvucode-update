/** Offline syntax scanner, NOT a substitute for npm run typecheck or next build. */
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
let ts
try { ts = require('typescript') }
catch {
  try { ts = require(path.join(execFileSync('npm',['root','-g'],{encoding:'utf8'}).trim(),'typescript')) }
  catch { console.error('Cannot locate TypeScript. Install npm dependencies before running the scanner.'); process.exit(2) }
}
const root = path.resolve(__dirname, '..')
const dirs = ['src', 'scripts']
const files = []
function walk(dir) {
  for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
    if (entry.name === 'node_modules' || entry.name === '.next') continue
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(file)
    else if (/\.tsx?$/.test(entry.name)) files.push(file)
  }
}
for (const d of dirs) if (fs.existsSync(path.join(root,d))) walk(path.join(root,d))
if (fs.existsSync(path.join(root, 'server.ts'))) files.push(path.join(root,'server.ts'))
let failed=0
for (const f of files) {
  const content=fs.readFileSync(f,'utf8')
  const tree=ts.createSourceFile(f,content,ts.ScriptTarget.Latest,true,f.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS)
  for (const d of tree.parseDiagnostics) {
    const location=tree.getLineAndCharacterOfPosition(d.start||0)
    console.error(`${path.relative(root,f)}:${location.line+1}:${location.character+1}: ${ts.flattenDiagnosticMessageText(d.messageText,' ')}`)
    failed++
  }
}
console.log(`TypeScript syntax scan: ${files.length} source files, ${failed} parse errors (does not typecheck)`)
process.exitCode=failed?1:0
