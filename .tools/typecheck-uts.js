/**
 * 类型检查：把 uni-app x 的 .uts 当作 TS 拷贝到 .tmp/ts，用 TypeScript 编译器做 noEmit 检查。
 *
 * 为什么值得做：uni-app x 的 .uts 是 TS 语法 + 更严格的类型约束，本机没有 HBuilderX 的编译器，
 * 但真实编译失败最常见的原因就是类型/参数不匹配，tsc 能提前抓出来。
 *
 * 注意：本机沙箱禁止 spawn 子进程，所以直接调 TypeScript 的编译 API，不跑 tsc 命令。
 *
 * 用法：node .tools/typecheck-uts.js
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const APP = path.join(ROOT, 'uniappx')
const OUT = path.join(ROOT, '.tmp/ts')

const ts = require(path.join(ROOT, 'node_modules/typescript'))

const rmrf = (p) => {
  if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true })
}
const mkdirp = (p) => fs.mkdirSync(p, { recursive: true })

rmrf(OUT)
mkdirp(path.join(OUT, 'utils'))
mkdirp(path.join(OUT, 'pages/index'))

const stripUtsExt = (code) => code.replace(/\.uts'/g, "'")

// utils
for (const name of ['ledger', 'db', 'backup']) {
  const src = fs.readFileSync(path.join(APP, 'utils', name + '.uts'), 'utf8')
  fs.writeFileSync(path.join(OUT, 'utils', name + '.ts'), stripUtsExt(src))
}

// pages/index/index.uvue 的 script 部分
{
  const uvue = fs.readFileSync(path.join(APP, 'pages/index/index.uvue'), 'utf8')
  const open = '<script setup lang="uts">'
  const body = uvue.slice(uvue.indexOf(open) + open.length, uvue.indexOf('</script>'))
  fs.writeFileSync(path.join(OUT, 'pages/index/index.ts'), stripUtsExt(body))
}

// UTS 运行时与 uni API 的最小声明（真实类型由 HBuilderX 提供）
fs.writeFileSync(
  path.join(OUT, 'shim.d.ts'),
  `
interface UTSJSONObject {
	getString(key: string): string | null
	getNumber(key: string): number | null
	getBoolean(key: string): boolean | null
	getArray<T>(key: string): T[] | null
	getJSON(key: string): any | null
}

declare const uni: {
	getStorageSync(key: string): any
	setStorageSync(key: string, value: any): void
	showToast(o: { title?: string; icon?: string; duration?: number }): void
	showModal(o: {
		title?: string
		content?: string
		confirmText?: string
		cancelText?: string
		success?: (res: { confirm: boolean; cancel: boolean }) => void
	}): void
	setClipboardData(o: { data: string; success?: () => void; fail?: () => void }): void
	getClipboardData(o: { success?: (res: { data: string }) => void; fail?: () => void }): void
}

declare function setTimeout(fn: () => void, ms: number): number
declare function clearTimeout(id: number): void
declare const console: { log(...args: any[]): void }
`
)

const files = [
  path.join(OUT, 'shim.d.ts'),
  path.join(OUT, 'utils/ledger.ts'),
  path.join(OUT, 'utils/db.ts'),
  path.join(OUT, 'utils/backup.ts'),
  path.join(OUT, 'pages/index/index.ts')
]

const program = ts.createProgram(files, {
  target: ts.ScriptTarget.ES2020,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Node10,
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  noImplicitAny: true,
  lib: ['lib.es2020.d.ts']
})

const diagnostics = ts.getPreEmitDiagnostics(program)
if (diagnostics.length === 0) {
  console.log('类型检查通过（' + files.length + ' 个文件：shim + ledger/db/backup + 页面 script）')
  process.exitCode = 0
} else {
  console.log('类型检查发现 ' + diagnostics.length + ' 个问题：')
  for (const d of diagnostics) {
    const msg = ts.flattenDiagnosticMessageText(d.messageText, ' ')
    if (d.file && d.start !== undefined) {
      const pos = d.file.getLineAndCharacterOfPosition(d.start)
      const rel = path.relative(OUT, d.file.fileName)
      console.log(' - ' + rel + ':' + (pos.line + 1) + ':' + (pos.character + 1) + '  ' + msg)
    } else {
      console.log(' - ' + msg)
    }
  }
  process.exitCode = 1
}
