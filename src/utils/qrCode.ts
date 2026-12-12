/**
 * 纯前端零依赖 ISO/IEC 18004 QR Code 编码器（Byte 模式，EC Level M，Version 1-10）。
 * 用于在浏览器本地直接渲染设备绑定二维码（mynet://claim?gw=...&token=...），
 * 全程不经过任何第三方或云端绘图接口。
 */

interface QrVersionSpec {
  version: number
  totalCodewords: number
  ecPerBlock: number
  numBlocks: number
  alignCoords: number[]
}

// ISO/IEC 18004 Version 1..10, Error Correction Level M
const VERSION_SPECS_M: QrVersionSpec[] = [
  { version: 1, totalCodewords: 26, ecPerBlock: 10, numBlocks: 1, alignCoords: [] },
  { version: 2, totalCodewords: 44, ecPerBlock: 16, numBlocks: 1, alignCoords: [6, 18] },
  { version: 3, totalCodewords: 70, ecPerBlock: 26, numBlocks: 1, alignCoords: [6, 22] },
  { version: 4, totalCodewords: 100, ecPerBlock: 18, numBlocks: 2, alignCoords: [6, 26] },
  { version: 5, totalCodewords: 134, ecPerBlock: 24, numBlocks: 2, alignCoords: [6, 30] },
  { version: 6, totalCodewords: 172, ecPerBlock: 16, numBlocks: 4, alignCoords: [6, 34] },
  { version: 7, totalCodewords: 196, ecPerBlock: 18, numBlocks: 4, alignCoords: [6, 22, 38] },
  { version: 8, totalCodewords: 242, ecPerBlock: 22, numBlocks: 4, alignCoords: [6, 24, 42] },
  { version: 9, totalCodewords: 292, ecPerBlock: 22, numBlocks: 5, alignCoords: [6, 26, 46] },
  { version: 10, totalCodewords: 346, ecPerBlock: 26, numBlocks: 5, alignCoords: [6, 28, 50] },
]

// EC Level M format indicator = 0b00
const EC_LEVEL_M_FORMAT_BITS = 0

function gfMultiply(x: number, y: number): number {
  let z = 0
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d)
    z ^= ((y >>> i) & 1) * x
  }
  return z
}

function rsGeneratorPoly(degree: number): Uint8Array {
  const result = new Uint8Array(degree)
  result[degree - 1] = 1
  let root = 1
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMultiply(result[j]!, root)
      if (j + 1 < degree) {
        result[j]! ^= result[j + 1]!
      }
    }
    root = gfMultiply(root, 0x02)
  }
  return result
}

function rsComputeRemainder(data: Uint8Array, divisor: Uint8Array): Uint8Array {
  const result = new Uint8Array(divisor.length)
  for (const b of data) {
    const factor = b ^ result[0]!
    result.copyWithin(0, 1)
    result[result.length - 1] = 0
    for (let i = 0; i < divisor.length; i++) {
      result[i]! ^= gfMultiply(divisor[i]!, factor)
    }
  }
  return result
}

function appendBits(buf: number[], value: number, len: number): void {
  for (let i = len - 1; i >= 0; i--) {
    buf.push((value >>> i) & 1)
  }
}

function selectVersion(byteLen: number): QrVersionSpec {
  for (const spec of VERSION_SPECS_M) {
    const dataCodewords = spec.totalCodewords - spec.ecPerBlock * spec.numBlocks
    const lenBits = spec.version <= 9 ? 8 : 16
    const headerBits = 4 + lenBits
    if (headerBits + byteLen * 8 <= dataCodewords * 8) {
      return spec
    }
  }
  throw new Error(`QR payload too long (${byteLen} bytes, max 213 bytes)`)
}

function buildDataCodewords(bytes: Uint8Array, spec: QrVersionSpec): Uint8Array {
  const dataCapacity = spec.totalCodewords - spec.ecPerBlock * spec.numBlocks
  const bits: number[] = []
  // Mode indicator: Byte = 0100
  appendBits(bits, 0b0100, 4)
  // Character count indicator
  appendBits(bits, bytes.length, spec.version <= 9 ? 8 : 16)
  for (const b of bytes) {
    appendBits(bits, b, 8)
  }
  // Terminator (up to 4 zero bits)
  const capBits = dataCapacity * 8
  appendBits(bits, 0, Math.min(4, capBits - bits.length))
  // Pad to byte boundary
  appendBits(bits, 0, (8 - (bits.length % 8)) % 8)
  // Pad codewords 0xEC, 0x11 alternating
  let padByte = 0xec
  while (bits.length < capBits) {
    appendBits(bits, padByte, 8)
    padByte = padByte === 0xec ? 0x11 : 0xec
  }
  const out = new Uint8Array(dataCapacity)
  for (let i = 0; i < bits.length; i++) {
    out[i >>> 3]! |= bits[i]! << (7 - (i & 7))
  }
  return out
}

function interleaveBlocks(data: Uint8Array, spec: QrVersionSpec): Uint8Array {
  const numBlocks = spec.numBlocks
  const ecLen = spec.ecPerBlock
  const numShortBlocks = numBlocks - (spec.totalCodewords % numBlocks)
  const shortBlockLen = Math.floor(spec.totalCodewords / numBlocks)
  const rsDiv = rsGeneratorPoly(ecLen)

  const blocks: Uint8Array[] = []
  let offset = 0
  for (let i = 0; i < numBlocks; i++) {
    const datLen = shortBlockLen - ecLen + (i < numShortBlocks ? 0 : 1)
    const dat = data.subarray(offset, offset + datLen)
    offset += datLen
    const ecc = rsComputeRemainder(dat, rsDiv)
    const block = new Uint8Array(datLen + ecLen)
    block.set(dat, 0)
    block.set(ecc, datLen)
    blocks.push(block)
  }

  const maxDataLen = shortBlockLen - ecLen + (numShortBlocks < numBlocks ? 1 : 0)
  const result = new Uint8Array(spec.totalCodewords)
  let outIdx = 0

  for (let i = 0; i < maxDataLen; i++) {
    for (let j = 0; j < numBlocks; j++) {
      const datLen = shortBlockLen - ecLen + (j < numShortBlocks ? 0 : 1)
      if (i < datLen) {
        result[outIdx++] = blocks[j]![i]!
      }
    }
  }
  for (let i = 0; i < ecLen; i++) {
    for (let j = 0; j < numBlocks; j++) {
      const datLen = shortBlockLen - ecLen + (j < numShortBlocks ? 0 : 1)
      result[outIdx++] = blocks[j]![datLen + i]!
    }
  }
  return result
}

function setFunctionModule(
  modules: boolean[][],
  isFunction: boolean[][],
  x: number,
  y: number,
  dark: boolean
): void {
  modules[y]![x] = dark
  isFunction[y]![x] = true
}

function drawFinderPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  cx: number,
  cy: number,
  size: number
): void {
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx
      const y = cy + dy
      if (x < 0 || x >= size || y < 0 || y >= size) continue
      const dist = Math.max(Math.abs(dx), Math.abs(dy))
      setFunctionModule(modules, isFunction, x, y, dist !== 2 && dist !== 4)
    }
  }
}

function drawAlignmentPattern(
  modules: boolean[][],
  isFunction: boolean[][],
  cx: number,
  cy: number
): void {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const dist = Math.max(Math.abs(dx), Math.abs(dy))
      setFunctionModule(modules, isFunction, cx + dx, cy + dy, dist !== 1)
    }
  }
}

function drawFormatBits(
  modules: boolean[][],
  isFunction: boolean[][],
  mask: number,
  size: number
): void {
  const data = (EC_LEVEL_M_FORMAT_BITS << 3) | mask
  let rem = data
  for (let i = 0; i < 10; i++) {
    rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
  }
  const bits = ((data << 10) | rem) ^ 0x5412

  // First copy (around top-left finder)
  for (let i = 0; i <= 5; i++) {
    setFunctionModule(modules, isFunction, 8, i, ((bits >>> i) & 1) !== 0)
  }
  setFunctionModule(modules, isFunction, 8, 7, ((bits >>> 6) & 1) !== 0)
  setFunctionModule(modules, isFunction, 8, 8, ((bits >>> 7) & 1) !== 0)
  setFunctionModule(modules, isFunction, 7, 8, ((bits >>> 8) & 1) !== 0)
  for (let i = 9; i < 15; i++) {
    setFunctionModule(modules, isFunction, 14 - i, 8, ((bits >>> i) & 1) !== 0)
  }

  // Second copy (top-right and bottom-left)
  for (let i = 0; i < 8; i++) {
    setFunctionModule(modules, isFunction, size - 1 - i, 8, ((bits >>> i) & 1) !== 0)
  }
  for (let i = 8; i < 15; i++) {
    setFunctionModule(modules, isFunction, 8, size - 15 + i, ((bits >>> i) & 1) !== 0)
  }
  // Always dark module
  setFunctionModule(modules, isFunction, 8, size - 8, true)
}

function drawVersionBits(
  modules: boolean[][],
  isFunction: boolean[][],
  version: number,
  size: number
): void {
  if (version < 7) return
  let rem = version
  for (let i = 0; i < 12; i++) {
    rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25)
  }
  const bits = (version << 12) | rem
  for (let i = 0; i < 18; i++) {
    const bit = ((bits >>> i) & 1) !== 0
    const a = size - 11 + (i % 3)
    const b = Math.floor(i / 3)
    setFunctionModule(modules, isFunction, a, b, bit)
    setFunctionModule(modules, isFunction, b, a, bit)
  }
}

function drawCodewords(
  modules: boolean[][],
  isFunction: boolean[][],
  codewords: Uint8Array,
  size: number
): void {
  let bitIdx = 0
  const totalBits = codewords.length * 8
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j
        const upward = ((right + 1) & 2) === 0
        const y = upward ? size - 1 - vert : vert
        if (!isFunction[y]![x] && bitIdx < totalBits) {
          const dark = ((codewords[bitIdx >>> 3]! >>> (7 - (bitIdx & 7))) & 1) !== 0
          modules[y]![x] = dark
          bitIdx++
        }
      }
    }
  }
}

function applyMask(
  modules: boolean[][],
  isFunction: boolean[][],
  mask: number,
  size: number
): void {
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (isFunction[y]![x]) continue
      let invert = false
      switch (mask) {
        case 0: invert = (x + y) % 2 === 0; break
        case 1: invert = y % 2 === 0; break
        case 2: invert = x % 3 === 0; break
        case 3: invert = (x + y) % 3 === 0; break
        case 4: invert = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break
        case 5: invert = ((x * y) % 2) + ((x * y) % 3) === 0; break
        case 6: invert = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; break
        case 7: invert = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0; break
      }
      if (invert) {
        modules[y]![x] = !modules[y]![x]
      }
    }
  }
}

function penaltyScore(modules: boolean[][], size: number): number {
  let score = 0

  // Rule 1: Adjacent modules in row/column with same color
  for (let y = 0; y < size; y++) {
    let runColor = modules[y]![0]!
    let runLen = 1
    for (let x = 1; x < size; x++) {
      if (modules[y]![x] === runColor) {
        runLen++
        if (runLen === 5) score += 3
        else if (runLen > 5) score += 1
      } else {
        runColor = modules[y]![x]!
        runLen = 1
      }
    }
  }
  for (let x = 0; x < size; x++) {
    let runColor = modules[0]![x]!
    let runLen = 1
    for (let y = 1; y < size; y++) {
      if (modules[y]![x] === runColor) {
        runLen++
        if (runLen === 5) score += 3
        else if (runLen > 5) score += 1
      } else {
        runColor = modules[y]![x]!
        runLen = 1
      }
    }
  }

  // Rule 2: 2x2 blocks of same color
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const c = modules[y]![x]
      if (c === modules[y]![x + 1] && c === modules[y + 1]![x] && c === modules[y + 1]![x + 1]) {
        score += 3
      }
    }
  }

  // Rule 4: Balance of dark/light modules
  let darkCount = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules[y]![x]) darkCount++
    }
  }
  const total = size * size
  const k = Math.ceil(Math.abs(darkCount * 20 - total * 10) / total) - 1
  score += Math.max(0, k) * 10

  return score
}

/**
 * 将 UTF-8 字符串编码为标准 QR Code 布尔矩阵（true = 深色模块）。
 */
export function encodeQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text)
  const spec = selectVersion(bytes.length)
  const size = spec.version * 4 + 17

  const modules: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false))
  const isFunction: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false))

  // Timing patterns
  for (let i = 0; i < size; i++) {
    setFunctionModule(modules, isFunction, 6, i, i % 2 === 0)
    setFunctionModule(modules, isFunction, i, 6, i % 2 === 0)
  }

  // Finder patterns (3 corners)
  drawFinderPattern(modules, isFunction, 3, 3, size)
  drawFinderPattern(modules, isFunction, size - 4, 3, size)
  drawFinderPattern(modules, isFunction, 3, size - 4, size)

  // Alignment patterns
  const coords = spec.alignCoords
  for (let i = 0; i < coords.length; i++) {
    for (let j = 0; j < coords.length; j++) {
      const isCorner =
        (i === 0 && j === 0) ||
        (i === 0 && j === coords.length - 1) ||
        (i === coords.length - 1 && j === 0)
      if (!isCorner) {
        drawAlignmentPattern(modules, isFunction, coords[i]!, coords[j]!)
      }
    }
  }

  // Reserve format & version bits
  drawFormatBits(modules, isFunction, 0, size)
  drawVersionBits(modules, isFunction, spec.version, size)

  // Place interleaved codewords
  const dataCodewords = buildDataCodewords(bytes, spec)
  const allCodewords = interleaveBlocks(dataCodewords, spec)
  drawCodewords(modules, isFunction, allCodewords, size)

  // Pick lowest-penalty mask
  let bestMask = 0
  let bestScore = Number.MAX_SAFE_INTEGER
  for (let mask = 0; mask < 8; mask++) {
    applyMask(modules, isFunction, mask, size)
    drawFormatBits(modules, isFunction, mask, size)
    const score = penaltyScore(modules, size)
    if (score < bestScore) {
      bestScore = score
      bestMask = mask
    }
    applyMask(modules, isFunction, mask, size)
  }

  applyMask(modules, isFunction, bestMask, size)
  drawFormatBits(modules, isFunction, bestMask, size)
  return modules
}

export interface QrSvgOptions {
  size?: number
  margin?: number
  dark?: string
  light?: string
}

/**
 * 渲染纯矢量 SVG 字符串（本地生成，零网络请求）。
 */
export function renderQrSvg(text: string, options: QrSvgOptions = {}): string {
  const matrix = encodeQrMatrix(text)
  const dim = matrix.length
  const margin = options.margin ?? 4
  const viewSize = dim + margin * 2
  const px = options.size ?? 220
  const dark = options.dark ?? '#111827'
  const light = options.light ?? '#ffffff'

  const parts: string[] = []
  for (let y = 0; y < dim; y++) {
    const row = matrix[y]!
    for (let x = 0; x < dim; x++) {
      if (row[x]) {
        parts.push(`M${x + margin},${y + margin}h1v1h-1z`)
      }
    }
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" ` +
    `width="${px}" height="${px}" shape-rendering="crispEdges">` +
    `<rect width="100%" height="100%" fill="${light}"/>` +
    `<path d="${parts.join('')}" fill="${dark}"/>` +
    `</svg>`
  )
}

/**
 * 渲染可直接绑定至 <img :src="..." /> 的 Data URI。
 */
export function renderQrDataUri(text: string, options: QrSvgOptions = {}): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderQrSvg(text, options))}`
}

const DEFAULT_GATEWAY_HOST = 'gw.mynet.club'
const NON_GATEWAY_HOSTS = new Set([
  '127.0.0.1',
  'localhost',
  '::1',
  '[::1]',
  'my.mynet.club',
  'www.mynet.club',
  'console.mynet.club',
  'admin.mynet.club',
])

/**
 * 规范化网关域名：去除协议头与路径，并将本机回环或管理面板域名映射至默认网关域名。
 */
export function normalizeGatewayHost(raw?: string | null): string {
  const trimmed = (raw || '').trim()
  if (!trimmed) return DEFAULT_GATEWAY_HOST
  const stripped = trimmed
    .replace(/^(?:wss?|https?):\/\//i, '')
    .split('/')[0]
    ?.trim()
    .toLowerCase()
  if (!stripped || NON_GATEWAY_HOSTS.has(stripped)) {
    return DEFAULT_GATEWAY_HOST
  }
  return stripped
}

/**
 * 构造手机端与桌面端通用的设备认领二维码载荷
 * （mynet://claim?gw=...&token=...&node=<node_id>）。
 *
 * node 让手机端在消费一次性 token **之前**就能判断「本机是否已有该设备」，
 * 从而先问用户要不要重建密钥；旧客户端会忽略该参数，不影响兼容。
 */
export function buildClaimQrPayload(
  gatewayHost: string | null | undefined,
  claimToken: string,
  nodeId?: string | number | null,
): string {
  const gw = normalizeGatewayHost(gatewayHost)
  const parts = [`gw=${encodeURIComponent(gw)}`, `token=${encodeURIComponent(claimToken.trim())}`]
  const nid = nodeId === null || nodeId === undefined ? '' : String(nodeId).trim()
  if (nid) parts.push(`node=${encodeURIComponent(nid)}`)
  return `mynet://claim?${parts.join('&')}`
}
