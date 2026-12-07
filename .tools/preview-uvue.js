/**
 * uvue 预览：把 uniappx/pages/index/index.uvue 转成能在浏览器里跑的 HTML，用来检查排版。
 *
 * 为什么这么做：本机没有 HBuilderX 编译器，跑不了 uni-app x；
 * 但 uvue 的布局就是 flex 子集，把 view→div、text→span（view 默认 flex column、text 默认块级）
 * 之后，浏览器里的排版和真机高度接近，足以发现间距/换行/溢出/遮挡问题。
 *
 * 生成物：.tmp/uvue-preview.html（配套 .tmp/uvue-preview/ 下的 vue 运行时）
 * 用法：node .tools/preview-uvue.js
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const APP = path.join(ROOT, 'uniappx')
const OUT = path.join(ROOT, '.tmp')
const OUTDIR = path.join(OUT, 'uvue-preview')
const babel = require(path.join(ROOT, 'node_modules/@babel/core'))

const mkdirp = (p) => fs.mkdirSync(p, { recursive: true })
mkdirp(OUTDIR)

// vue 运行时（离线可用）
for (const f of ['vue.global.js']) {
  const src = path.join(ROOT, 'node_modules/vue/dist', f)
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(OUTDIR, f))
}

const uvue = fs.readFileSync(path.join(APP, 'pages/index/index.uvue'), 'utf8')
const grab = (open, close) => uvue.slice(uvue.indexOf(open) + open.length, uvue.indexOf(close))
const tplSrc = grab('<template>', '</template>')
const styleSrc = grab('<style>', '</style>')
const scriptSrc = grab('<script setup lang="uts">', '</script>')

const toCjs = (code) =>
  babel.transformSync(code, {
    babelrc: false,
    configFile: false,
    plugins: [
      [path.join(ROOT, 'node_modules/@babel/plugin-transform-typescript'), { allowDeclareFields: true }],
      path.join(ROOT, 'node_modules/@babel/plugin-transform-modules-commonjs')
    ]
  }).code

// ---------- 模块：utils ----------
const modules = {}
for (const name of ['ledger', 'db', 'backup']) {
  const src = fs.readFileSync(path.join(APP, 'utils', name + '.uts'), 'utf8')
  modules['../../utils/' + name + '.uts'] = toCjs(src)
}

// ---------- 页面 script：包成 setup() ----------
const pageJs = toCjs(scriptSrc)

// 收集 setup 里要暴露给模板的顶层绑定（uvue 里顶层都缩进一个 tab）
const names = new Set()
const reConst = /^\t(?:const|let)\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=/gm
const reFn = /^\tfunction\s+([A-Za-z_$][\w$]*)\s*\(/gm
let m
while ((m = reConst.exec(scriptSrc))) names.add(m[1])
while ((m = reFn.exec(scriptSrc))) names.add(m[1])
// 纯类型/常量声明不算
;['Row', 'Tab', 'Item', 'Cell'].forEach((n) => names.delete(n))

// import 进来的名字在 babel 之后变成 _ledger.xxx / _db.xxx / _backup.xxx，模板里要单独暴露
const importExpose = []
const reImport = /import\s*\{([^}]+)\}\s*from\s*'([^']+)'/g
while ((m = reImport.exec(scriptSrc))) {
  const modPath = m[2]
  if (modPath === 'vue') continue
  const varName = '_' + modPath.split('/').pop().split('.')[0]
  m[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((n) => importExpose.push(n + ': ' + varName + '.' + n))
}
const expose = [...names].map((n) => n + ': ' + n).concat(importExpose).join(', ')

const setupBody = pageJs + '\nreturn { ' + expose + ' }\n'

// ---------- 模板：view→div、text→span、scroll-view→div ----------
let tpl = tplSrc
tpl = tpl.replace(/<scroll-view\b([^>]*)>/g, '<div$1 data-uvue-scroll="1">').replace(/<\/scroll-view>/g, '</div>')
tpl = tpl.replace(/<view\b/g, '<div').replace(/<\/view>/g, '</div>')
tpl = tpl.replace(/<text\b/g, '<span').replace(/<\/text>/g, '</span>')
tpl = tpl.replace(/<image\b/g, '<img')
// 去掉 uvue 专有属性（浏览器里没有意义的绑定）
tpl = tpl.replace(/\s:scroll-y="[^"]*"/g, '').replace(/\s:show-scrollbar="[^"]*"/g, '')

const baseCss = `
	html, body { margin: 0; padding: 0; height: 100%; background: #fff6f8; }
	body { display: flex; flex-direction: column; }
	#app { display: flex; flex-direction: column; flex: 1; min-height: 0; }
	/* uvue 语义：view 默认 flex 纵向、text 默认块级 */
	/* uvue 里 view 默认 position: relative，浏览器里补上，绝对定位的装饰才会被父级裁掉 */
	div { display: flex; flex-direction: column; box-sizing: border-box; position: relative; }
	span { display: block; box-sizing: border-box; }
	img { display: block; object-fit: contain; }
	input, textarea { border: none; outline: none; background: transparent; font-family: inherit; font-size: inherit; color: inherit; }
	div.__scroll { overflow-y: auto; flex: 1; min-height: 0; }
	div[data-uvue-scroll] { overflow-y: auto; flex: 1; min-height: 0; }
	input { box-sizing: border-box; font-family: inherit; }
`

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<title>桃气记账 · uvue 预览</title>
<style>${baseCss}</style>
<style>${styleSrc}</style>
<style>
	/* 预览专用：把页面放到手机宽度里居中，方便截图比对 */
	body { align-items: center; }
	#app { width: 100%; max-width: 520px; }
</style>
</head>
<body>
<div id="app"></div>
<script src="uvue-preview/vue.global.js"></script>
<script>
(function () {
	const errors = []
	window.__previewErrors = errors
	const noteError = (s) => {
		errors.push(s)
		const pre = document.getElementById('__err') || (() => {
			const p = document.createElement('pre')
			p.id = '__err'
			p.style.cssText = 'color:#b00;white-space:pre-wrap;padding:10px;font-size:12px;background:#fff'
			document.body.appendChild(p)
			return p
		})()
		pre.textContent = errors.join('\\n\\n')
	}
	const origError = console.error
	console.error = (...a) => { noteError(a.map((x) => (x && x.stack) || String(x)).join(' ')); origError(...a) }
	window.addEventListener('error', (ev) => noteError('window.onerror: ' + (ev.message || ev.error)))
	try {
	// 模拟 UTSJSONObject 的取值方法（uni-app x 里 JSON.parse 返回的就是这种对象）
	if (!Object.prototype.getString) {
		const def = (name, fn) => Object.defineProperty(Object.prototype, name, { value: fn, enumerable: false, writable: true, configurable: true })
		def('getString', function (k) { const v = this[k]; return v == null ? null : String(v) })
		def('getNumber', function (k) { const v = this[k]; return typeof v === 'number' ? v : (v == null ? null : Number(v)) })
		def('getBoolean', function (k) { const v = this[k]; return typeof v === 'boolean' ? v : (v == null ? null : Boolean(v)) })
		def('getArray', function (k) { const v = this[k]; return Array.isArray(v) ? v : null })
		def('getJSON', function (k) { const v = this[k]; return v == null ? null : v })
	}
	const lsGet = (k) => { try { const v = localStorage.getItem(k); return v == null ? '' : v } catch (e) { return '' } }
	const lsSet = (k, v) => { try { localStorage.setItem(k, v) } catch (e) {} }
	let clipboard = ''

	window.uni = {
		getStorageSync: (k) => lsGet(k),
		setStorageSync: (k, v) => lsSet(k, v),
		showToast: (o) => console.log('[toast]', o && o.title),
		showModal: (o) => {
			const yes = window.confirm(((o && o.title) || '') + '\\n' + ((o && o.content) || ''))
			if (o && o.success) o.success({ confirm: yes, cancel: !yes })
		},
		setClipboardData: (o) => { clipboard = o && o.data ? o.data : ''; if (o && o.success) o.success() },
		getClipboardData: (o) => { if (o && o.success) o.success({ data: clipboard }) }
	}

	const mods = {}
	const byName = {}
	const shortName = (id) => id.split('/').pop().split('.uts')[0]
	const require = (id) => {
		if (id === 'vue') return window.Vue
		if (byName[shortName(id)]) return byName[shortName(id)].exports
		throw new Error('missing module ' + id)
	}
	const define = (id, code) => {
		const mod = { exports: {} }
		mods[id] = mod
		byName[shortName(id)] = mod
		const fn = new Function('module', 'exports', 'require', code)
		fn(mod, mod.exports, require)
	}

	${Object.keys(modules)
    .map((id) => 'define(' + JSON.stringify(id) + ', ' + JSON.stringify(modules[id]) + ');')
    .join('\n\t')}

	const App = {
		template: ${JSON.stringify(tpl)},
		setup() {
			${setupBody.split('\n').join('\n\t\t\t')}
		}
	}

	window.Vue.createApp(App).mount('#app')

	// 预览里把 /static/xxx 改成本地相对路径（真机上 /static 是包内绝对路径，浏览器里不存在）
	const fixStatic = () => {
		const list = document.querySelectorAll('img[src^="/static/"]')
		for (let i = 0; i < list.length; i++) {
			const img = list[i]
			img.setAttribute('src', '../uniappx' + img.getAttribute('src'))
		}
	}
	fixStatic()
	new MutationObserver(fixStatic).observe(document.getElementById('app'), {
		childList: true, subtree: true, attributes: true, attributeFilter: ['src']
	})
	} catch (e) {
		const pre = document.createElement('pre')
		pre.style.cssText = 'color:#b00;white-space:pre-wrap;padding:10px;font-size:12px;background:#fff'
		pre.textContent = '预览失败：' + ((e && (e.stack || e.message)) || e)
		document.body.appendChild(pre)
	}
})()
</script>
</body>
</html>
`

fs.writeFileSync(path.join(OUT, 'uvue-preview.html'), html)
console.log('已生成 .tmp/uvue-preview.html（' + Math.round(html.length / 1024) + ' KB），暴露的绑定 ' + names.size + ' 个')
