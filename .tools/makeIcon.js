/* 生成安卓启动图标（纯 node，无图形库）：圆角粉底 + 桃子 + 叶子
 * 用法：node .tools/makeIcon.js
 */
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

const root = path.resolve(__dirname, '..')

// ---------- 画图（4x 超采样后缩小） ----------
function lerp(a, b, t) {
  return a + (b - a) * t
}
function mix(c1, c2, t) {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t), lerp(c1[3], c2[3], t)]
}
// 圆角矩形内部判定
function inRoundRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false
  const cx = Math.min(Math.max(x, x0 + r), x1 - r)
  const cy = Math.min(Math.max(y, y0 + r), y1 - r)
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= r * r + 0.0001
}
function inEllipse(x, y, cx, cy, rx, ry, rot) {
  const ca = Math.cos(rot)
  const sa = Math.sin(rot)
  const px = x - cx
  const py = y - cy
  const u = (px * ca + py * sa) / rx
  const v = (-px * sa + py * ca) / ry
  return u * u + v * v <= 1
}

function render(size) {
  const S = size * 4
  const px = new Float32Array(S * S * 4)
  const PINK_A = [234, 184, 198, 255]
  const PINK_B = [217, 148, 170, 255]
  const PEACH = [255, 242, 246, 255]
  const PEACH_SHADE = [248, 214, 224, 255]
  const LEAF = [108, 156, 130, 255]
  const LEAF_DARK = [88, 132, 108, 255]

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4
      const u = x / S
      const v = y / S
      let c = null

      // 底：圆角矩形渐变
      if (inRoundRect(u, v, 0.045, 0.045, 0.955, 0.955, 0.235)) {
        c = mix(PINK_A, PINK_B, Math.min(1, Math.max(0, (u + v) / 2)))
        // 左上柔光
        const d = Math.hypot(u - 0.28, v - 0.2)
        if (d < 0.42) c = mix(c, [255, 236, 242, 255], (1 - d / 0.42) * 0.35)
      }

      // 桃子：主体（略高于中心）
      const bodyCx = 0.5
      const bodyCy = 0.565
      if (inEllipse(u, v, bodyCx, bodyCy, 0.245, 0.225, 0)) {
        const t = Math.min(1, Math.max(0, (v - (bodyCy - 0.225)) / 0.45))
        c = mix(PEACH, PEACH_SHADE, t * 0.85)
        // 中缝
        if (Math.abs(u - bodyCx) < 0.008 && v > bodyCy - 0.16 && v < bodyCy + 0.2) {
          c = mix(c, [232, 190, 202, 255], 0.8)
        }
        // 高光
        const hd = Math.hypot(u - (bodyCx - 0.1), v - (bodyCy - 0.09))
        if (hd < 0.09) c = mix(c, [255, 255, 255, 255], (1 - hd / 0.09) * 0.55)
      }

      // 叶子：两片斜椭圆
      if (inEllipse(u, v, 0.575, 0.315, 0.13, 0.062, -0.55)) {
        c = mix(LEAF, LEAF_DARK, Math.min(1, Math.max(0, (v - 0.26) / 0.1)))
      }
      if (inEllipse(u, v, 0.472, 0.315, 0.085, 0.045, 0.5)) {
        c = mix(LEAF, LEAF_DARK, 0.5)
      }

      if (c) {
        px[i] = c[0]
        px[i + 1] = c[1]
        px[i + 2] = c[2]
        px[i + 3] = c[3]
      } else {
        px[i + 3] = 0
      }
    }
  }

  // 缩小（盒式平均，含 alpha 加权）
  const out = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      let wsum = 0
      for (let dy = 0; dy < 4; dy++) {
        for (let dx = 0; dx < 4; dx++) {
          const i = ((y * 4 + dy) * S + (x * 4 + dx)) * 4
          const al = px[i + 3] / 255
          r += px[i] * al
          g += px[i + 1] * al
          b += px[i + 2] * al
          a += al
          wsum += 1
        }
      }
      const o = (y * size + x) * 4
      const aw = a / wsum
      out[o] = aw > 0 ? Math.round(r / a) : 0
      out[o + 1] = aw > 0 ? Math.round(g / a) : 0
      out[o + 2] = aw > 0 ? Math.round(b / a) : 0
      out[o + 3] = Math.round(aw * 255)
    }
  }
  return out
}

// ---------- PNG 编码 ----------
const CRC_TABLE = (() => {
  const t = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c
  }
  return t
})()
function crc32(buf) {
  let c = -1
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const t = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0)
  return Buffer.concat([len, t, data, crc])
}
function encodePng(size, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

const buckets = [
  ['mipmap-mdpi', 48],
  ['mipmap-hdpi', 72],
  ['mipmap-xhdpi', 96],
  ['mipmap-xxhdpi', 144],
  ['mipmap-xxxhdpi', 192]
]
for (const [dir, size] of buckets) {
  const d = path.join(root, 'android/res', dir)
  fs.mkdirSync(d, { recursive: true })
  const png = encodePng(size, render(size))
  fs.writeFileSync(path.join(d, 'ic_launcher.png'), png)
  console.log('icon', dir, size + 'px', png.length + 'B')
}
