export const MAX_CSV_BYTES = 32 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = MAX_CSV_BYTES + 1024 * 1024;
export const CSV_SIZE_ERROR = 'CSV 文件不能超过 32 MiB，请拆分后上传';

export class CsvUploadError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/** Bound actual bytes as well as Content-Length; never accept a truncated CSV. */
export async function readCsvUpload(request: Request, limit: number): Promise<Uint8Array> {
  const declared = request.headers.get('content-length');
  if (declared !== null && !/^\d+$/.test(declared)) throw new CsvUploadError('无效的 Content-Length');
  if (declared !== null && Number(declared) > limit) throw new CsvUploadError(CSV_SIZE_ERROR, 413);
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) {
          await reader.cancel().catch(() => {});
          throw new CsvUploadError(CSV_SIZE_ERROR, 413);
        }
        chunks.push(value);
      }
    } catch (error) {
      if (error instanceof CsvUploadError) throw error;
      throw new CsvUploadError('上传请求读取失败，请重试或拆分 CSV');
    } finally { reader.releaseLock(); }
  }
  if (declared !== null && Number(declared) !== size) {
    throw new CsvUploadError('上传内容不完整，可能被代理截断，请重试或拆分 CSV');
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}
