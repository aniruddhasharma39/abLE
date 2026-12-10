export const MAX_PORTFOLIO_IMAGE_BYTES = 10 * 1024 * 1024;

export type PortfolioImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export function detectPortfolioImageMime(buffer: Buffer): PortfolioImageMime | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * Strips EXIF/XMP/IPTC/comment metadata segments from JPEG while preserving image frames.
 */
export function stripJpegMetadata(buffer: Buffer): Buffer {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return buffer;
  }
  const out: Buffer[] = [buffer.subarray(0, 2)];
  let offset = 2;

  while (offset + 1 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      out.push(buffer.subarray(offset));
      break;
    }
    const marker = buffer[offset + 1]!;
    // Standalone markers (RST0..7, SOI, EOI, TEM)
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      out.push(buffer.subarray(offset, offset + 2));
      offset += 2;
      if (marker === 0xd9) break;
      continue;
    }
    // Start of Scan: copy rest of entropy-coded stream verbatim
    if (marker === 0xda) {
      out.push(buffer.subarray(offset));
      break;
    }
    if (offset + 4 > buffer.length) {
      out.push(buffer.subarray(offset));
      break;
    }
    const segLen = buffer.readUInt16BE(offset + 2);
    if (segLen < 2 || offset + 2 + segLen > buffer.length) {
      out.push(buffer.subarray(offset));
      break;
    }
    const isMetadataMarker =
      marker === 0xe1 || // APP1 (EXIF, XMP, GPS)
      marker === 0xe2 || // APP2 (ICC/MPF)
      marker === 0xed || // APP13 (IPTC)
      marker === 0xfe; // COM (comments)
    if (!isMetadataMarker) {
      out.push(buffer.subarray(offset, offset + 2 + segLen));
    }
    offset += 2 + segLen;
  }
  return Buffer.concat(out);
}

/**
 * Strips eXIf and text metadata chunks from PNG buffers.
 */
export function stripPngMetadata(buffer: Buffer): Buffer {
  if (buffer.length < 8) return buffer;
  const out: Buffer[] = [buffer.subarray(0, 8)];
  let offset = 8;
  const STRIP_CHUNKS = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt']);

  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > buffer.length) {
      out.push(buffer.subarray(offset));
      break;
    }
    if (!STRIP_CHUNKS.has(type)) {
      out.push(buffer.subarray(offset, chunkEnd));
    }
    offset = chunkEnd;
  }
  return Buffer.concat(out);
}

/**
 * Strips EXIF and XMP RIFF chunks from WebP buffers.
 */
export function stripWebpMetadata(buffer: Buffer): Buffer {
  if (buffer.length < 12) return buffer;
  const chunks: Buffer[] = [];
  let offset = 12;

  while (offset + 8 <= buffer.length) {
    const fourcc = buffer.subarray(offset, offset + 4).toString('ascii');
    const size = buffer.readUInt32LE(offset + 4);
    const paddedSize = size + (size % 2);
    const end = offset + 8 + paddedSize;
    if (end > buffer.length) {
      chunks.push(buffer.subarray(offset));
      break;
    }
    if (fourcc !== 'EXIF' && fourcc !== 'XMP ') {
      chunks.push(buffer.subarray(offset, end));
    }
    offset = end;
  }

  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(4 + body.length, 4);
  header.write('WEBP', 8, 'ascii');
  return Buffer.concat([header, body]);
}

export function stripImageMetadata(buffer: Buffer, mime: PortfolioImageMime): Buffer {
  if (mime === 'image/jpeg') return stripJpegMetadata(buffer);
  if (mime === 'image/png') return stripPngMetadata(buffer);
  return stripWebpMetadata(buffer);
}

export function suggestAltText(
  kind: 'COVER' | 'PHOTO' | 'GALLERY' | 'LISTING',
  fileName?: string,
): string {
  const cleaned = (fileName ?? '')
    .replace(/\.[a-zA-Z0-9]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length >= 4) {
    const prefix =
      kind === 'COVER'
        ? 'Cover banner:'
        : kind === 'PHOTO'
          ? 'Profile photo:'
          : kind === 'LISTING'
            ? 'Listing item:'
            : 'Portfolio work:';
    return `${prefix} ${cleaned}`.slice(0, 250);
  }
  if (kind === 'COVER') return 'Seller studio and craft banner image';
  if (kind === 'PHOTO') return 'Seller profile portrait';
  if (kind === 'LISTING') return 'Product or service sample photo';
  return 'Handcrafted item or performance sample from seller portfolio';
}
