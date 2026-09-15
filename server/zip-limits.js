// Inspect ZIP directory sizes before the DOCX library inflates document entries.
export function inspectDocxZip(buffer) {
  let end = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('DOCX压缩结构无效');
  const count = buffer.readUInt16LE(end + 10);
  let offset = buffer.readUInt32LE(end + 16),
    total = 0;
  if (count > 2000 || buffer.readUInt16LE(end + 4) !== 0 || buffer.readUInt16LE(end + 6) !== 0)
    throw new Error('DOCX结构过于复杂，请拆分文件');
  for (let i = 0; i < count; i++) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50)
      throw new Error('DOCX目录损坏或使用了不支持的ZIP64格式');
    const size = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28),
      extraLength = buffer.readUInt16LE(offset + 30),
      commentLength = buffer.readUInt16LE(offset + 32);
    if (buffer.readUInt16LE(offset + 8) & 1) throw new Error('暂不支持加密Word文件');
    total += size;
    if (total > 30 * 1024 * 1024 || size > 16 * 1024 * 1024)
      throw new Error('DOCX解压内容超过限制，请拆分或移除大图后上传');
    offset += 46 + nameLength + extraLength + commentLength;
  }
}
