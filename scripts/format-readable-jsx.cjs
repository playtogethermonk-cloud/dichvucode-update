#!/usr/bin/env node
/**
 * Chia các JSX viết liền thành nhiều dòng dễ đọc mà không đổi kết quả JSX.
 *
 * Chỉ ghi file nếu cú pháp TSX hợp lệ và cây cú pháp của JavaScript đã
 * được TypeScript transpile hoàn toàn giống trước/sau định dạng.
 *
 * Lệnh: node scripts/format-readable-jsx.cjs --write|--check
 */
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const ts = require('typescript')

const root = path.resolve(__dirname, '..', 'src')
const write = process.argv.includes('--write')
const context = ts.formatting.getFormatContext({
  ...ts.getDefaultFormatCodeSettings(),
  tabSize: 2,
  indentSize: 2,
  semicolons: 'remove',
}, { getNewLine: () => '\n' })

function jsxSources(dir, list = []) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, item.name)
    if (item.isDirectory()) jsxSources(file, list)
    else if (file.endsWith('.tsx')) list.push(file)
  }
  return list
}

function compileFingerprint(source, fileName) {
  const js = ts.transpileModule(source, {
    fileName,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.ESNext,
    },
  }).outputText
  const file = ts.createSourceFile('transpiled.js', js, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  const h = crypto.createHash('sha256')
  const visit = node => {
    h.update(String(node.kind) + '|')
    if (ts.isIdentifier(node) || ts.isStringLiteral(node) ||
        ts.isNumericLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isRegularExpressionLiteral(node) || ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      h.update(JSON.stringify(node.text) + '|')
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return h.digest('hex')
}

function comments(source) {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.JSX, source)
  let token
  const result = []
  while ((token = scanner.scan()) !== ts.SyntaxKind.EndOfFileToken) {
    if (token === ts.SyntaxKind.SingleLineCommentTrivia || token === ts.SyntaxKind.MultiLineCommentTrivia)
      result.push(scanner.getTokenText().trim())
  }
  return result
}

let candidates = 0, changed = 0, rejected = 0
const rejectedPaths = []
for (const file of jsxSources(root)) {
  const original = fs.readFileSync(file, 'utf8')
  const maxLine = Math.max(0, ...original.split('\n').map(x => x.length))
  if (maxLine < 350 || !original.includes('><')) continue
  candidates++
  let output = original.replace(/>(?=<\/?[A-Z_a-z])/g, '>\n')
  if (output === original) continue
  const before = ts.createSourceFile(file, original, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const intermediate = ts.createSourceFile(file, output, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  if (before.parseDiagnostics.length || intermediate.parseDiagnostics.length) {
    rejected++
    rejectedPaths.push(path.relative(root, file) + ': cú pháp JSX không hợp lệ sau khi tách')
    continue
  }
  const edits = ts.formatting.formatDocument(intermediate, context)
  for (const e of edits.slice().sort((a, b) => b.span.start - a.span.start)) {
    output = output.slice(0, e.span.start) + e.newText + output.slice(e.span.start + e.span.length)
  }
  const after = ts.createSourceFile(file, output, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  // Quan trọng: so kết quả phát sinh JavaScript, không chỉ đếm dấu ngoặc JSX.
  if (after.parseDiagnostics.length ||
      compileFingerprint(original, file) !== compileFingerprint(output, file) ||
      JSON.stringify(comments(original)) !== JSON.stringify(comments(output))) {
    rejected++
    rejectedPaths.push(path.relative(root, file) + ': kết quả JSX hoặc chú thích thay đổi')
    continue
  }
  changed++
  if (write) fs.writeFileSync(file, output.replace(/\r\n/g, '\n'))
}
console.log(JSON.stringify({ scanned: jsxSources(root).length, candidates, changed, rejected,
  mode: write ? 'write' : 'check' }, null, 2))
if (rejectedPaths.length) console.log('Giữ nguyên để review:\n' + rejectedPaths.join('\n'))
if (!write && changed > 0) process.exitCode = 1
