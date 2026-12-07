/** 记账的业务规则：分类、金额换算、月度汇总、退款额度。 */

export const CATS = {
  expense: ['餐饮', '交通', '购物', '日用', '娱乐', '学习', '医疗', '其他'],
  income: ['工资', '兼职', '红包', '理财收益', '其他'],
  refund: ['购物退款', '订单退款', '其他退款']
}

export const TYPE_LABEL = {
  expense: '支出',
  income: '收入',
  refund: '退款'
}

export const FILTERS = [
  { key: 'all', label: '全部' },
  { key: 'expense', label: '支出' },
  { key: 'income', label: '收入' },
  { key: 'refund', label: '退款' }
]

export function pad2(n) {
  return String(n).padStart(2, '0')
}

export function dateNow() {
  const d = new Date()
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function monthNow() {
  return dateNow().slice(0, 7)
}

/** 元 -> 分，非法或 <= 0 返回 null。金额一律按「分」存整数，避免浮点误差。 */
export function toCents(v) {
  const n = Number(String(v == null ? '' : v).replace(/,/g, ''))
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.round((n + Number.EPSILON) * 100)
}

/** 分 -> ¥xx.xx */
export function fmt(cents) {
  return '¥' + (Number(cents || 0) / 100).toFixed(2)
}

export function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return String(Date.now()) + Math.random().toString(16).slice(2, 10)
}

/** 某笔支出已经被退回了多少分。 */
export function refundedOf(entries, expenseId) {
  return entries.filter((e) => e.type === 'refund' && e.refundFor === expenseId).reduce((s, e) => s + e.cents, 0)
}

/** 还能退多少分（原支出金额 - 已退）。 */
export function refundableOf(entries, expense) {
  return expense.cents - refundedOf(entries, expense.id)
}

/** 某月汇总：收入、支出（已扣退款）、结余。 */
export function summarize(entries, month) {
  let income = 0
  let expense = 0
  let refund = 0
  for (const e of entries) {
    if (!e.date || !e.date.startsWith(month)) continue
    if (e.type === 'income') income += e.cents
    else if (e.type === 'expense') expense += e.cents
    else if (e.type === 'refund') refund += e.cents
  }
  return {
    income,
    expense: Math.max(0, expense - refund),
    rawExpense: expense,
    refund,
    balance: income - expense + refund
  }
}

/** 某月、某个筛选条件下的列表，按日期 + 创建时间倒序。 */
export function listByMonth(entries, month, filter) {
  return entries
    .filter((e) => e.date && e.date.startsWith(month))
    .filter((e) => filter === 'all' || e.type === filter)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.created - a.created)
}
