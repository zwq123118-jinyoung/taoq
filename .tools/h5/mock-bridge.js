/* 测试用：模拟 Android 原生桥 window.Taoqi（只在 .tmp/mock.html 里注入，不进 APK）
 * 目的：在桌面浏览器里跑通「SQLite 后端」这条真实设备才会走的代码路径。
 */
;(function () {
  var rows = []
  var lastSaved = ''
  var clip = ''

  function unquote(s) {
    return String(s || '').replace(/^'/, '').replace(/'$/, '').replace(/''/g, "'")
  }

  function parseInsert(sql) {
    var colsPart = sql.slice(sql.indexOf('(') + 1, sql.indexOf(')'))
    var cols = colsPart.split(',').map(function (c) {
      return c.trim()
    })
    var valsPart = sql.slice(sql.lastIndexOf('VALUES') + 6, sql.lastIndexOf(')'))
    var vals = []
    var re = /'((?:[^']|'')*)'|NULL|(-?\d+(?:\.\d+)?)/g
    var m
    while ((m = re.exec(valsPart)) !== null) {
      if (m[1] !== undefined) vals.push(m[1].replace(/''/g, "'"))
      else if (m[2] !== undefined) vals.push(Number(m[2]))
      else vals.push(null)
    }
    var row = {}
    cols.forEach(function (c, i) {
      row[c] = vals[i] === undefined ? null : vals[i]
    })
    return row
  }

  window.Taoqi = {
    hasDb: function () {
      return true
    },
    exec: function (sql) {
      var s = String(sql || '').trim()
      if (/^DELETE FROM entries WHERE refund_for=/.test(s)) {
        var rf = unquote(s.slice('DELETE FROM entries WHERE refund_for='.length))
        rows = rows.filter(function (r) {
          return r.refund_for !== rf
        })
        return
      }
      if (/^DELETE FROM entries WHERE id=/.test(s)) {
        var id = unquote(s.slice('DELETE FROM entries WHERE id='.length))
        rows = rows.filter(function (r) {
          return r.id !== id
        })
        return
      }
      if (/^DELETE FROM entries$/.test(s)) {
        rows = []
        return
      }
      if (/^INSERT OR REPLACE INTO entries/.test(s)) {
        var row = parseInsert(s)
        rows = rows.filter(function (r) {
          return r.id !== row.id
        })
        rows.push(row)
        return
      }
      throw new Error('mock: 不认识的 SQL → ' + s)
    },
    query: function (sql) {
      var copy = rows.slice().sort(function (a, b) {
        if (a.date !== b.date) return String(b.date).localeCompare(String(a.date))
        return b.created - a.created
      })
      return JSON.stringify(copy)
    },
    saveBackup: function (name, content) {
      lastSaved = content
      window.__savedBackup = { name: name, content: content }
      return 'Download/TaoqiBackup/' + name
    },
    copy: function (t) {
      clip = t
      window.__clip = t
    },
    paste: function () {
      return clip
    },
    toast: function (msg) {
      window.__nativeToasts = (window.__nativeToasts || []).concat(String(msg))
    }
  }
})()
