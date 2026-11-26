// 读 ONNX 顶层的 metadata 与图的输入输出维度。构建脚本只要这两样，
// 为此引入 onnx 运行时并不划算，这里直接按 protobuf 的线格式走一遍。

function readVarint(buf, at) {
  let value = 0
  let shift = 0
  for (;;) {
    if (at >= buf.length) throw new Error('ONNX 解析失败：varint 越界')
    const byte = buf[at]
    at += 1
    value |= (byte & 0x7f) << shift
    if ((byte & 0x80) === 0) return [value, at]
    shift += 7
  }
}

function* fields(buf, from = 0, to = buf.length) {
  let at = from
  while (at < to) {
    const [key, afterKey] = readVarint(buf, at)
    const field = key >> 3
    const wire = key & 7
    at = afterKey
    if (wire === 0) {
      const [value, after] = readVarint(buf, at)
      at = after
      yield [field, wire, value]
    } else if (wire === 2) {
      const [len, after] = readVarint(buf, at)
      if (after + len > to) throw new Error('ONNX 解析失败：长度越界')
      yield [field, wire, buf.subarray(after, after + len)]
      at = after + len
    } else if (wire === 5) {
      yield [field, wire, buf.subarray(at, at + 4)]
      at += 4
    } else if (wire === 1) {
      yield [field, wire, buf.subarray(at, at + 8)]
      at += 8
    } else {
      throw new Error(`ONNX 解析失败：未知线格式 ${wire}`)
    }
  }
}

const text = (buf) => Buffer.from(buf).toString('utf8')

/** ValueInfoProto -> { name, dims }；动态维记成维度参数名。 */
function valueInfo(buf) {
  let name = ''
  let dims = []
  for (const [field, wire, value] of fields(buf)) {
    if (field === 1 && wire === 2) name = text(value)
    if (field !== 2 || wire !== 2) continue
    for (const [tField, tWire, tensor] of fields(value)) {
      if (tField !== 1 || tWire !== 2) continue
      for (const [sField, sWire, shape] of fields(tensor)) {
        if (sField !== 2 || sWire !== 2) continue
        dims = []
        for (const [dField, dWire, dim] of fields(shape)) {
          if (dField !== 1 || dWire !== 2) continue
          let dimValue = null
          for (const [vField, vWire, v] of fields(dim)) {
            if (vField === 1 && vWire === 0) dimValue = v
            if (vField === 2 && vWire === 2) dimValue = text(v)
          }
          dims.push(dimValue)
        }
      }
    }
  }
  return { name, dims }
}

/** @returns {{ metadata: Record<string,string>, inputs: {name:string,dims:(number|string|null)[]}[], outputs: {name:string,dims:(number|string|null)[]}[] }} */
export function readOnnxMeta(buf) {
  const metadata = {}
  const inputs = []
  const outputs = []
  for (const [field, wire, value] of fields(buf)) {
    if (wire !== 2) continue
    if (field === 14) {
      let key = ''
      let val = ''
      for (const [kField, kWire, k] of fields(value)) {
        if (kField === 1 && kWire === 2) key = text(k)
        if (kField === 2 && kWire === 2) val = text(k)
      }
      if (key) metadata[key] = val
    }
    if (field !== 7) continue
    for (const [gField, gWire, item] of fields(value)) {
      if (gWire !== 2) continue
      if (gField === 11) inputs.push(valueInfo(item))
      if (gField === 12) outputs.push(valueInfo(item))
    }
  }
  return { metadata, inputs, outputs }
}

/** Ultralytics 把类别写成 Python 字典字面量：{0: 'equip_slot', 1: 'non_equip', ...} */
export function parseNames(raw) {
  const names = {}
  if (!raw) return names
  for (const m of raw.matchAll(/(\d+)\s*:\s*'([^']*)'/g)) names[Number(m[1])] = m[2]
  return names
}
