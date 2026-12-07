/* 桃气记账 · 页面逻辑（原生 DOM，无构建、无框架）
 * 依赖同页注入的 ledger.js：summarize / listByMonth / fmt / toCents / dateNow / monthNow / CATS / newId
 * 存储：有 Android SQLite 桥（window.Taoqi）就用 SQLite，否则退回 localStorage。
 */
;(function () {
  var BK = typeof window !== 'undefined' && window.Taoqi ? window.Taoqi : null
  var useSql = false
  try {
    useSql = !!(BK && BK.hasDb && BK.hasDb())
  } catch (e) {
    useSql = false
  }

  var KEY = 'taoqi-ledger-v1'

  // 分类 → 手绘图标
  var ICON_BY_NAME = {
    餐饮: 'food',
    交通: 'bus',
    购物: 'bag',
    日用: 'home',
    娱乐: 'game',
    学习: 'book',
    医疗: 'pill',
    工资: 'wallet',
    兼职: 'clock',
    红包: 'gift',
    理财收益: 'chart',
    购物退款: 'box',
    订单退款: 'receipt',
    其他: 'dots',
    其他退款: 'dots'
  }
  var TYPE_ICON = { expense: 'bag', income: 'yuan', refund: 'refund' }

  var $ = function (id) {
    return document.getElementById(id)
  }
  function svgIcon(name, cls) {
    var n = name || 'dots'
    return (
      '<svg class="ic ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + n + '" xlink:href="#i-' + n +
      '"></use></svg>'
    )
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    })
  }
  function q(v) {
    return "'" + String(v == null ? '' : v).replace(/'/g, "''") + "'"
  }
  function iconOf(x) {
    return ICON_BY_NAME[x.category] || TYPE_ICON[x.type] || 'dots'
  }

  // ---------------- 存储后端 ----------------
  function insertSql(e) {
    var refundFor = e.refundFor ? q(e.refundFor) : 'NULL'
    return (
      'INSERT OR REPLACE INTO entries (id,type,cents,category,date,memo,refund_for,created) VALUES (' +
      q(e.id) + ',' + q(e.type) + ',' + (Number(e.cents) || 0) + ',' + q(e.category) + ',' +
      q(e.date) + ',' + q(e.memo) + ',' + refundFor + ',' + (Number(e.created) || Date.now()) + ')'
    )
  }

  var store = useSql
    ? {
        name: 'SQLite',
        all: function () {
          var rows = []
          try {
            rows = JSON.parse(
              BK.query(
                'SELECT id,type,cents,category,date,memo,refund_for,created FROM entries ORDER BY date DESC, created DESC'
              ) || '[]'
            )
          } catch (e) {
            rows = []
          }
          return rows.map(function (r) {
            return {
              id: r.id,
              type: r.type,
              cents: Number(r.cents),
              category: r.category,
              date: r.date,
              memo: r.memo || '',
              refundFor: r.refund_for || null,
              created: Number(r.created)
            }
          })
        },
        add: function (e) {
          BK.exec(insertSql(e))
        },
        remove: function (id) {
          BK.exec('DELETE FROM entries WHERE refund_for=' + q(id))
          BK.exec('DELETE FROM entries WHERE id=' + q(id))
        },
        replaceAll: function (list) {
          BK.exec('DELETE FROM entries')
          for (var i = 0; i < list.length; i++) BK.exec(insertSql(list[i]))
        }
      }
    : {
        name: '本地存储',
        all: function () {
          try {
            var raw = localStorage.getItem(KEY) || '[]'
            var arr = JSON.parse(raw)
            return Array.isArray(arr) ? arr : []
          } catch (e) {
            return []
          }
        },
        add: function (e) {
          var list = store.all()
          list.push(e)
          localStorage.setItem(KEY, JSON.stringify(list))
        },
        remove: function (id) {
          var list = store.all().filter(function (e) {
            return e.id !== id && e.refundFor !== id
          })
          localStorage.setItem(KEY, JSON.stringify(list))
        },
        replaceAll: function (list) {
          localStorage.setItem(KEY, JSON.stringify(list))
        }
      }

  // ---------------- 状态 ----------------
  var entries = []
  var filter = 'all'
  var formType = 'expense'
  var chosenCat = {}
  var chosenDate = dateNow()
  var chosenRefund = ''
  var customName = ''
  var curMonth = monthNow()
  var calYear = 0
  var calMonth = 0
  var toastTimer = null
  var startY = null

  var CUSTOM_KEY = 'taoqi-custom-cats-v1'
  var customCats = (function () {
    try {
      var o = JSON.parse(localStorage.getItem(CUSTOM_KEY) || '{}')
      return { expense: o.expense || [], income: o.income || [], refund: o.refund || [] }
    } catch (e) {
      return { expense: [], income: [], refund: [] }
    }
  })()

  function rememberCustom(type, name) {
    name = String(name || '').trim()
    if (!name) return
    var list = customCats[type] || (customCats[type] = [])
    if (list.indexOf(name) < 0) list.unshift(name)
    customCats[type] = list.slice(0, 6)
    try {
      localStorage.setItem(CUSTOM_KEY, JSON.stringify(customCats))
    } catch (e) {}
  }

  function isOtherCat(c) {
    return c === '其他' || c === '其他退款'
  }

  function reload() {
    entries = store.all()
  }

  function toast(text) {
    var el = $('toast')
    el.textContent = text
    el.classList.add('show')
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(function () {
      el.classList.remove('show')
    }, 2400)
  }

  // ---------------- 渲染 ----------------
  function monthOptions() {
    var set = {}
    set[monthNow()] = 1
    entries.forEach(function (e) {
      if (e.date) set[String(e.date).slice(0, 7)] = 1
    })
    return Object.keys(set).sort().reverse()
  }

  function fillMonth(keep) {
    var months = monthOptions()
    var current = keep && months.indexOf(keep) >= 0 ? keep : months[0]
    curMonth = current
    $('monthText').textContent = current
    buildMonthItems('')
    $('monthSearch').value = ''
    return current
  }

  function buildMonthItems(keyword) {
    var months = monthOptions()
    var kw = String(keyword || '').trim()
    var list = kw ? months.filter(function (m) { return m.indexOf(kw) >= 0 }) : months
    $('monthList').innerHTML = list.length
      ? list
          .map(function (m) {
            var on = m === curMonth
            return (
              '<button type="button" class="dd-item' + (on ? ' on' : '') + '" data-month="' + esc(m) + '">' +
              svgIcon('calendar', 'sm') +
              '<span class="dd-item-main">' + m + '</span>' +
              '</button>'
            )
          })
          .join('')
      : '<div class="dd-empty">没有匹配的月份</div>'
  }

  function rowHtml(x) {
    var sign = x.type === 'expense' ? '-' : '+'
    var kind = x.type === 'expense' ? '支出' : x.type === 'income' ? '收入' : '退款'
    var sub = esc(x.date) + ' · ' + kind + (x.type === 'refund' ? ' · 已退回到原支出' : '')
    return (
      '<div class="row">' +
      '<span class="row-icon t-' + x.type + '">' + svgIcon(iconOf(x)) + '</span>' +
      '<div class="row-main">' +
      '<span class="row-title">' + esc(x.category) + (x.memo ? ' · ' + esc(x.memo) : '') + '</span>' +
      '<span class="row-sub">' + sub + '</span>' +
      '</div>' +
      '<div class="row-side">' +
      '<span class="row-amount t-' + x.type + '">' + sign + fmt(x.cents) + '</span>' +
      '<button class="del-btn" data-del="' + esc(x.id) + '" aria-label="删除这条记录">' +
      svgIcon('trash', 'sm') +
      '</button>' +
      '</div>' +
      '</div>'
    )
  }

  function render(prefer) {
    var month = fillMonth(prefer || curMonth)
    var s = summarize(entries, month)
    $('income').textContent = fmt(s.income)
    $('expense').textContent = fmt(s.expense)
    $('balance').textContent = fmt(s.balance)

    var rows = listByMonth(entries, month, filter)
    $('list').innerHTML = rows.length
      ? rows.map(rowHtml).join('')
      : '<div class="empty"><span class="big">' + svgIcon('peach', 'peach-lg') + '</span>这个月还没有记录<br>点上面的按钮记下第一笔吧</div>'
  }

  // ---------------- 记账弹层 ----------------
  function catList(type) {
    var base = (CATS[type] || ['其他']).slice()
    var extra = (customCats[type] || []).filter(function (n) {
      return base.indexOf(n) < 0
    })
    return base.concat(extra)
  }

  function buildCatGrid() {
    var cats = catList(formType)
    if (cats.indexOf(chosenCat[formType]) < 0) chosenCat[formType] = cats[0]
    $('catGrid').style.gridTemplateColumns = 'repeat(' + (cats.length >= 8 ? 4 : cats.length) + ', 1fr)'
    $('catGrid').innerHTML = cats
      .map(function (c) {
        var on = c === chosenCat[formType]
        return (
          '<button class="cat' + (on ? ' active' : '') + '" data-cat="' + esc(c) + '">' +
          svgIcon(ICON_BY_NAME[c] || 'dots') +
          '<span>' + esc(c) + '</span>' +
          '</button>'
        )
      })
      .join('')
    syncCustomCat()
  }

  // 选中「其他 / 其他退款」时才出现自定义分类输入框
  function syncCustomCat() {
    var other = isOtherCat(chosenCat[formType])
    $('customCatBox').classList.toggle('show', other)
    if (!other) {
      customName = ''
      $('customCat').value = ''
    } else {
      $('customCat').value = customName
    }
  }

  function setType(t) {
    formType = t
    customName = ''
    var segs = document.querySelectorAll('.seg')
    for (var i = 0; i < segs.length; i++) {
      segs[i].classList.toggle('active', segs[i].getAttribute('data-type') === t)
    }
    $('formTitle').textContent = t === 'expense' ? '记一笔支出' : t === 'income' ? '记一笔收入' : '登记一笔退款'
    $('refundBox').classList.toggle('hidden', t !== 'refund')
    buildCatGrid()
    if (t === 'refund') fillRefundTargets()
  }

  function refundTargets() {
    return entries
      .filter(function (e) {
        return e.type === 'expense' && refundableOf(entries, e) > 0
      })
      .sort(function (a, b) {
        return String(b.date).localeCompare(String(a.date)) || b.created - a.created
      })
  }

  function refundLabel(e) {
    return (
      e.date + ' · ' + e.category + (e.memo ? ' ' + e.memo : '') + ' · ' + fmt(e.cents) +
      '（已退 ' + fmt(refundedOf(entries, e.id)) + '）'
    )
  }

  function fillRefundTargets() {
    var list = refundTargets()
    chosenRefund = ''
    $('refundText').textContent = list.length ? '选择要退的那笔支出' : '暂无可退款的支出'
    $('refundSearch').value = ''
    renderRefundItems('')
  }

  function renderRefundItems(keyword) {
    var list = refundTargets()
    var k = String(keyword || '').trim()
    if (k) {
      list = list.filter(function (e) {
        return (e.category + ' ' + (e.memo || '') + ' ' + fmt(e.cents) + ' ' + e.date).indexOf(k) >= 0
      })
    }
    $('refundList').innerHTML = list.length
      ? list
          .map(function (e) {
            var on = e.id === chosenRefund
            return (
              '<button type="button" class="dd-item' + (on ? ' on' : '') + '" data-refund="' + esc(e.id) + '">' +
              svgIcon(iconOf(e), 'sm') +
              '<span class="dd-item-main">' + esc(refundLabel(e)) + '</span>' +
              '</button>'
            )
          })
          .join('')
      : '<div class="dd-empty">' + (k ? '没搜到，换个词试试' : '暂无可退款的支出') + '</div>'
  }

  // ---------------- 日期日历 ----------------
  function pad2(n) {
    return n < 10 ? '0' + n : '' + n
  }

  function setDate(v) {
    chosenDate = v
    $('dateText').textContent = String(v).replace(/-/g, '/')
  }

  function openCalendar() {
    var d = chosenDate.split('-')
    calYear = Number(d[0]) || Number(dateNow().slice(0, 4))
    calMonth = (Number(d[1]) || 1) - 1
    buildCalendar()
  }

  function buildCalendar() {
    var first = new Date(calYear, calMonth, 1)
    var startDow = (first.getDay() + 6) % 7
    var daysInMonth = new Date(calYear, calMonth + 1, 0).getDate()
    var prevDays = new Date(calYear, calMonth, 0).getDate()
    var today = dateNow()
    $('calTitle').textContent = calYear + ' 年 ' + (calMonth + 1) + ' 月'
    var html = ''
    for (var i = 0; i < startDow; i++) {
      html += '<button type="button" class="cal-day other" disabled>' + (prevDays - startDow + 1 + i) + '</button>'
    }
    for (var d = 1; d <= daysInMonth; d++) {
      var ds = calYear + '-' + pad2(calMonth + 1) + '-' + pad2(d)
      html +=
        '<button type="button" class="cal-day' + (ds === today ? ' today' : '') + (ds === chosenDate ? ' on' : '') +
        '" data-day="' + ds + '">' + d + '</button>'
    }
    var rest = (7 - ((startDow + daysInMonth) % 7)) % 7
    for (var j = 1; j <= rest; j++) {
      html += '<button type="button" class="cal-day other" disabled>' + j + '</button>'
    }
    $('calGrid').innerHTML = html
  }

  // ---------------- 下拉开关 ----------------
  var DD_IDS = ['monthDD', 'refundDD', 'dateDD']

  function closeDD(except) {
    DD_IDS.forEach(function (id) {
      if (id !== except) $(id).classList.remove('open')
    })
  }

  function toggleDD(id) {
    var el = $(id)
    var willOpen = !el.classList.contains('open')
    closeDD(id)
    el.classList.toggle('open', willOpen)
    if (!willOpen) return
    var input = el.querySelector('.dd-input')
    if (id === 'dateDD') openCalendar()
    if (id === 'monthDD') {
      $('monthSearch').value = ''
      buildMonthItems('')
    }
    if (id === 'refundDD') {
      $('refundSearch').value = ''
      renderRefundItems('')
    }
    if (input) setTimeout(function () { input.focus() }, 80)
  }

  function openSheet(t) {
    formType = t
    customName = ''
    $('amount').value = ''
    $('memo').value = ''
    $('customCat').value = ''
    setDate(dateNow())
    fillRefundTargets()
    setType(t)
    closeDD()
    $('mask').classList.add('show')
    $('sheet').classList.add('show')
    document.body.classList.add('lock')
    document.documentElement.classList.add('lock')
    setTimeout(function () {
      $('amount').focus()
    }, 260)
  }

  function closeSheet() {
    closeDD()
    $('mask').classList.remove('show')
    $('sheet').classList.remove('show')
    document.body.classList.remove('lock')
    document.documentElement.classList.remove('lock')
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur()
  }

  function saveEntry() {
    var cents = toCents($('amount').value)
    if (!cents) {
      toast('请输入大于 0 的金额')
      return
    }
    var refundFor = null
    if (formType === 'refund') {
      var target = null
      for (var i = 0; i < entries.length; i++) if (entries[i].id === chosenRefund) target = entries[i]
      if (!target) {
        toast('请先选择一笔原支出')
        return
      }
      var left = refundableOf(entries, target)
      if (cents > left) {
        toast('退款超过这笔支出尚未退回的 ' + fmt(left))
        return
      }
      refundFor = target.id
    }
    var cat = chosenCat[formType] || (CATS[formType] || ['其他'])[0]
    if (isOtherCat(cat) && String(customName || '').trim()) {
      cat = customName.trim()
      rememberCustom(formType, cat)
      chosenCat[formType] = cat
      customName = ''
    }
    var entry = {
      id: newId(),
      type: formType,
      cents: cents,
      category: cat,
      date: chosenDate || dateNow(),
      memo: $('memo').value.trim(),
      refundFor: refundFor,
      created: Date.now()
    }
    try {
      store.add(entry)
      reload()
      closeSheet()
      render()
      toast('已保存，金额精确到分')
    } catch (e) {
      toast('保存失败：' + (e.message || e))
    }
  }

  function removeOne(id) {
    var x = null
    for (var i = 0; i < entries.length; i++) if (entries[i].id === id) x = entries[i]
    if (!x) return
    var linked = x.type === 'expense'
      ? entries.filter(function (e) {
          return e.type === 'refund' && e.refundFor === id
        })
      : []
    var msg = '确定删除这条记录吗？'
    if (linked.length) msg += '\n这笔支出关联了 ' + linked.length + ' 条退款，会一并删除，避免账目失真。'
    if (!window.confirm(msg)) return
    store.remove(id)
    reload()
    render()
    toast('已删除')
  }

  // ---------------- 备份 ----------------
  function buildBackup() {
    return JSON.stringify(
      { app: '桃气记账', version: 1, exportedAt: new Date().toISOString(), storage: store.name, entries: entries },
      null,
      2
    )
  }

  function exportData() {
    var text = buildBackup()
    var name = '桃气记账备份-' + dateNow() + '.json'
    if (BK) {
      if (BK.saveBackup) {
        var path = BK.saveBackup(name, text)
        if (path) {
          toast('已保存到 ' + path)
          return
        }
      }
      if (BK.copy) {
        BK.copy(text)
        toast('备份内容已复制到剪贴板')
        return
      }
    }
    try {
      var blob = new Blob([text], { type: 'application/json' })
      var a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = name
      a.click()
      setTimeout(function () {
        URL.revokeObjectURL(a.href)
      }, 1000)
      toast('备份文件已导出')
    } catch (e) {
      toast('导出失败：' + (e.message || e))
    }
  }

  function parseBackup(text) {
    var data = JSON.parse(text)
    var arr = Array.isArray(data) ? data : data && data.entries
    if (!Array.isArray(arr)) throw new Error('bad backup')
    return arr
      .filter(function (x) {
        return x && ['expense', 'income', 'refund'].indexOf(x.type) >= 0
      })
      .filter(function (x) {
        return Number.isInteger(x.cents) && x.cents > 0
      })
      .filter(function (x) {
        return typeof x.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.date)
      })
      .map(function (x) {
        return {
          id: String(x.id || '') || newId(),
          type: x.type,
          cents: x.cents,
          category: String(x.category || '其他'),
          date: x.date,
          memo: String(x.memo || ''),
          refundFor: x.refundFor || x.refund_for || null,
          created: Number(x.created) || Date.now()
        }
      })
  }

  function applyImport(text) {
    var list
    try {
      list = parseBackup(text)
    } catch (e) {
      toast('文件格式不正确，未能导入')
      return
    }
    if (!list.length) {
      toast('备份里没有可导入的记录')
      return
    }
    if (!window.confirm('导入会替换本机当前账目（共 ' + list.length + ' 条），建议先导出备份。确定继续吗？')) return
    try {
      store.replaceAll(list)
      var months = list
        .map(function (e) {
          return String(e.date).slice(0, 7)
        })
        .sort()
      reload()
      render(months[months.length - 1] || monthNow())
      toast('导入完成，共 ' + list.length + ' 条')
    } catch (e) {
      toast('导入失败：' + (e.message || e))
    }
  }

  function importData() {
    if (BK && BK.paste) {
      var text = BK.paste() || ''
      if (!text) {
        toast('剪贴板是空的：先复制备份 JSON 再导入')
        return
      }
      applyImport(text)
      return
    }
    $('importFile').click()
  }

  // ---------------- 事件 ----------------
  function bind() {
    $('today').textContent = dateNow()

    var opens = document.querySelectorAll('[data-open]')
    for (var i = 0; i < opens.length; i++) {
      opens[i].addEventListener('click', function () {
        openSheet(this.getAttribute('data-open'))
      })
    }

    var segs = document.querySelectorAll('.seg')
    for (var j = 0; j < segs.length; j++) {
      segs[j].addEventListener('click', function () {
        setType(this.getAttribute('data-type'))
      })
    }

    var chips = document.querySelectorAll('.chip')
    for (var k = 0; k < chips.length; k++) {
      chips[k].addEventListener('click', function () {
        filter = this.getAttribute('data-filter')
        for (var n = 0; n < chips.length; n++) chips[n].classList.toggle('active', chips[n] === this)
        render()
      })
    }

    $('catGrid').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.cat') : null
      if (!btn) return
      chosenCat[formType] = btn.getAttribute('data-cat')
      var all = $('catGrid').querySelectorAll('.cat')
      for (var i = 0; i < all.length; i++) all[i].classList.toggle('active', all[i] === btn)
      syncCustomCat()
      if (isOtherCat(chosenCat[formType])) {
        setTimeout(function () {
          $('customCat').focus()
        }, 120)
      }
    })

    $('customCat').addEventListener('input', function () {
      customName = this.value
    })

    // 月份：可搜索下拉
    $('monthBtn').addEventListener('click', function (e) {
      e.stopPropagation()
      toggleDD('monthDD')
    })
    $('monthSearch').addEventListener('click', function (e) {
      e.stopPropagation()
    })
    $('monthSearch').addEventListener('input', function () {
      buildMonthItems(this.value)
    })
    $('monthList').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-month]') : null
      if (!btn) return
      closeDD()
      render(btn.getAttribute('data-month'))
    })

    // 退款：可搜索下拉
    $('refundBtn').addEventListener('click', function (e) {
      e.stopPropagation()
      toggleDD('refundDD')
    })
    $('refundSearch').addEventListener('click', function (e) {
      e.stopPropagation()
    })
    $('refundSearch').addEventListener('input', function () {
      renderRefundItems(this.value)
    })
    $('refundList').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-refund]') : null
      if (!btn) return
      chosenRefund = btn.getAttribute('data-refund')
      var x = null
      for (var i = 0; i < entries.length; i++) if (entries[i].id === chosenRefund) x = entries[i]
      $('refundText').textContent = x ? refundLabel(x) : '选择要退的那笔支出'
      renderRefundItems($('refundSearch').value)
      closeDD()
    })

    // 日期：自绘日历
    $('dateBtn').addEventListener('click', function (e) {
      e.stopPropagation()
      toggleDD('dateDD')
    })
    $('calPrev').addEventListener('click', function (e) {
      e.stopPropagation()
      calMonth--
      if (calMonth < 0) {
        calMonth = 11
        calYear--
      }
      buildCalendar()
    })
    $('calNext').addEventListener('click', function (e) {
      e.stopPropagation()
      calMonth++
      if (calMonth > 11) {
        calMonth = 0
        calYear++
      }
      buildCalendar()
    })
    $('calGrid').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-day]') : null
      if (!btn) return
      setDate(btn.getAttribute('data-day'))
      buildCalendar()
      closeDD()
    })
    var quicks = document.querySelectorAll('.cal-quick button')
    for (var qi = 0; qi < quicks.length; qi++) {
      quicks[qi].addEventListener('click', function (e) {
        e.stopPropagation()
        var back = Number(this.getAttribute('data-quick')) || 0
        var d = new Date()
        d.setDate(d.getDate() - back)
        setDate(d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()))
        openCalendar()
        closeDD()
      })
    }

    // 点空白处收起所有下拉
    document.addEventListener('click', function (e) {
      var inside = e.target.closest && e.target.closest('.dd')
      if (!inside) closeDD()
    })

    $('btnClose').addEventListener('click', closeSheet)
    $('btnSave').addEventListener('click', saveEntry)
    $('btnExport').addEventListener('click', exportData)
    $('btnImport').addEventListener('click', importData)
    $('mask').addEventListener('click', closeSheet)

    $('list').addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-del]') : null
      if (btn) removeOne(btn.getAttribute('data-del'))
    })

    $('importFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0]
      if (!f) return
      var reader = new FileReader()
      reader.onload = function () {
        applyImport(String(reader.result))
      }
      reader.readAsText(f)
      e.target.value = ''
    })

    // 输入框获得焦点时滚进可视区（避免被键盘挡住）
    var fields = document.querySelectorAll('#amount, #memo, #customCat')
    for (var m = 0; m < fields.length; m++) {
      fields[m].addEventListener('focus', function () {
        var el = this
        setTimeout(function () {
          if (el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
        }, 320)
      })
    }

    // 页面上半屏向下滑动 → 快速记账
    document.addEventListener(
      'touchstart',
      function (e) {
        if (e.touches.length === 1) startY = e.touches[0].clientY
      },
      { passive: true }
    )
    document.addEventListener(
      'touchend',
      function (e) {
        if (startY === null) return
        var end = e.changedTouches && e.changedTouches[0]
        var dy = end ? end.clientY - startY : 0
        var busy = $('sheet').classList.contains('show')
        if (startY < 95 && dy > 95 && !busy) openSheet('expense')
        startY = null
      },
      { passive: true }
    )

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && $('sheet').classList.contains('show')) closeSheet()
    })
  }

  function init() {
    $('storageNote').textContent =
      '账目保存在本机「' + store.name + '」，不会自动上传。建议定期「导出」保存 JSON 备份；换手机或清理数据前先备份一次。'
    reload()
    chosenCat.expense = (CATS.expense || ['其他'])[0]
    setDate(dateNow())
    bind()
    render()
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init)
  else init()
})()
