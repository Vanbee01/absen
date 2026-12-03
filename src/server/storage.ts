import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { getCompanyContext } from './tenant-context.ts';

const DATA_ROOT = path.resolve(process.env.APP_DATA_DIR || path.resolve(process.cwd(), '.data'));
function getPhotosDir(): string {
  const companyId = getCompanyContext();
  return companyId === 1
    ? path.resolve(DATA_ROOT, 'uploads', 'photos')
    : path.resolve(DATA_ROOT, 'companies', String(companyId), 'uploads', 'photos');
}

function getAttachmentsDir(): string {
  const companyId = getCompanyContext();
  return companyId === 1
    ? path.resolve(DATA_ROOT, 'uploads', 'attachments')
    : path.resolve(DATA_ROOT, 'companies', String(companyId), 'uploads', 'attachments');
}

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024;

export function ensureStorageDirs(): void {
  fs.mkdirSync(getPhotosDir(), { recursive: true });
  fs.mkdirSync(getAttachmentsDir(), { recursive: true });
}

function detectImageType(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function detectAttachmentType(buf: Buffer): { ext: string; mime: string } | null {
  const image = detectImageType(buf);
  if (image) return image;
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { ext: 'pdf', mime: 'application/pdf' };
  }
  return null;
}

function decodeBase64Payload(dataUrl: string): Buffer {
  const commaIdx = dataUrl.indexOf(',');
  const base64Body =
    dataUrl.startsWith('data:') && commaIdx !== -1
      ? dataUrl.slice(commaIdx + 1)
      : dataUrl;
  return Buffer.from(base64Body, 'base64');
}

export function saveAttendancePhoto(dataUrl: string): string {
  ensureStorageDirs();
  const buf = decodeBase64Payload(dataUrl);
  if (buf.length === 0 || buf.length > MAX_PHOTO_BYTES) {
    throw new Error('Ukuran foto tidak valid atau melebihi batas 2 MB.');
  }
  const detected = detectImageType(buf);
  if (!detected) {
    throw new Error('Format foto harus berupa JPEG, PNG, atau WebP yang valid.');
  }
  const filename = `${crypto.randomUUID()}.${detected.ext}`;
  const photosDir = getPhotosDir();
  const target = path.resolve(photosDir, filename);
  if (!target.startsWith(photosDir + path.sep)) {
    throw new Error('Path penyimpanan foto tidak valid.');
  }
  fs.writeFileSync(target, buf);
  return filename;
}

export function saveLeaveAttachment(
  dataUrl: string,
  originalName: string,
): { filename: string; safeOriginalName: string } {
  ensureStorageDirs();
  const buf = decodeBase64Payload(dataUrl);
  if (buf.length === 0 || buf.length > MAX_ATTACHMENT_BYTES) {
    throw new Error('Ukuran lampiran tidak valid atau melebihi batas 3 MB.');
  }
  const detected = detectAttachmentType(buf);
  if (!detected) {
    throw new Error('Format lampiran harus berupa PDF, JPEG, PNG, atau WebP.');
  }
  const filename = `${crypto.randomUUID()}.${detected.ext}`;
  const attachmentsDir = getAttachmentsDir();
  const target = path.resolve(attachmentsDir, filename);
  if (!target.startsWith(attachmentsDir + path.sep)) {
    throw new Error('Path penyimpanan lampiran tidak valid.');
  }
  fs.writeFileSync(target, buf);
  const safeOriginalName = originalName
    .replace(/[^a-zA-Z0-9._\-\s]/g, '')
    .trim()
    .slice(0, 80) || `lampiran.${detected.ext}`;
  return { filename, safeOriginalName };
}

export function resolvePrivateAsset(
  kind: 'photo' | 'attachment',
  filename: string,
): { filePath: string; contentType: string } | null {
  if (!/^[a-zA-Z0-9_.\-]+$/.test(filename)) {
    return null;
  }
  const baseDir = kind === 'photo' ? getPhotosDir() : getAttachmentsDir();
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved)) {
    return null;
  }
  const ext = path.extname(resolved).toLowerCase();
  const contentType =
    ext === '.png'
      ? 'image/png'
      : ext === '.webp'
        ? 'image/webp'
        : ext === '.pdf'
          ? 'application/pdf'
          : 'image/jpeg';
  return { filePath: resolved, contentType };
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/**
 * Menghasilkan file PNG valid untuk foto sampel seed historis (berukuran 240x180)
 * agar thumbnail dan modal verifikasi foto admin langsung menampilkan gambar nyata.
 */
export function ensureSeedSamplePhoto(
  filename: string,
  primaryRgb: [number, number, number],
  accentRgb: [number, number, number],
): string {
  ensureStorageDirs();
  const photosDir = getPhotosDir();
  const target = path.resolve(photosDir, filename);
  if (fs.existsSync(target)) {
    return filename;
  }
  const width = 240;
  const height = 180;
  const raw = Buffer.alloc((width * 3 + 1) * height);

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 3 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 3;
      const inFrame = x > 18 && x < width - 18 && y > 18 && y < height - 18;
      const inSilhouetteHead = (x - 120) ** 2 + (y - 68) ** 2 < 24 ** 2;
      const inSilhouetteBody =
        (x - 120) ** 2 / (48 ** 2) + (y - 135) ** 2 / (42 ** 2) < 1 && y >= 94;

      if (inSilhouetteHead || inSilhouetteBody) {
        raw[px] = accentRgb[0];
        raw[px + 1] = accentRgb[1];
        raw[px + 2] = accentRgb[2];
      } else if (inFrame) {
        raw[px] = Math.min(255, primaryRgb[0] + Math.round((y / height) * 18));
        raw[px + 1] = Math.min(255, primaryRgb[1] + Math.round((y / height) * 20));
        raw[px + 2] = Math.min(255, primaryRgb[2] + Math.round((y / height) * 24));
      } else {
        raw[px] = 16;
        raw[px + 1] = 23;
        raw[px + 2] = 32;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw);
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  fs.writeFileSync(target, png);
  return filename;
}

/**
 * Menghapus berkas privat (foto absensi / lampiran izin) dari disk. Dipanggil HANYA setelah
 * transaksi database berhasil di-commit. Kegagalan hapus berkas tidak membatalkan apa pun
 * (berkas yatim di disk tidak berbahaya, sedangkan baris DB yang sudah terhapus tidak bisa dibatalkan).
 * Mengembalikan jumlah berkas yang berhasil dihapus.
 */
export function deletePrivateAssets(
  kind: 'photo' | 'attachment',
  filenames: string[],
): number {
  const baseDir = kind === 'photo' ? getPhotosDir() : getAttachmentsDir();
  let removed = 0;
  for (const filename of new Set(filenames)) {
    if (!/^[a-zA-Z0-9_.\-]+$/.test(filename)) continue;
    const resolved = path.resolve(baseDir, filename);
    if (!resolved.startsWith(baseDir + path.sep)) continue;
    try {
      fs.unlinkSync(resolved);
      removed += 1;
    } catch {
      // abaikan: berkas sudah tidak ada atau tidak dapat dihapus
    }
  }
  return removed;
}
