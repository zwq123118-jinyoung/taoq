/**
 * 用 babel 把 uni-app x 的 .uts 当 TS 剥掉类型后在 node 里跑真实单测。
 * 同时做：.uts/.uvue script 的语法检查、uvue 模板解析（@vue/compiler-dom）。
 *
 * 做法：UTS 是 TS 子集，babel transform-typescript + commonjs 之后语义不变；
 * 纯逻辑文件（ledger.uts）可直接跑，带平台的（db.uts/backup.uts）用内存版 uni 与
 * UTSJSONObject 原型方法桩起来跑，这样验证的是真正的源码而不是复制品。
 *
 * 用法：node .tools/test-uts.js
 */
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const ROOT = path.resolve(__dirname, '..')
const APP = path.join(ROOT, 'uniappx')

const babel = require(path.join(ROOT, 'node_modules/@babel/core'))
const parser = require(path.join(ROOT, 'node_modules/@babel/parser'))
const vueDom = require(path.join(ROOT, 'node_modules/@vue/compiler-dom'))

let failed = 0
const ok = (name, cond, extra) => {
  if (cond) console.log('  ✓ ' + name)
  else {
    failed++
    console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + extra : ''))
  }
}

// ---------- 共享运行时 ----------
const sandbox = {}
sandbox.__mem = {}
vm.createContext(sandbox)
vm.runInContext(
  `
	// UTSJSONObject 的取值方法（真机由 UTS 运行时提供，这里给 JSON.parse 出来的普通对象补上）
	Object.prototype.getString = function (k) { var v = this[k]; return v == null ? null : String(v) }
	Object.prototype.getNumber = function (k) { var v = this[k]; return (typeof v === 'number' && isFinite(v)) ? v : null }
	Object.prototype.getBoolean = function (k) { var v = this[k]; return typeof v === 'boolean' ? v : null }
	Object.prototype.getArray = function (k) { var v = this[k]; return Array.isArray(v) ? v : null }
	Object.prototype.getJSON = function (k) { var v = this[k]; return v == null ? null : v }
	globalThis.uni = {
		getStorageSync: function (k) { return globalThis.__mem[k] === undefined ? '' : globalThis.__mem[k] },
		setStorageSync: function (k, v) { globalThis.__mem[k] = v },
		showModal: function () {},
		setClipboardData: function (o) { globalThis.__clip = o.data; if (o.success) o.success() },
		getClipboardData: function (o) { if (o.success) o.success({ data: globalThis.__clip || '' }) }
	}
	`,
  sandbox
)

function toJs(code) {
  const out = babel.transformSync(code, {
    babelrc: false,
    configFile: false,
    plugins: [
      [path.join(ROOT, 'node_modules/@babel/plugin-transform-typescript'), { allowDeclareFields: true }],
      path.join(ROOT, 'node_modules/@babel/plugin-transform-modules-commonjs')
    ]
  })
  return out.code
}

function loadModule(file, stubs) {
  const js = toJs(fs.readFileSync(file, 'utf8'))
  const wrapper = vm.runInContext('(function (module, exports, require) {\n' + js + '\n})', sandbox, {
    filename: path.basename(file) + '.js'
  })
  const module = { exports: {} }
  const req = (id) => {
    if (stubs && Object.prototype.hasOwnProperty.call(stubs, id)) return stubs[id]
    throw new Error('测试未提供依赖: ' + id)
  }
  wrapper(module, module.exports, req)
  return module.exports
}

function syntaxCheck(label, code) {
  try {
    parser.parse(code, { sourceType: 'module', plugins: ['typescript'] })
    console.log('  ✓ 语法 ' + label)
  } catch (e) {
    failed++
    console.log('  ✗ 语法 ' + label + ' → ' + e.message)
  }
}

// ---------- 1. 语法与模板 ----------
console.log('[1] 语法检查')
for (const f of ['utils/ledger.uts', 'utils/db.uts', 'utils/backup.uts', 'main.uts']) {
  syntaxCheck(f, fs.readFileSync(path.join(APP, f), 'utf8'))
}
{
  const uvue = fs.readFileSync(path.join(APP, 'pages/index/index.uvue'), 'utf8')
  const open = '<script setup lang="uts">'
  syntaxCheck('pages/index/index.uvue 的 script', uvue.slice(uvue.indexOf(open) + open.length, uvue.indexOf('</script>')))
  const tpl = uvue.slice(uvue.indexOf('<template>') + '<template>'.length, uvue.indexOf('</template>'))
  try {
    const r = vueDom.compile(tpl, { mode: 'function' })
    const errs = (r.errors || []).filter((x) => x)
    if (errs.length) {
      failed++
      console.log('  ✗ 模板解析 → ' + errs.map((x) => x.message || String(x)).join('; '))
    } else {
      console.log('  ✓ 模板解析（@vue/compiler-dom 未报错）')
    }
  } catch (e) {
    failed++
    console.log('  ✗ 模板解析抛错 → ' + e.message)
  }
}

// ---------- 2. 加载模块 ----------
const L = loadModule(path.join(APP, 'utils/ledger.uts'), {})
const D = loadModule(path.join(APP, 'utils/db.uts'), { './ledger.uts': L })
const B = loadModule(path.join(APP, 'utils/backup.uts'), { './ledger.uts': L, './db.uts': D })

// ---------- 3. ledger.uts ----------
console.log('[2] utils/ledger.uts 逻辑')
ok("toCents('12.34') === 1234", L.toCents('12.34') === 1234, L.toCents('12.34'))
ok("toCents('0.1') === 10", L.toCents('0.1') === 10, L.toCents('0.1'))
ok("toCents('1,234.5') === 123450", L.toCents('1,234.5') === 123450, L.toCents('1,234.5'))
ok("toCents('abc') === -1", L.toCents('abc') === -1, L.toCents('abc'))
ok("toCents('0') === -1", L.toCents('0') === -1, L.toCents('0'))
ok("toCents('-5') === -1", L.toCents('-5') === -1, L.toCents('-5'))
ok("fmt(-1034) === '-¥10.34'", L.fmt(-1034) === '-¥10.34', L.fmt(-1034))
ok("fmt(0) === '¥0.00'", L.fmt(0) === '¥0.00', L.fmt(0))
ok('fmtSigned 收入带 +', L.fmtSigned(2000, 'refund').indexOf('+¥') === 0, L.fmtSigned(2000, 'refund'))
ok('fmtSigned 支出带 -', L.fmtSigned(-600, 'expense').indexOf('-¥') === 0, L.fmtSigned(-600, 'expense'))

const mk = (type, cents, date, cat, memo, refundFor) => {
  const e = D.newEntry(type, cents, cat || '餐饮', date, memo || '', refundFor || '')
  return e
}
const e1 = mk('expense', 15000, '2026-12-01', '购物', '卫衣')
const r1 = mk('refund', 2000, '2026-12-02', '购物退款', '', e1.id)
const i1 = mk('income', 30000, '2026-12-03', '工资', '')

ok('newEntry 生成 id', typeof e1.id === 'string' && e1.id.length > 6, e1.id)
ok('newEntry 记录 refund_for', r1.refund_for === e1.id, r1.refund_for)
ok('newEntry created 是时间戳', e1.created > 1600000000000, e1.created)
ok('refundedOf 汇总退款', L.refundedOf([e1, r1], e1.id) === 2000, L.refundedOf([e1, r1], e1.id))
ok('refundableOf 剩余可退', L.refundableOf([e1, r1], e1) === 13000, L.refundableOf([e1, r1], e1))
ok('refundableOf 已退满为 0', L.refundableOf([e1, mk('refund', 15000, '2026-12-04', '购物退款', '', e1.id)], e1) === 0)
ok('refundableOf 收入不可退', L.refundableOf([i1], i1) === 0, L.refundableOf([i1], i1))

const sum = L.summarize([e1, r1, i1], '2026-12')
ok('summarize 收入 30000', sum.income === 30000, sum.income)
ok('summarize 支出已扣退款 13000', sum.expense === 13000, sum.expense)
ok('summarize 原始支出 15000', sum.rawExpense === 15000, sum.rawExpense)
ok('summarize 退款 2000', sum.refund === 2000, sum.refund)
ok('summarize 结余 17000', sum.balance === 17000, sum.balance)
ok(
  'summarize 空数组全 0',
  JSON.stringify(L.summarize([], '2026-12')) === JSON.stringify({ income: 0, expense: 0, rawExpense: 0, refund: 0, balance: 0 }),
  JSON.stringify(L.summarize([], '2026-12'))
)
ok('summarize 跨月只算本月', L.summarize([mk('expense', 999, '2026-11-30', '餐饮', '')], '2026-12').expense === 0)

const a = mk('expense', 100, '2026-12-01', '餐饮', '')
const b = mk('expense', 200, '2026-12-03', '餐饮', '')
const c = mk('expense', 300, '2026-12-03', '餐饮', '')
const d = mk('expense', 400, '2026-11-30', '餐饮', '')
b.created = 100
c.created = 900
const list = L.listByMonth([a, b, c, d], '2026-12', L.FILTER_ALL)
ok('listByMonth 只留本月 3 条', list.length === 3, list.length)
ok('listByMonth 日期倒序 + 同日 created 倒序', list[0].cents === 300 && list[1].cents === 200 && list[2].cents === 100, list.map((x) => x.cents).join(','))
ok('listByMonth 收入筛选', L.listByMonth([e1, r1, i1], '2026-12', 'income').length === 1)
ok('listByMonth 退款筛选', L.listByMonth([e1, r1, i1], '2026-12', 'refund').length === 1)
ok('monthsOf 去重倒序', JSON.stringify(L.monthsOf([e1, d])) === JSON.stringify(['2026-12', '2026-11']), JSON.stringify(L.monthsOf([e1, d])))
ok("shiftDay 跨月 -1 天", L.shiftDay('2026-03-01', -1) === '2026-02-28', L.shiftDay('2026-03-01', -1))
ok("shiftDay 跨年 +1 天", L.shiftDay('2026-12-31', 1) === '2027-01-01', L.shiftDay('2026-12-31', 1))
ok("monthOf", L.monthOf('2026-05-06') === '2026-05', L.monthOf('2026-05-06'))
ok('isOtherCat', L.isOtherCat('其他') && L.isOtherCat('其他退款') && !L.isOtherCat('餐饮'))
ok(
  'catsOf 8/5/3',
  L.catsOf('expense').length === 8 && L.catsOf('income').length === 5 && L.catsOf('refund').length === 3,
  [L.catsOf('expense').length, L.catsOf('income').length, L.catsOf('refund').length].join('/')
)
ok('iconOf 未知分类有兜底', L.iconOf('莫名其妙').length > 0)
ok('typeLabel 中文', L.typeLabel('expense') === '支出' && L.typeLabel('income') === '收入' && L.typeLabel('refund') === '退款')

// ---------- 4. db.uts ----------
console.log('[3] utils/db.uts 存储逻辑')
sandbox.__mem = {}
D.saveEntries([e1, r1, i1])
ok('saveEntries / loadEntries 往返 3 条', D.loadEntries().length === 3, D.loadEntries().length)
ok('backendName 是中文', D.backendName().length > 0, D.backendName())

D.addEntry(mk('expense', 500, '2026-12-05', '餐饮', '早餐'))
ok('addEntry 加到 4 条', D.loadEntries().length === 4, D.loadEntries().length)
ok('removeEntry 只删自己', D.removeEntry(mk('expense', 1, '2026-12-09', '餐饮', '').id) === 0)

sandbox.__mem = {}
const ex = mk('expense', 15000, '2026-12-01', '购物', '卫衣')
const rf = mk('refund', 2000, '2026-12-02', '购物退款', '', ex.id)
D.saveEntries([ex, rf])
ok('removeEntry 删支出连带删退款，返回 2', D.removeEntry(ex.id) === 2, D.removeEntry(ex.id))
ok('连带删除后库里为空', D.loadEntries().length === 0, D.loadEntries().length)

sandbox.__mem['taoqi-ledger-v1'] = JSON.stringify([
  { type: 'expense', cents: 100, date: '2026-12-01' },
  { type: 'nope', cents: 100, date: '2026-12-01' },
  { type: 'expense', cents: -5, date: '2026-12-01' },
  { type: 'expense', cents: 100, date: 'bad' }
])
ok('loadEntries 过滤脏数据只剩 1 条', D.loadEntries().length === 1, D.loadEntries().length)
sandbox.__mem['taoqi-ledger-v1'] = 'not json'
ok('坏 JSON 不抛错、返回空数组', D.loadEntries().length === 0)

sandbox.__mem = {}
ok('初始自定义分类为空', D.loadCustomCats().expense.length === 0)
D.rememberCustom('expense', '奶茶')
D.rememberCustom('expense', '宠物')
D.rememberCustom('expense', '奶茶')
const cc = D.loadCustomCats()
ok('rememberCustom 去重并置顶', cc.expense[0] === '奶茶' && cc.expense.length === 2, JSON.stringify(cc.expense))
for (let i = 0; i < 8; i++) D.rememberCustom('expense', '自定义' + i)
ok('自定义分类每类最多 6 个', D.loadCustomCats().expense.length === 6, D.loadCustomCats().expense.length)
ok('自定义分类不串类型', D.loadCustomCats().income.length === 0)

// ---------- 5. backup.uts ----------
console.log('[4] utils/backup.uts 备份解析')
const good = JSON.stringify({
  app: 'taoqi-ledger',
  version: 1,
  entries: [
    { id: 'a', type: 'expense', cents: 1234, category: '餐饮', date: '2026-12-01', memo: '早餐', created: 1 },
    { id: 'b', type: 'income', cents: 30000, category: '工资', date: '2026-12-02', memo: '', created: 2, refundFor: '' }
  ]
})
const parsed = B.parseBackupText(good)
ok('合法备份解析 2 条', parsed.length === 2, parsed.length)
ok('旧字段 refundFor 归一化', parsed.length > 1 && parsed[1].refund_for === '', parsed[1] && parsed[1].refund_for)

const dirty = JSON.stringify({
  entries: [
    { id: 'c', type: 'expense', cents: 500, category: '餐饮', date: '2026-12-03', memo: '', created: 3 },
    { id: 'd', type: 'expense', cents: -3, category: '餐饮', date: '2026-12-03', memo: '', created: 4 },
    { id: 'e', type: 'weird', cents: 100, category: '餐饮', date: '2026-12-03', memo: '', created: 5 },
    { id: 'f', type: 'expense', cents: 100, category: '餐饮', date: '2026/12/03', memo: '', created: 6 }
  ]
})
const fixed = B.parseBackupText(dirty)
ok('脏数据只留 1 条', fixed.length === 1, fixed.length)
ok('纯数组格式也能解析', B.parseBackupText(JSON.stringify([{ type: 'expense', cents: 100, date: '2026-12-05' }])).length === 1)
ok('坏 JSON 返回空数组', B.parseBackupText('{oops').length === 0)
ok('非备份对象返回空数组', B.parseBackupText(JSON.stringify({ hello: 1 })).length === 0)

const exported = (function () {
  sandbox.__mem = {}
  D.saveEntries([e1, r1, i1])
  return B.buildBackupText()
})()
const back = B.parseBackupText(exported)
ok('导出再导入条目数一致', back.length === 3, back.length)
ok('导出带 app 标记', exported.indexOf('taoqi-ledger') >= 0)
ok('isDateText 认 2026-12-05', L.isDateText('2026-12-05'))
ok('isDateText 拒 2026/12/05', !L.isDateText('2026/12/05'))
ok('isDateText 拒 2026-12-5', !L.isDateText('2026-12-5'))

// ---------- 结果 ----------
console.log('')
if (failed) {
  console.log('失败 ' + failed + ' 项')
  process.exitCode = 1
} else {
  console.log('全部通过：语法 + 模板 + ledger 逻辑 + db 存储 + 备份解析')
}
