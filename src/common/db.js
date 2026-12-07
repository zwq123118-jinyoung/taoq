/**
 * 数据层。
 *
 * App（Android / iOS，也就是打包出来的安装包）用 SQLite（plus.sqlite）落盘；
 * H5 / 微信小程序没有 SQLite，用 uni 的本地存储兜底，接口保持一致，
 * 页面代码只认下面 4 个函数，不关心底层是什么。
 */

const DB_NAME = 'taoqi_ledger'
const STORAGE_KEY = 'taoqi-ledger-v1'

/** SQL 字符串转义（plus.sqlite 不支持参数绑定，只能手动转义单引号） */
function esc(v) {
  return String(v == null ? '' : v).replace(/'/g, "''")
}

function insertSql(e) {
  const cents = Number(e.cents) || 0
  const created = Number(e.created) || Date.now()
  const refundFor = e.refundFor ? `'${esc(e.refundFor)}'` : 'NULL'
  return (
    `INSERT OR REPLACE INTO entries (id, type, cents, category, date, memo, refund_for, created) VALUES (` +
    `'${esc(e.id)}', '${esc(e.type)}', ${cents}, '${esc(e.category)}', '${esc(e.date)}', ` +
    `'${esc(e.memo)}', ${refundFor}, ${created})`
  )
}

const CREATE_SQL = [
  `CREATE TABLE IF NOT EXISTS entries (
     id TEXT PRIMARY KEY,
     type TEXT NOT NULL,
     cents INTEGER NOT NULL,
     category TEXT NOT NULL DEFAULT '',
     date TEXT NOT NULL,
     memo TEXT NOT NULL DEFAULT '',
     refund_for TEXT,
     created INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_entries_date ON entries (date)`,
  `CREATE INDEX IF NOT EXISTS idx_entries_refund_for ON entries (refund_for)`
]

// #ifdef APP-PLUS
let dbReady = null

function openOnce() {
  if (dbReady) return dbReady
  dbReady = new Promise((resolve, reject) => {
    plus.sqlite.openDatabase({
      name: DB_NAME,
      path: `_doc/${DB_NAME}.db`,
      success: () => resolve(true),
      fail: (err) => {
        dbReady = null
        reject(err)
      }
    })
  })
  return dbReady
}

function execSql(sql) {
  return new Promise((resolve, reject) => {
    plus.sqlite.executeSql({ name: DB_NAME, sql, success: resolve, fail: reject })
  })
}

function selectSql(sql) {
  return new Promise((resolve, reject) => {
    plus.sqlite.selectSql({ name: DB_NAME, sql, success: resolve, fail: reject })
  })
}
// #endif

// #ifndef APP-PLUS
function readStorage() {
  try {
    const raw = uni.getStorageSync(STORAGE_KEY)
    if (Array.isArray(raw)) return raw
    return raw ? JSON.parse(raw) : []
  } catch (e) {
    return []
  }
}

function writeStorage(list) {
  uni.setStorageSync(STORAGE_KEY, list)
  return true
}
// #endif

/** 初始化：建库建表。页面 onLoad 和 App onLaunch 都会调，内部幂等。 */
export function initDb() {
  // #ifdef APP-PLUS
  return openOnce().then(() => execSql(CREATE_SQL))
  // #endif
  // #ifndef APP-PLUS
  return Promise.resolve(true)
  // #endif
}

/** 读全部记录，按日期倒序。 */
export function fetchAll() {
  // #ifdef APP-PLUS
  return initDb()
    .then(() => selectSql('SELECT * FROM entries ORDER BY date DESC, created DESC'))
    .then((rows) =>
      (rows || []).map((r) => ({
        id: r.id,
        type: r.type,
        cents: Number(r.cents),
        category: r.category,
        date: r.date,
        memo: r.memo || '',
        refundFor: r.refund_for || null,
        created: Number(r.created)
      }))
    )
  // #endif
  // #ifndef APP-PLUS
  return Promise.resolve(readStorage())
  // #endif
}

/** 新增一条。 */
export function addEntry(entry) {
  // #ifdef APP-PLUS
  return initDb().then(() => execSql(insertSql(entry)))
  // #endif
  // #ifndef APP-PLUS
  return fetchAll().then((list) => {
    list.push(entry)
    return writeStorage(list)
  })
  // #endif
}

/** 删除一条；如果它是支出，连带删掉挂在它名下的退款记录。 */
export function removeEntry(id) {
  // #ifdef APP-PLUS
  return initDb().then(() =>
    execSql([`DELETE FROM entries WHERE refund_for = '${esc(id)}'`, `DELETE FROM entries WHERE id = '${esc(id)}'`])
  )
  // #endif
  // #ifndef APP-PLUS
  return fetchAll().then((list) => writeStorage(list.filter((e) => e.id !== id && e.refundFor !== id)))
  // #endif
}

/** 整表替换（导入备份用）。 */
export function replaceAll(list) {
  // #ifdef APP-PLUS
  return initDb().then(async () => {
    await execSql('DELETE FROM entries')
    const stmts = list.map(insertSql)
    for (let i = 0; i < stmts.length; i += 50) {
      await execSql(stmts.slice(i, i + 50))
    }
    return true
  })
  // #endif
  // #ifndef APP-PLUS
  return Promise.resolve(writeStorage(list))
  // #endif
}

/** 当前用的存储引擎名字，页面上给用户看的。 */
export function storageName() {
  // #ifdef APP-PLUS
  return 'SQLite'
  // #endif
  // #ifndef APP-PLUS
  return '本地存储'
  // #endif
}
