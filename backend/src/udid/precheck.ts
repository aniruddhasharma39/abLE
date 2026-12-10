export const MAX_UDID_FILE_BYTES = 5 * 1024 * 1024;
export const MIN_BLUR_QUALITY_SCORE = 20;

export interface PrecheckResult {
  ok: boolean;
  detectedMime?: 'application/pdf' | 'image/jpeg' | 'image/png';
  malwareClean: boolean;
  imageQualityScore?: number;
  reason?: string;
}

export interface PrecheckOptions {
  scanner?: MalwareScanner;
  imageQualityScore?: number;
}

export interface MalwareScanner {
  scan(buffer: Buffer): Promise<boolean>;
}

export const devClamAvStub: MalwareScanner = {
  async scan(_buffer: Buffer): Promise<boolean> {
    return true;
  },
};

export function detectMagicMime(buffer: Buffer): 'application/pdf' | 'image/jpeg' | 'image/png' | null {
  if (buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === '%PDF') {
    return 'application/pdf';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  return null;
}

export async function runUdidPrechecks(
  buffer: Buffer,
  scannerOrOpts: MalwareScanner | PrecheckOptions = devClamAvStub,
): Promise<PrecheckResult> {
  const opts: PrecheckOptions =
    'scan' in scannerOrOpts ? { scanner: scannerOrOpts } : scannerOrOpts;
  const scanner = opts.scanner ?? devClamAvStub;

  if (buffer.length === 0) {
    return { ok: false, malwareClean: true, reason: 'Uploaded file is empty.' };
  }
  if (buffer.length > MAX_UDID_FILE_BYTES) {
    return { ok: false, malwareClean: true, reason: 'File exceeds the 5 MB size limit.' };
  }
  const mime = detectMagicMime(buffer);
  if (!mime) {
    return {
      ok: false,
      malwareClean: true,
      reason: 'Unsupported file format. Upload a valid PDF, JPG, or PNG.',
    };
  }
  if (
    (mime === 'image/jpeg' || mime === 'image/png') &&
    opts.imageQualityScore !== undefined &&
    opts.imageQualityScore < MIN_BLUR_QUALITY_SCORE
  ) {
    return {
      ok: false,
      detectedMime: mime,
      malwareClean: true,
      imageQualityScore: opts.imageQualityScore,
      reason:
        'Document image is too blurry to read. Please upload a clear, sharp photo or scan.',
    };
  }
  const clean = await scanner.scan(buffer);
  if (!clean) {
    return { ok: false, detectedMime: mime, malwareClean: false, reason: 'File failed malware scan.' };
  }
  return {
    ok: true,
    detectedMime: mime,
    malwareClean: true,
    ...(opts.imageQualityScore !== undefined ? { imageQualityScore: opts.imageQualityScore } : {}),
  };
}
