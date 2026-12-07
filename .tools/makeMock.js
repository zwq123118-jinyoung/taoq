/* 生成 .tmp/mock.html：assets/index.html + 模拟原生桥，用于在桌面浏览器里验证 SQLite 路径
 * 用法：node .tools/makeMock.js
 */
const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '..')
const html = fs.readFileSync(path.join(root, 'android/src/assets/index.html'), 'utf8')
const bridge = fs.readFileSync(path.join(root, '.tools/h5/mock-bridge.js'), 'utf8')

const marker = '</head>'
const idx = html.indexOf(marker)
if (idx < 0) throw new Error('index.html 里找不到 </head>')

const out = html.slice(0, idx) + '<script>\n' + bridge + '\n</script>\n' + html.slice(idx)
fs.mkdirSync(path.join(root, '.tmp'), { recursive: true })
const file = path.join(root, '.tmp/mock.html')
fs.writeFileSync(file, out, 'utf8')
console.log('wrote', path.relative(root, file))
