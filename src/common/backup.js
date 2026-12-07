/** 备份：导出 / 导入 JSON。App 端存文件 + 复制剪贴板，H5 端直接下载 / 选文件。 */

import { dateNow } from './ledger'

const APP_NAME = '桃气记账'

export function buildBackup(entries) {
  return JSON.stringify({ app: APP_NAME, version: 1, exportedAt: new Date().toISOString(), entries }, null, 2)
}

export function parseBackup(text) {
  const data = JSON.parse(text)
  const arr = Array.isArray(data) ? data : data && data.entries
  if (!Array.isArray(arr)) throw new Error('bad backup')
  return arr
    .filter((x) => x && ['expense', 'income', 'refund'].includes(x.type))
    .filter((x) => Number.isInteger(x.cents) && x.cents > 0)
    .filter((x) => typeof x.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.date))
    .map((x) => ({
      id: String(x.id || ''),
      type: x.type,
      cents: x.cents,
      category: String(x.category || '其他'),
      date: x.date,
      memo: String(x.memo || ''),
      refundFor: x.refundFor || x.refund_for || null,
      created: Number(x.created) || Date.now()
    }))
}

// #ifdef H5
function downloadBlob(text, fileName) {
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
}

function pickFileText() {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'application/json,.json'
    input.style.display = 'none'
    input.onchange = () => {
      const file = input.files && input.files[0]
      if (!file) return reject(new Error('cancel'))
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsText(file)
    }
    document.body.appendChild(input)
    input.click()
    setTimeout(() => input.remove && input.remove(), 0)
  })
}
// #endif

// #ifdef APP-PLUS
function writeToDoc(fileName, text) {
  return new Promise((resolve, reject) => {
    plus.io.resolveLocalFileSystemURL(
      '_doc/',
      (root) => {
        root.getFile(
          fileName,
          { create: true },
          (fileEntry) => {
            fileEntry.createWriter((writer) => {
              writer.onwrite = () => resolve(fileEntry.fullPath)
              writer.onerror = () => reject(writer.error)
              writer.write(text)
            }, reject)
          },
          reject
        )
      },
      reject
    )
  })
}
// #endif

function readClipboard() {
  return new Promise((resolve, reject) => {
    uni.getClipboardData({
      success: (res) => resolve(String((res && res.data) || '')),
      fail: reject
    })
  })
}

/** 导出。返回 { ok, hint }。 */
export function exportBackup(entries) {
  const text = buildBackup(entries)
  const fileName = `${APP_NAME}备份-${dateNow()}.json`

  // #ifdef H5
  downloadBlob(text, fileName)
  return Promise.resolve({ ok: true, hint: '备份文件已下载' })
  // #endif

  // #ifdef APP-PLUS
  return writeToDoc(fileName, text)
    .then((fullPath) => {
      uni.setClipboardData({ data: text, showToast: false })
      return { ok: true, hint: `已保存 ${fullPath}，并复制到剪贴板` }
    })
    .catch(() => {
      uni.setClipboardData({ data: text, showToast: false })
      return { ok: true, hint: '文件写入失败，备份内容已复制到剪贴板' }
    })
  // #endif

  // #ifdef MP
  return new Promise((resolve) => {
    uni.setClipboardData({
      data: text,
      showToast: false,
      success: () => resolve({ ok: true, hint: '备份内容已复制到剪贴板' }),
      fail: () => resolve({ ok: false, hint: '复制失败' })
    })
  })
  // #endif
}

/** 取到备份文本；用户取消时 reject。 */
export function importBackupText() {
  // #ifdef H5
  return pickFileText()
  // #endif
  // #ifdef APP-PLUS
  return readClipboard().then((text) => {
    if (!text) throw new Error('empty')
    return text
  })
  // #endif
  // #ifdef MP
  return readClipboard().then((text) => {
    if (!text) throw new Error('empty')
    return text
  })
  // #endif
}
