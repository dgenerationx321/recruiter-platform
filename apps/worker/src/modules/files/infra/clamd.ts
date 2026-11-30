import { Socket } from 'node:net';

const CHUNK = 64 * 1024;

export type ClamdVerdict = { infected: false } | { infected: true; signature: string };

/**
 * Scans bytes with clamd's INSTREAM command: the file goes in length-prefixed chunks and the
 * daemon answers "stream: OK" or "stream: <signature> FOUND". Nothing touches the disk.
 */
export function clamdScan(
  bytes: Buffer,
  options: { host: string; port: number; timeoutMs: number },
): Promise<ClamdVerdict> {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    const replies: Buffer[] = [];
    socket.setTimeout(options.timeoutMs);
    socket.on('timeout', () => socket.destroy(new Error('clamd timed out')));
    socket.on('error', reject);
    socket.on('data', (data: Buffer) => replies.push(data));
    socket.on('end', () => {
      const reply = Buffer.concat(replies).toString('utf8').replace(/\0/g, '').trim();
      if (reply.endsWith('OK')) resolve({ infected: false });
      else if (reply.endsWith('FOUND')) {
        resolve({
          infected: true,
          signature: reply.replace(/^stream:\s*/, '').replace(/\s*FOUND$/, ''),
        });
      } else reject(new Error(`clamd: ${reply || 'no reply'}`));
    });
    socket.connect(options.port, options.host, () => {
      socket.write('zINSTREAM\0');
      for (let offset = 0; offset < bytes.length; offset += CHUNK) {
        const chunk = bytes.subarray(offset, offset + CHUNK);
        const size = Buffer.alloc(4);
        size.writeUInt32BE(chunk.length);
        socket.write(size);
        socket.write(chunk);
      }
      socket.end(Buffer.alloc(4));
    });
  });
}
