import { createHash } from 'node:crypto';
import Blowfish from 'blowfish';

export function calcBlowfishKey(trackId: string | number): string {
  const SECRET = 'g4el58wc0zvf9na1';
  const md5 = createHash('md5')
    .update(Buffer.from(String(trackId)))
    .digest('hex');
  let key = '';
  for (let i = 0; i < 16; i++) {
    key += String.fromCharCode(md5.charCodeAt(i) ^ md5.charCodeAt(i + 16) ^ SECRET.charCodeAt(i));
  }
  return key;
}

function decryptCBC(
  bf: InstanceType<typeof Blowfish>,
  data: Buffer,
  prev: Buffer,
): { data: Buffer; iv: Buffer } {
  const blockSize = 8;
  const out: Buffer[] = [];

  for (let off = 0; off < data.length; off += blockSize) {
    const b = data.subarray(off, off + blockSize);
    if (b.length < blockSize) {
      out.push(Buffer.from(b));
      break;
    }
    bf.xl_par = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
    bf.xr_par = ((b[4] << 24) | (b[5] << 16) | (b[6] << 8) | b[7]) >>> 0;
    bf.decipher();
    const dec = Buffer.from([
      (bf.xl_par >>> 24) & 0xff,
      (bf.xl_par >>> 16) & 0xff,
      (bf.xl_par >>> 8) & 0xff,
      bf.xl_par & 0xff,
      (bf.xr_par >>> 24) & 0xff,
      (bf.xr_par >>> 16) & 0xff,
      (bf.xr_par >>> 8) & 0xff,
      bf.xr_par & 0xff,
    ]);
    for (let i = 0; i < blockSize; i++) dec[i] ^= prev[i];
    out.push(dec);
    prev = b;
  }

  return { data: Buffer.concat(out), iv: prev };
}

export function decryptTrack(trackId: string | number, encrypted: Buffer): Buffer {
  const bf = new Blowfish(calcBlowfishKey(trackId));
  const iv = Buffer.from([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07]);
  const blockSize = 2048;
  const out: Buffer[] = [];
  let i = 0;
  for (let offset = 0; offset < encrypted.length; offset += blockSize) {
    const chunk = encrypted.subarray(offset, offset + blockSize);
    if (i % 3 === 0 && chunk.length === blockSize) {
      const r = decryptCBC(bf, chunk, iv);
      out.push(r.data);
    } else {
      out.push(Buffer.from(chunk));
    }
    i++;
  }
  return Buffer.concat(out);
}

export function createDecryptStream(trackId: string | number): TransformStream<Buffer, Buffer> {
  const bf = new Blowfish(calcBlowfishKey(trackId));
  const iv = Buffer.from([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07]);
  const blockSize = 2048;
  let blockIndex = 0;
  let buf = Buffer.alloc(0);

  return new TransformStream({
    transform(chunk, controller) {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= blockSize) {
        const blk = buf.subarray(0, blockSize);
        buf = buf.subarray(blockSize);
        if (blockIndex % 3 === 0) {
          const r = decryptCBC(bf, blk, iv);
          controller.enqueue(r.data);
        } else {
          controller.enqueue(Buffer.from(blk));
        }
        blockIndex++;
      }
    },
    flush(controller) {
      if (buf.length > 0) controller.enqueue(Buffer.from(buf));
    },
  });
}
