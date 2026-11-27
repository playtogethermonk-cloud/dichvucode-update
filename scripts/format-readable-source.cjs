#!/usr/bin/env node
/**
 * Định dạng mã nguồn có kiểm chứng AST, không tự ý thay đổi nghiệp vụ.
 *
 * Chạy `node scripts/format-readable-source.cjs --write` để sửa file khó đọc.
 * Chạy `node scripts/format-readable-source.cjs --check` để xem số file cần sửa.
 * Có thể thêm `--all` để kiểm tra toàn bộ src/ (dùng Prettier nếu đã cài).
 *
 * Sử dụng TypeScript đã khai báo trong devDependencies, không tải gói ngoài.
 * Nếu cây cú pháp thay đổi, script KHÔNG ghi file đó.
 */
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const ts = require('typescript')

const ROOT = path.resolve(__dirname, '..')
const SOURCE_ROOT = path.join(ROOT, 'src')
const WRITE = process.argv.includes('--write')
const ALL = process.argv.includes('--all')
const CHECK = process.argv.includes('--check') || !WRITE
const MAX_LINE = 160

function listSources(dir, result = []) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, item.name)
    if (item.isDirectory()) listSources(file, result)
    else if (/\.tsx?$/.test(item.name) && !item.name.endsWith('.d.ts')) result.push(file)
  }
  return result.sort()
}

// So sánh toàn bộ cấu trúc AST và nội dung literal, bao gồm JSXText.
// Khoảng trắng, thụt dòng và dấu chấm phẩy không làm thay đổi fingerprint.
function fingerprint(sourceFile) {
  const h = crypto.createHash('sha256')
  const visit = node => {
    h.update(String(node.kind) + '|')
    if (ts.isIdentifier(node) || ts.isStringLiteral(node) ||
        ts.isNumericLiteral(node) || ts.isJsxText(node) ||
        ts.isRegularExpressionLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      // JSX chỉ chứa thụt dòng: thay đổi số dấu cách không ảnh hưởng UI.
      // Giữ nguyên một dấu cách có chủ ý giữa các phần tử hoặc nội dung thực.
      const value = ts.isJsxText(node) && /^\s+$/.test(node.text) && /[\r\n]/.test(node.text)
        ? "\n" : node.text
      h.update(JSON.stringify(value) + '|')
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return h.digest('hex')
}

function comments(text, tsx) {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false,
    tsx ? ts.LanguageVariant.JSX : ts.LanguageVariant.Standard, text)
  const found = []
  let token
  while ((token = scanner.scan()) !== ts.SyntaxKind.EndOfFileToken) {
    if (token === ts.SyntaxKind.SingleLineCommentTrivia ||
        token === ts.SyntaxKind.MultiLineCommentTrivia) {
      // Nội dung chú thích không bị thay đổi bởi thao tác định dạng.
      found.push(scanner.getTokenText().trim())
    }
  }
  return found
}

/**
 * Ngắt dòng dài tại dấu phẩy thuộc cú pháp JS/TS (không đụng dấu phẩy
 * nằm trong string). Sau đó vẫn phải xác minh AST trước khi ghi file.
 */
function wrapLongLines(text, tsx) {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, true,
    tsx ? ts.LanguageVariant.JSX : ts.LanguageVariant.Standard, text)
  const commas = []
  let token
  while ((token = scanner.scan()) !== ts.SyntaxKind.EndOfFileToken) {
    if (token === ts.SyntaxKind.CommaToken) commas.push(scanner.getTokenPos() + 1)
  }
  let absolute = 0
  const output = []
  for (const line of text.split('\n')) {
    const start = absolute
    const end = absolute + line.length
    absolute = end + 1
    if (line.length <= MAX_LINE) { output.push(line); continue }
    const positions = commas.filter(n => n > start && n < end).map(n => n - start)
    const indent = Math.min(22, (line.match(/^\s*/) || [''])[0].length + 2)
    let cursor = 0
    const parts = []
    while (line.length - cursor > 155) {
      const inRange = positions.filter(n => n > cursor + 40 && n < cursor + 138)
      const cut = inRange.at(-1) || positions.find(n => n > cursor + 40)
      if (!cut) break
      parts.push(line.slice(cursor, cut))
      cursor = cut
    }
    parts.push(line.slice(cursor))
    output.push(parts.map((part, i) =>
      (i ? ' '.repeat(indent) : '') + part.trimStart()).join('\n'))
  }
  return output.join('\n')
}

const settings = {
  ...ts.getDefaultFormatCodeSettings(),
  tabSize: 2,
  indentSize: 2,
  convertTabsToSpaces: true,
  newLineCharacter: '\n',
  semicolons: 'remove',
  insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: true,
  placeOpenBraceOnNewLineForFunctions: false,
  placeOpenBraceOnNewLineForControlBlocks: false,
}
const context = ts.formatting.getFormatContext(settings, { getNewLine: () => '\n' })
const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed, removeComments: false })
let scanned = 0, targeted = 0, changed = 0, skipped = 0
const skips = []

for (const file of listSources(SOURCE_ROOT)) {
  scanned++
  const original = fs.readFileSync(file, 'utf8')
  const rel = path.relative(ROOT, file).replaceAll(path.sep, '/')
  const lines = original.split(/\r?\n/)
  const longLines = lines.filter(line => line.length > MAX_LINE).length
  const spotlight = rel.startsWith('src/features/community/') ||
    rel.startsWith('src/components/community/') ||
    rel.startsWith('src/trpc/routers/community.') ||
    rel.includes('marketplace') ||
    rel.includes('seller/') ||
    rel.includes('shop/') ||
    rel.includes('community/')

  // JSX đã được tách nhiều dòng bằng script riêng sẽ không bị printer gom lại.
  // Có thể chạy `npm run format:jsx-readable` để xử lý thêm các trang này.
  if (rel.endsWith('.tsx') && />\n\s*<[\/A-Z_a-z]/.test(original)) continue
  if (!ALL && !(longLines >= 4 || (spotlight && longLines >= 1))) continue
  targeted++
  const tsx = rel.endsWith('.tsx')
  const kind = tsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const before = ts.createSourceFile(file, original, ts.ScriptTarget.Latest, true, kind)
  if (before.parseDiagnostics.length) { skipped++; skips.push(`${rel}: cú pháp nguồn`); continue }

  try {
    function applyFormat(input, sourceFile) {
      const changes = ts.formatting.formatDocument(sourceFile, context)
      let result = input
      for (const change of changes.slice().sort((a, b) => b.span.start - a.span.start)) {
        result = result.slice(0, change.span.start) + change.newText +
          result.slice(change.span.start + change.span.length)
      }
      return result.replace(/\r\n/g, '\n').replace(/\n*$/, '\n')
    }
    function safe(candidate) {
      const after = ts.createSourceFile(file, candidate, ts.ScriptTarget.Latest, true, kind)
      return !after.parseDiagnostics.length &&
        fingerprint(before) === fingerprint(after) &&
        JSON.stringify(comments(original, tsx)) === JSON.stringify(comments(candidate, tsx))
    }
    const printed = printer.printFile(before)
    let output = applyFormat(printed, ts.createSourceFile(file, printed, ts.ScriptTarget.Latest, true, kind))
    // Fallback: chỉ định dạng thụt lề nguồn nếu printer thay JSX có chủ ý.
    if (!safe(output)) output = applyFormat(original, before)
    if (!safe(output)) output = original
    const wrapped = wrapLongLines(output, tsx)
    if (safe(wrapped)) output = wrapped
    if (!safe(output)) {
      skipped++
      skips.push(`${rel}: AST hoặc chú thích không tương đương`)
      continue
    }
    if (original !== output) {
      changed++
      if (WRITE) fs.writeFileSync(file, output)
    }
  } catch (error) {
    skipped++; skips.push(`${rel}: ${String(error).slice(0, 140)}`)
  }
}
const summary = {
  scanned,
  targeted,
  changed,
  skipped,
  mode: WRITE ? 'write' : 'check',
  note: 'Chỉ thay đổi cách trình bày; các file khác AST được bỏ qua.',
}
console.log(JSON.stringify(summary, null, 2))
if (skips.length) console.log('Skipped:\n' + skips.join('\n'))
if (CHECK && changed > 0) process.exitCode = 1
