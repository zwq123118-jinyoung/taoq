<template>
  <view class="page" @touchstart="onTouchStart" @touchend="onTouchEnd">
    <view class="wrap">
      <view class="top">
        <view>
          <view class="brand">🌸 桃气记账</view>
          <view class="sub">把每一笔小日子，都记得清清楚楚</view>
        </view>
        <view class="pill">{{ today }}</view>
      </view>

      <view class="balance">
        <view class="label">本月结余</view>
        <view class="amount">{{ fmt(balance) }}</view>
        <view class="stats">
          <view class="stat">
            <text class="small">本月收入</text>
            <text class="big">{{ fmt(income) }}</text>
          </view>
          <view class="stat">
            <text class="small">本月支出（已扣退款）</text>
            <text class="big">{{ fmt(expense) }}</text>
          </view>
        </view>
      </view>

      <view class="actions">
        <button class="action" @tap="openForm('expense')">
          <text class="ico">🛍️</text>
          <text>记支出</text>
        </button>
        <button class="action" @tap="openForm('income')">
          <text class="ico">🌷</text>
          <text>记收入</text>
        </button>
        <button class="action" @tap="openForm('refund')">
          <text class="ico">↩️</text>
          <text>记退款</text>
        </button>
      </view>

      <view class="panel">
        <view class="panelhead">
          <text class="h2">收支明细</text>
          <picker mode="date" fields="month" :value="month" @change="onMonthChange">
            <view class="month">{{ month }}</view>
          </picker>
        </view>

        <view class="filters">
          <view
            v-for="f in filters"
            :key="f.key"
            class="filter"
            :class="{ active: filter === f.key }"
            @tap="filter = f.key"
          >
            {{ f.label }}
          </view>
        </view>

        <view v-if="!rows.length" class="empty">这个月还没有记录，点上方按钮记下第一笔吧 🌷</view>

        <view v-for="x in rows" :key="x.id" class="item">
          <view class="icon">{{ iconOf(x) }}</view>
          <view class="details">
            <text class="b">{{ x.category }}{{ x.memo ? ' · ' + x.memo : '' }}</text>
            <text class="small">{{ x.date }} · {{ labelOf(x) }}</text>
          </view>
          <view class="money" :class="x.type">
            <text class="num">{{ signOf(x) }}{{ fmt(x.cents) }}</text>
            <text class="danger" @tap.stop="onDelete(x.id)">删除</text>
          </view>
        </view>
      </view>

      <view class="panel">
        <view class="panelhead">
          <text class="h2">数据与备份</text>
          <view class="tools">
            <view class="tool" @tap="onExport">导出备份</view>
            <view class="tool" @tap="onImport">导入备份</view>
          </view>
        </view>
        <view class="note">
          账目保存在本机 {{ engine }}，不会自动上传。建议定期「导出备份」保存 JSON 文件；换手机或清理数据前先备份。
        </view>
      </view>

      <view class="note">
        小提示：在本页面向下滑动，可快速打开记账窗口。金额按「分」保存，显示两位小数；退款需关联原支出，累计退款不能超过原支出金额。
      </view>
    </view>

    <view v-if="showForm" class="modal" @tap="closeForm">
      <view class="sheet" @tap.stop>
        <view class="sheethead">
          <text class="h3">{{ formTitle }}</text>
          <text class="close" @tap="closeForm">×</text>
        </view>

        <view class="tabs">
          <view
            v-for="t in tabs"
            :key="t.key"
            class="tab"
            :class="{ active: form.type === t.key }"
            @tap="setType(t.key)"
          >
            {{ t.label }}
          </view>
        </view>

        <view class="label">金额（元）</view>
        <input
          class="input amountinput"
          type="digit"
          v-model="form.amount"
          placeholder="0.00"
          :focus="amountFocus"
        />

        <view v-if="form.type === 'refund'">
          <view class="label">关联原支出</view>
          <picker mode="selector" :range="refundLabels" :value="refundIndex" @change="onRefundPick">
            <view class="field">{{ refundLabels[refundIndex] || '暂无可退款的支出' }}</view>
          </picker>
        </view>

        <view class="row">
          <view>
            <view class="label">分类</view>
            <picker mode="selector" :range="catList" :value="catIndex" @change="onCatPick">
              <view class="field">{{ catList[catIndex] }}</view>
            </picker>
          </view>
          <view>
            <view class="label">日期</view>
            <picker mode="date" :value="form.date" @change="onDatePick">
              <view class="field">{{ form.date }}</view>
            </picker>
          </view>
        </view>

        <view class="label">备注（选填）</view>
        <input class="input" v-model="form.memo" maxlength="60" placeholder="例如：早餐、交通、工资到账" />

        <button class="primary" :loading="saving" @tap="saveEntry">保存这笔账</button>
      </view>
    </view>

    <view class="toast" :class="{ show: toastShow }">{{ toastText }}</view>
  </view>
</template>

<script>
import { initDb, fetchAll, addEntry, removeEntry as removeEntryDb, replaceAll, storageName } from '../../common/db'
import { CATS, FILTERS, fmt, toCents, newId, dateNow, monthNow, summarize, listByMonth, refundedOf, refundableOf } from '../../common/ledger'
import { exportBackup, importBackupText, parseBackup } from '../../common/backup'

export default {
  data() {
    return {
      entries: [],
      month: monthNow(),
      today: dateNow(),
      filter: 'all',
      filters: FILTERS,
      tabs: [
        { key: 'expense', label: '支出' },
        { key: 'income', label: '收入' },
        { key: 'refund', label: '退款' }
      ],
      engine: '',
      showForm: false,
      saving: false,
      catIndex: 0,
      refundIndex: 0,
      amountFocus: false,
      startY: null,
      toastText: '',
      toastShow: false,
      toastTimer: null,
      form: {
        type: 'expense',
        amount: '',
        date: dateNow(),
        memo: ''
      }
    }
  },
  computed: {
    summary() {
      return summarize(this.entries, this.month)
    },
    income() {
      return this.summary.income
    },
    expense() {
      return this.summary.expense
    },
    balance() {
      return this.summary.balance
    },
    rows() {
      return listByMonth(this.entries, this.month, this.filter)
    },
    catList() {
      return CATS[this.form.type] || CATS.expense
    },
    formTitle() {
      if (this.form.type === 'income') return '记一笔收入'
      if (this.form.type === 'refund') return '登记一笔退款'
      return '记一笔支出'
    },
    refundTargets() {
      return this.entries
        .filter((e) => e.type === 'expense' && refundableOf(this.entries, e) > 0)
        .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.created - a.created)
    },
    refundLabels() {
      return this.refundTargets.map(
        (e) => `${e.date} · ${e.category} · ${fmt(e.cents)}（已退${fmt(refundedOf(this.entries, e.id))}）`
      )
    }
  },
  onLoad() {
    this.init()
  },
  onShow() {
    if (this.engine) this.reload()
  },
  onUnload() {
    if (this.toastTimer) clearTimeout(this.toastTimer)
  },
  methods: {
    fmt,
    iconOf(x) {
      if (x.type === 'expense') return '🧾'
      if (x.type === 'income') return '💰'
      return '↩️'
    },
    labelOf(x) {
      if (x.type === 'expense') return '支出'
      if (x.type === 'income') return '收入'
      return '退款 · 已关联原支出'
    },
    signOf(x) {
      return x.type === 'expense' ? '-' : '+'
    },
    async init() {
      this.engine = storageName()
      try {
        await initDb()
        this.entries = await fetchAll()
      } catch (e) {
        console.error('[db] init failed', e)
        this.toast('数据库初始化失败')
      }
    },
    async reload() {
      try {
        this.entries = await fetchAll()
      } catch (e) {
        console.error('[db] reload failed', e)
      }
    },
    toast(text) {
      this.toastText = text
      this.toastShow = true
      if (this.toastTimer) clearTimeout(this.toastTimer)
      this.toastTimer = setTimeout(() => {
        this.toastShow = false
      }, 2100)
    },
    onMonthChange(e) {
      this.month = e.detail.value
    },
    onDatePick(e) {
      this.form.date = e.detail.value
    },
    onCatPick(e) {
      this.catIndex = Number(e.detail.value)
    },
    onRefundPick(e) {
      this.refundIndex = Number(e.detail.value)
    },
    setType(t) {
      this.form.type = t
      this.catIndex = 0
      this.refundIndex = 0
    },
    openForm(type) {
      this.form = { type, amount: '', date: dateNow(), memo: '' }
      this.catIndex = 0
      this.refundIndex = 0
      this.showForm = true
      this.amountFocus = false
      setTimeout(() => {
        this.amountFocus = true
      }, 160)
    },
    closeForm() {
      this.showForm = false
      this.amountFocus = false
    },
    async onDelete(id) {
      const x = this.entries.find((e) => e.id === id)
      if (!x) return
      const linked = x.type === 'expense' ? this.entries.filter((e) => e.type === 'refund' && e.refundFor === id) : []
      const content = linked.length
        ? `这笔支出关联了 ${linked.length} 条退款，会一并删除，避免账目失真。`
        : '删除后无法恢复。'
      const ok = await this.confirm('确定删除这条记录吗？', content)
      if (!ok) return
      try {
        await removeEntryDb(id)
        this.entries = this.entries.filter(
          (e) => e.id !== id && !(x.type === 'expense' && e.type === 'refund' && e.refundFor === id)
        )
        this.toast('已删除')
      } catch (e) {
        console.error(e)
        this.toast('删除失败，请重试')
      }
    },
    async saveEntry() {
      if (this.saving) return
      const cents = toCents(this.form.amount)
      if (!cents) {
        this.toast('请输入大于 0 的金额')
        return
      }
      let refundFor = null
      if (this.form.type === 'refund') {
        const target = this.refundTargets[this.refundIndex]
        if (!target) {
          this.toast('请先选择一笔原支出')
          return
        }
        const left = refundableOf(this.entries, target)
        if (cents > left) {
          this.toast(`退款金额超过这笔支出尚未退回的 ${fmt(left)}`)
          return
        }
        refundFor = target.id
      }
      const entry = {
        id: newId(),
        type: this.form.type,
        cents,
        category: this.catList[this.catIndex] || '其他',
        date: this.form.date,
        memo: this.form.memo.trim(),
        refundFor,
        created: Date.now()
      }
      this.saving = true
      try {
        await addEntry(entry)
        this.entries = [entry, ...this.entries]
        this.showForm = false
        this.toast('已保存，金额精确到分')
      } catch (e) {
        console.error(e)
        this.toast('保存失败，请重试')
      } finally {
        this.saving = false
      }
    },
    async onExport() {
      const res = await exportBackup(this.entries)
      if (!res || !res.ok) {
        this.toast('导出失败')
        return
      }
      if (res.hint && res.hint.length > 20) {
        uni.showModal({ title: '备份已导出', content: res.hint, showCancel: false, confirmText: '好的' })
      } else {
        this.toast(res.hint)
      }
    },
    async onImport() {
      let text
      try {
        text = await importBackupText()
      } catch (e) {
        return
      }
      let list
      try {
        list = parseBackup(text)
      } catch (e) {
        this.toast('文件格式不正确，未能导入')
        return
      }
      if (!list.length) {
        this.toast('备份里没有可导入的记录')
        return
      }
      const ok = await this.confirm('导入会替换本机当前账目', '建议先导出备份。确定继续吗？')
      if (!ok) return
      try {
        await replaceAll(list)
        this.entries = await fetchAll()
        this.toast('导入完成')
      } catch (e) {
        console.error(e)
        this.toast('导入失败，请重试')
      }
    },
    confirm(title, content) {
      return new Promise((resolve) => {
        uni.showModal({
          title,
          content,
          confirmText: '确定',
          cancelText: '取消',
          success: (res) => resolve(!!res.confirm),
          fail: () => resolve(false)
        })
      })
    },
    onTouchStart(e) {
      if (e.touches && e.touches.length === 1) this.startY = e.touches[0].clientY
    },
    onTouchEnd(e) {
      if (this.startY === null) return
      const end = e.changedTouches && e.changedTouches[0]
      const dy = end ? end.clientY - this.startY : 0
      if (this.startY < 95 && dy > 95 && !this.showForm) this.openForm('expense')
      this.startY = null
    }
  }
}
</script>

<style>
page {
  background: #fff8fa;
}

view,
text,
input,
button,
picker {
  box-sizing: border-box;
}

button {
  margin: 0;
  padding: 0;
  line-height: normal;
  background: transparent;
  border: none;
  border-radius: 0;
  font: inherit;
  color: inherit;
}

button::after {
  border: none;
}

.page {
  --pink: #e9aebd;
  --deep: #b86f86;
  --soft: #f8e8ed;
  --ink: #493b40;
  --muted: #9b858d;
  --line: #f0dfe5;
  --green: #6c9c82;
  --red: #c87583;
  min-height: 100vh;
  background: linear-gradient(180deg, #f9eaf0 0, #fff8fa 240px);
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: var(--ink);
  padding-top: var(--status-bar-height, 0px);
  padding-bottom: env(safe-area-inset-bottom);
}

.wrap {
  max-width: 560px;
  margin: 0 auto;
  padding: 18px 16px 36px;
}

.top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 8px 2px 18px;
}

.brand {
  font-size: 23px;
  font-weight: 800;
  letter-spacing: 1px;
}

.sub {
  font-size: 12px;
  color: var(--muted);
  margin-top: 4px;
}

.pill {
  border: 1px solid #efd7df;
  background: #fff9fb;
  color: var(--deep);
  border-radius: 30px;
  padding: 8px 12px;
  font-size: 12px;
}

.balance {
  background: linear-gradient(135deg, #eab8c6, #d994aa);
  border-radius: 24px;
  padding: 22px;
  color: #fff;
  box-shadow: 0 12px 28px #d99aaf45;
}

.balance .label {
  font-size: 13px;
  opacity: 0.9;
}

.amount {
  font-size: 35px;
  font-weight: 800;
  margin: 8px 0 18px;
  letter-spacing: 0.3px;
}

.stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.stat {
  background: #ffffff25;
  border: 1px solid #ffffff35;
  border-radius: 15px;
  padding: 12px;
}

.stat .small {
  display: block;
  font-size: 12px;
  opacity: 0.9;
}

.stat .big {
  display: block;
  font-size: 18px;
  font-weight: 700;
  margin-top: 5px;
}

.actions {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
  margin: 16px 0;
}

.action {
  border: 0;
  border-radius: 17px;
  background: #fff;
  padding: 14px 6px;
  color: var(--ink);
  box-shadow: 0 4px 15px #a56d7a12;
  font-size: 14px;
  font-weight: 700;
}

.action .ico {
  display: block;
  font-size: 22px;
  margin-bottom: 5px;
}

.action:active,
.primary:active {
  transform: scale(0.98);
}

.panel {
  background: #fff;
  border: 1px solid #f4e7eb;
  border-radius: 21px;
  padding: 16px;
  margin-top: 14px;
  box-shadow: 0 5px 18px #a56d7a0b;
}

.panelhead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.h2 {
  font-size: 16px;
  font-weight: 700;
}

.month {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 7px 9px;
  color: var(--deep);
  background: #fff;
  font-size: 13px;
}

.filters {
  display: flex;
  gap: 7px;
  overflow: auto;
  padding: 2px 0 12px;
}

.filter {
  flex-shrink: 0;
  white-space: nowrap;
  border: 1px solid var(--line);
  background: #fff;
  border-radius: 20px;
  padding: 7px 12px;
  color: var(--muted);
  font-size: 12px;
}

.filter.active {
  background: var(--soft);
  border-color: #edcbd6;
  color: var(--deep);
}

.item {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 12px 0;
  border-top: 1px solid #f7edf0;
}

.icon {
  width: 39px;
  height: 39px;
  border-radius: 13px;
  background: #fbf0f3;
  display: grid;
  place-items: center;
  font-size: 18px;
  flex-shrink: 0;
}

.details {
  min-width: 0;
  flex: 1;
}

.details .b {
  font-size: 14px;
  font-weight: 700;
  display: block;
  word-break: break-all;
}

.details .small {
  font-size: 11px;
  color: var(--muted);
  display: block;
  margin-top: 4px;
}

.money {
  text-align: right;
  font-size: 15px;
  font-weight: 700;
  white-space: nowrap;
}

.money .num {
  font-size: 15px;
  font-weight: 700;
}

.money.expense {
  color: var(--ink);
}

.money.income {
  color: var(--green);
}

.money.refund {
  color: var(--deep);
}

.money .danger {
  display: block;
  background: transparent;
  color: var(--red);
  padding: 4px 0 0;
  font-size: 11px;
}

.empty {
  text-align: center;
  color: var(--muted);
  padding: 28px 5px;
  font-size: 13px;
}

.note {
  font-size: 11px;
  color: var(--muted);
  line-height: 1.6;
  margin: 14px 4px;
}

.modal {
  display: flex;
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  background: #33232b66;
  z-index: 5;
  align-items: flex-end;
  justify-content: center;
}

.sheet {
  background: #fff9fb;
  border-radius: 25px 25px 0 0;
  width: 100%;
  max-width: 560px;
  padding: 20px 18px calc(22px + env(safe-area-inset-bottom));
  max-height: 90vh;
  overflow: auto;
}

.sheethead {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 15px;
}

.h3 {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
}

.close {
  border: 0;
  background: #f7e9ee;
  border-radius: 50%;
  width: 32px;
  height: 32px;
  font-size: 18px;
  color: var(--deep);
  text-align: center;
  line-height: 32px;
}

.tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  background: #f6e9ee;
  padding: 4px;
  border-radius: 13px;
  margin-bottom: 15px;
}

.tab {
  border: 0;
  background: transparent;
  padding: 10px 3px;
  border-radius: 10px;
  color: var(--muted);
  font-weight: 700;
  text-align: center;
  font-size: 14px;
}

.tab.active {
  background: #fff;
  color: var(--deep);
  box-shadow: 0 2px 8px #9c65721a;
}

.label {
  display: block;
  font-size: 12px;
  color: var(--muted);
  margin: 12px 0 6px;
}

.input,
.field {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 12px;
  background: #fff;
  color: var(--ink);
  font-size: 15px;
}

.amountinput {
  font-size: 25px;
  font-weight: 800;
  letter-spacing: 0.5px;
  height: 56px;
}

.row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.primary {
  width: 100%;
  border: 0;
  border-radius: 14px;
  background: linear-gradient(135deg, #e9b2c1, #d88fa6);
  color: #fff;
  padding: 14px;
  font-size: 15px;
  font-weight: 800;
  margin-top: 18px;
}

.toast {
  position: fixed;
  bottom: 25px;
  left: 50%;
  transform: translateX(-50%);
  background: #4d3b43;
  color: #fff;
  padding: 10px 16px;
  border-radius: 30px;
  font-size: 12px;
  opacity: 0;
  transition: 0.2s;
  z-index: 9;
  max-width: 80vw;
  text-align: center;
}

.toast.show {
  opacity: 1;
}

.tools {
  display: flex;
  gap: 8px;
}

.tool {
  border: 1px solid var(--line);
  background: #fff;
  color: var(--deep);
  border-radius: 10px;
  padding: 7px 9px;
  font-size: 11px;
}

@media (min-width: 560px) {
  .wrap {
    padding-top: 28px;
  }

  .modal {
    align-items: center;
  }

  .sheet {
    border-radius: 25px;
  }
}
</style>
