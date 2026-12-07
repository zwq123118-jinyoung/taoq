/* 重新下载本地 Android 打包工具链（解压后即可 bash .tools/build-apk.sh）
 * 用法：node .tools/fetch-toolchain.js
 */
const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '..')
const dl = path.join(root, '.tools/dl')

const files = [
  {
    name: 'jdk17.zip',
    url: 'https://repo.huaweicloud.com/openjdk/17.0.2/openjdk-17.0.2_windows-x64_bin.zip',
    extractTo: '.tools/jdk'
  },
  {
    name: 'build-tools_r34-windows.zip',
    url: 'https://dl.google.com/android/repository/build-tools_r34-windows.zip',
    extractTo: '.tools/bt'
  },
  {
    // platforms;android-34 的官方包名是 platform-34-ext7_r03.zip
    name: 'platform-34.zip',
    url: 'https://dl.google.com/android/repository/platform-34-ext7_r03.zip',
    extractTo: '.tools/platform'
  }
]

fs.mkdirSync(dl, { recursive: true })

async function get(file) {
  const dest = path.join(dl, file.name)
  if (fs.existsSync(dest) && fs.statSync(dest).size > 1024) {
    console.log('[skip]', file.name, '已存在')
    return
  }
  const res = await fetch(file.url)
  if (!res.ok) throw new Error(file.name + ' HTTP ' + res.status)
  const total = Number(res.headers.get('content-length')) || 0
  let got = 0
  const out = fs.createWriteStream(dest)
  for await (const chunk of res.body) {
    got += chunk.length
    if (!out.write(chunk)) await new Promise((r) => out.once('drain', r))
  }
  await new Promise((r) => out.end(r))
  console.log('[get]', file.name, (got / 1048576).toFixed(1) + 'MB')
}

function unzip(file) {
  const dest = path.join(root, file.extractTo)
  fs.mkdirSync(dest, { recursive: true })
  // Windows 10+ 自带 bsdtar，能直接解 zip
  const { spawnSync } = require('child_process')
  const r = spawnSync('tar', ['-xf', path.join(dl, file.name), '-C', dest], { stdio: 'inherit' })
  if (r.status !== 0) throw new Error('解压失败：' + file.name)
  console.log('[unzip]', file.name, '→', file.extractTo)
}

;(async () => {
  for (const f of files) await get(f)
  for (const f of files) {
    const dest = path.join(root, f.extractTo)
    const has = fs.existsSync(dest) && fs.readdirSync(dest).length > 0
    if (has) console.log('[skip] 已解压', f.extractTo)
    else unzip(f)
  }
  console.log('\n工具链就绪，执行：bash .tools/build-apk.sh')
})().catch((e) => {
  console.error('失败：', e.message)
  process.exit(1)
})
