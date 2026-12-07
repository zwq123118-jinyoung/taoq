// 把 .tools/h5/shell.html 里的 SVG sprite 光栅化成 PNG，供 uni-app x 用（uvue 里不能内联 SVG）
// 用法：node .tools/makeIcons.js
const fs = require('fs')
const path = require('path')
const sharp = require('sharp')

const SRC = path.join(__dirname, 'h5', 'shell.html')
const OUT = path.join(__dirname, '..', 'uniappx', 'static', 'icons')

// token -> 颜色（和 H5 里 currentColor 的取值对应）
const COLORS = {
	ink: '#4a3740',
	soft: '#8b7178',
	pink: '#c9517a',
	green: '#3f9b78',
	amber: '#c98a1a',
	blue: '#3d84c4',
	muted: '#b3939e',
	deep: '#b8607f',
	white: '#ffffff'
}

// 需要生成哪些「图标 × 颜色」
const JOBS = []
const CAT_ICONS = ['food', 'bus', 'bag', 'home', 'game', 'book', 'pill', 'dots', 'wallet', 'clock', 'gift', 'chart', 'box', 'receipt']
CAT_ICONS.forEach((n) => {
	JOBS.push(['i-' + n, 'soft'], ['i-' + n, 'pink'], ['i-' + n, 'green'], ['i-' + n, 'amber'], ['i-' + n, 'blue'])
})
JOBS.push(
	['i-bag', 'ink'],
	['i-refund', 'blue'],
	['i-refund', 'soft'],
	['i-refund', 'pink'],
	['i-yuan', 'ink'],
	['i-chevron', 'muted'],
	['i-close', 'soft'],
	['i-calendar', 'muted'],
	['i-pencil', 'pink'],
	['i-check', 'white'],
	['i-trash', 'soft'],
	['i-download', 'deep'],
	['i-upload', 'deep'],
	['i-search', 'muted'],
	['i-peach', 'none']
)

function readSymbols() {
	const html = fs.readFileSync(SRC, 'utf8')
	const map = {}
	const re = /<symbol id="([^"]+)"[^>]*>([\s\S]*?)<\/symbol>/g
	let m
	while ((m = re.exec(html))) map[m[1]] = m[2]
	return map
}

function toSvg(body, color) {
	let inner = body
	if (color !== 'none') {
		inner = inner.replace(/currentColor/g, color)
	}
	return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="96" height="96" fill="none" stroke="' +
		(color === 'none' ? '#4a3740' : color) +
		'" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>'
}

async function main() {
	const symbols = readSymbols()
	if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true })
	let made = 0
	for (const [id, token] of JOBS) {
		const body = symbols[id]
		if (!body) {
			console.log('缺 symbol: ' + id)
			continue
		}
		const color = token === 'none' ? 'none' : COLORS[token]
		const svg = toSvg(body, token === 'none' ? 'none' : color)
		const file = path.join(OUT, id.replace(/^i-/, 'ic-') + '-' + token + '.png')
		await sharp(Buffer.from(svg)).png().toFile(file)
		made++
	}
	console.log('生成图标 ' + made + ' 个 → ' + path.relative(process.cwd(), OUT))
}

main().catch((e) => {
	console.error(e)
	process.exit(1)
})
