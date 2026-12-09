import "server-only";

/**
 * A small streaming ZIP writer (stored, no compression: photos and PDFs are
 * already compressed). Each file streams through once; sizes and CRC go in a
 * data descriptor after it. Limited to 4 GB in total (no ZIP64).
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array, crc = 0) {
  let c = ~crc >>> 0;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

function dosTime(d: Date) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

export type ZipSource = { name: string; data: Uint8Array | string } | { name: string; stream: () => AsyncIterable<Uint8Array> };

/** Streams the given files as one ZIP. Files are produced lazily, in order. */
export function zipStream(files: AsyncIterable<ZipSource> | Iterable<ZipSource>): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  const central: Uint8Array[] = [];
  let offset = 0;
  let count = 0;
  const now = dosTime(new Date());

  async function* gen() {
    for await (const f of files) {
      const name = enc.encode(f.name);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0808, true); // data descriptor + UTF-8 names
      local.setUint16(8, 0, true); // stored
      local.setUint16(10, now.time, true);
      local.setUint16(12, now.date, true);
      local.setUint16(26, name.length, true);
      const start = offset;
      yield new Uint8Array(local.buffer);
      yield name;
      offset += 30 + name.length;
      let crc = 0;
      let size = 0;
      const chunks = "stream" in f ? f.stream() : [typeof f.data === "string" ? enc.encode(f.data) : f.data];
      for await (const chunk of chunks) {
        crc = crc32(chunk, crc);
        size += chunk.length;
        yield chunk;
      }
      offset += size;
      const desc = new DataView(new ArrayBuffer(16));
      desc.setUint32(0, 0x08074b50, true);
      desc.setUint32(4, crc, true);
      desc.setUint32(8, size, true);
      desc.setUint32(12, size, true);
      yield new Uint8Array(desc.buffer);
      offset += 16;
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true);
      c.setUint16(4, 20, true);
      c.setUint16(6, 20, true);
      c.setUint16(8, 0x0808, true);
      c.setUint16(12, now.time, true);
      c.setUint16(14, now.date, true);
      c.setUint32(16, crc, true);
      c.setUint32(20, size, true);
      c.setUint32(24, size, true);
      c.setUint16(28, name.length, true);
      c.setUint32(42, start, true);
      central.push(new Uint8Array(c.buffer), name);
      count++;
      if (offset > 0xffffffff) throw new Error("Export is larger than 4 GB");
    }
    const cdStart = offset;
    let cdSize = 0;
    for (const part of central) {
      cdSize += part.length;
      yield part;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, count, true);
    end.setUint16(10, count, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, cdStart, true);
    yield new Uint8Array(end.buffer);
  }

  const it = gen();
  return new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await it.next();
        if (done) controller.close();
        else controller.enqueue(value);
      } catch (e) {
        controller.error(e);
      }
    },
    async cancel() {
      await it.return(undefined);
    },
  });
}
