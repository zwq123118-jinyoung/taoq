/**
 * uni-app x 项目的静态自检（没有 HBuilderX 编译器时的兜底）：
 * 1. pages.json / manifest.json 能被 JSON.parse
 * 2. .uvue 里 template 的标签成对、script/style 块完整
 * 3. 模板里出现的 class 都能在 <style> 里找到定义（动态拼接的字符串也扫）
 * 4. .uts 文件大括号/圆括号平衡
 *
 * 用法：node .tools/check-uvue.js
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const APP = path.join(ROOT, 'uniappx')

const problems = []
const json = (p) => {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'))
  } catch (e) {
    problems.push(`JSON 解析失败 ${p}: ${e.message}`)
    return null
  }
}

json(path.join(APP, 'pages.json'))
json(path.join(APP, 'manifest.json'))

const VUE = path.join(APP, 'pages/index/index.uvue')
const src = fs.readFileSync(VUE, 'utf8')

const tplStart = src.indexOf('<template>')
const tplEnd = src.indexOf('</template>')
const styleStart = src.indexOf('<style>')
const styleEnd = src.indexOf('</style>')
const scriptStart = src.indexOf('<script setup lang="uts">')
const scriptEnd = src.indexOf('</script>')

if (tplStart < 0 || tplEnd < 0) problems.push('uvue 缺少 <template> 块')
if (styleStart < 0 || styleEnd < 0) problems.push('uvue 缺少 <style> 块')
if (scriptStart < 0 || scriptEnd < 0) problems.push('uvue 缺少 <script setup> 块')

const tpl = src.slice(tplStart + '<template>'.length, tplEnd)
const style = src.slice(styleStart + '<style>'.length, styleEnd)
const script = src.slice(scriptStart + '<script setup lang="uts">'.length, scriptEnd)

// 2. 标签配对
const pairs = ['view', 'text', 'scroll-view']
for (const tag of pairs) {
  const open = (tpl.match(new RegExp('<' + tag + '(?=[\\s>])', 'g')) || []).length
  const close = (tpl.match(new RegExp('</' + tag + '>', 'g')) || []).length
  if (open !== close) problems.push(`标签 <${tag}> 不成对：开 ${open} 个 / 闭 ${close} 个`)
}

// 3. class 定义检查
const defined = new Set()
const reDef = /\.([A-Za-z0-9_-]+)\s*\{/g
let m
while ((m = reDef.exec(style))) defined.add(m[1])
// App.uvue 里的全局助手类
;['row', 'col', 'grow', 'mid', 'midc'].forEach((c) => defined.add(c))

const usedRaw = []
// 静态 class="a b c"（用后行断言排除 :class="）
const reStatic = /(?<!:)class="([^"{]+)"/g
while ((m = reStatic.exec(tpl))) m[1].split(/\s+/).forEach((c) => c && usedRaw.push(c))
// 动态 :class="'a' + (x ? ' b' : '')" 里的字面量：
// 只取「表达式开头」或紧跟在 ? : + 后面的字符串，避免把比较用的 'income'/'expense' 当类名
const reDyn = /:class="([^"]+)"/g
while ((m = reDyn.exec(tpl))) {
  const expr = m[1]
  const reStr = /('[^']*')/g
  let s
  while ((s = reStr.exec(expr))) {
    const ahead = expr.slice(0, s.index).replace(/\s+$/, '')
    const prev = ahead.slice(-1)
    const isClassSlot = ahead === '' || prev === '?' || prev === ':' || prev === '+'
    if (!isClassSlot) continue
    s[1]
      .replace(/'/g, '')
      .split(/\s+/)
      .filter((c) => /^[A-Za-z0-9_-]+$/.test(c) && !/-$/.test(c))
      .forEach((c) => usedRaw.push(c))
  }
}
// calCells 等在 script 里拼的 class
;[
  'cal-cell',
  'cal-other',
  'cal-today',
  'cal-on',
  'cal-cell-txt',
  'cal-cell-txt-other',
  'cal-cell-txt-on'
].forEach((c) => usedRaw.push(c))

const missing = [...new Set(usedRaw)].filter((c) => !defined.has(c))
if (missing.length) problems.push('模板用到但样式里没定义的 class：' + missing.join(', '))

// 4. 括号平衡
for (const f of ['utils/ledger.uts', 'utils/db.uts', 'utils/backup.uts']) {
  const code = fs.readFileSync(path.join(APP, f), 'utf8')
  const count = (ch) => (code.split(ch).length - 1)
  if (count('{') !== count('}')) problems.push(`${f} 大括号不平衡`)
  if (count('(') !== count(')')) problems.push(`${f} 圆括号不平衡`)
}

// script 里也扫一遍
{
  const count = (ch) => (script.split(ch).length - 1)
  if (count('{') !== count('}')) problems.push('index.uvue 的 script 大括号不平衡')
  if (count('(') !== count(')')) problems.push('index.uvue 的 script 圆括号不平衡')
  const openTags = (script.match(/<\/?(view|text|scroll-view)\b/g) || []).length
  if (openTags > 0) problems.push('script 里出现了 HTML 标签，可能写串了位置')
}

// 模板里用到的函数/变量是否在 script 里出现（粗查）
const vforLocals = new Set()
const reVfor = /v-for="\(?\s*([A-Za-z_$][A-Za-z0-9_$]*)/g
while ((m = reVfor.exec(tpl))) vforLocals.add(m[1])
;['idx', 'index'].forEach((n) => vforLocals.add(n))

const idents = new Set()
const reMustache = /\{\{([^}]+)\}\}/g
while ((m = reMustache.exec(tpl))) {
  // 去掉字符串字面量与属性访问，避免把中文说明里的 JSON、row.entry.type 里的 type 当标识符
  const expr = m[1].replace(/'[^']*'/g, '').replace(/\.[A-Za-z_$][A-Za-z0-9_$]*/g, '')
  const words = expr.match(/[A-Za-z_$][A-Za-z0-9_$]*/g) || []
  words.forEach((w) => {
    if (
      [
        'true',
        'false',
        'null',
        'undefined',
        'length',
        'split',
        'join',
        'substring',
        'indexOf',
        'toString',
        'trim',
        'value',
        'fmt',
        'fmtSigned',
        'iconOf',
        'isOtherCat',
        'pad2'
      ].indexOf(w) >= 0
    )
      return
    idents.add(w)
  })
}
const reEvent = /@[a-z]+\.[a-z]+="([A-Za-z_$][A-Za-z0-9_$]*)\(/g
while ((m = reEvent.exec(tpl))) idents.add(m[1])
const reEvent2 = /@[a-z]+="([A-Za-z_$][A-Za-z0-9_$]*)\(/g
while ((m = reEvent2.exec(tpl))) idents.add(m[1])

const unknown = [...idents].filter(
  (w) => !vforLocals.has(w) && !new RegExp('\\b' + w + '\\b').test(script)
)
if (unknown.length) problems.push('模板里用到但 script 里没找到的名字：' + unknown.join(', '))

if (problems.length) {
  console.log('发现问题：')
  problems.forEach((p) => console.log(' - ' + p))
  process.exitCode = 1
} else {
  console.log('OK：JSON 可解析、标签成对、class 全部有定义、括号平衡、模板标识符都能在 script 里找到')
}
