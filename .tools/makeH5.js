/* 生成封包用的无构建 H5：卡通样式 + ledger 规则 + 原生 DOM 页面逻辑 → android/src/assets/index.html
 * 用法：node .tools/makeH5.js
 * 样式唯一来源：.tools/h5/app.css（uni-app 的 B 路线仍用 src/pages/index/index.vue 内联样式，互不影响）
 */
const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')

const style = read('.tools/h5/app.css')

let ledger = read('src/common/ledger.js')
ledger = ledger.replace(/^export\s+/gm, '')
if (/\bexport\b/.test(ledger)) throw new Error('ledger.js 仍有未处理的 export')

const page = read('.tools/h5/page.js')
const shell = read('.tools/h5/shell.html')

const extraCss = `
/* --- WebView 适配 --- */
input, select, button, textarea { font-family: inherit; }
input[type="date"] { line-height: 1.2; }
input[type="date"].select { padding-top: 0; padding-bottom: 0; }
input::-webkit-date-and-time-value { text-align: left; }
`

let html = shell
for (const tag of ['/*__STYLE__*/', '/*__LEDGER__*/', '/*__PAGE__*/']) {
  if (!html.includes(tag)) throw new Error('shell.html 缺 ' + tag)
}

html = html
  .replace('/*__STYLE__*/', () => style + extraCss)
  .replace('/*__LEDGER__*/', () => ledger)
  .replace('/*__PAGE__*/', () => page)

const outDir = path.join(root, 'android/src/assets')
fs.mkdirSync(outDir, { recursive: true })
const outFile = path.join(outDir, 'index.html')
fs.writeFileSync(outFile, html, 'utf8')

console.log('wrote', path.relative(root, outFile), (html.length / 1024).toFixed(1) + 'KB')
console.log('  style', style.length, 'ledger', ledger.length, 'page', page.length)
