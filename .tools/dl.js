// 下载打包 APK 需要的工具链（JDK + Android build-tools + platform android.jar）
const fs = require('fs')
const path = require('path')

const DIR = path.join(__dirname, 'dl')
fs.mkdirSync(DIR, { recursive: true })

const items = [
  { name: 'jdk17.zip', url: 'https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse' },
  { name: 'build-tools_r34-windows.zip', url: 'https://dl.google.com/android/repository/build-tools_r34-windows.zip' },
  { name: 'platform-34_r03.zip', url: 'https://dl.google.com/android/repository/platform-34_r03.zip' }
]

async function get(item) {
  const dest = path.join(DIR, item.name)
  if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) {
    console.log(`[skip] ${item.name} already ${(fs.statSync(dest).size / 1048576).toFixed(1)} MB`)
    return
  }
  const t0 = Date.now()
  const res = await fetch(item.url, { redirect: 'follow' })
  if (!res.ok) throw new Error(`${item.name} HTTP ${res.status} ${res.statusText}`)
  const total = Number(res.headers.get('content-length') || 0)
  const out = fs.createWriteStream(dest)
  let got = 0
  let lastPct = -10
  for await (const chunk of res.body) {
    got += chunk.length
    if (!out.write(chunk)) await new Promise((r) => out.once('drain', r))
    if (total) {
      const pct = Math.floor((got / total) * 100)
      if (pct >= lastPct + 10) {
        lastPct = pct
        console.log(`[get] ${item.name} ${pct}%  ${(got / 1048576).toFixed(1)}/${(total / 1048576).toFixed(1)} MB`)
      }
    }
  }
  await new Promise((r) => out.end(r))
  console.log(`[done] ${item.name} ${(got / 1048576).toFixed(1)} MB in ${((Date.now() - t0) / 1000).toFixed(0)}s`)
}

;(async () => {
  for (const item of items) {
    try { await get(item) } catch (e) { console.log('[FAIL] ' + item.name + ' -> ' + e.message) }
  }
  console.log('[all] finished')
})()
