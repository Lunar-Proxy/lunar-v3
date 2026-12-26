export type FrameCodec = {
  seal(value: ArrayBuffer | ArrayBufferView): ArrayBuffer;
  unseal(value: ArrayBuffer | ArrayBufferView): ArrayBuffer;
};

export type FrameCodecConfig = {
  version: 2;
  key: string;
  tag: string;
  headerLength: number;
  nonceLength: number;
  headerCursor: number;
  paddingMinimum: number;
  paddingMaximum: number;
  padMode: 'prefix' | 'suffix' | 'split';
  keyStep: number;
  nonceStep: number;
};

const toBytes = (value: ArrayBuffer | ArrayBufferView): Uint8Array => {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  throw new TypeError('Expected a binary transport frame');
};

const decodeHex = (value: string): Uint8Array => {
  if (!/^(?:[\da-f]{2})+$/i.test(value)) return new Uint8Array();
  return Uint8Array.from(value.match(/../g) || [], byte => Number.parseInt(byte, 16));
};

type RandomSource = { getRandomValues(arr: Uint8Array): void };

const randomSource = (): RandomSource | null => {
  const g = globalThis.crypto as unknown as RandomSource | undefined;
  return g && typeof g.getRandomValues === 'function' ? g : null;
};

const fillRandom = (value: Uint8Array): Uint8Array => {
  const rng = randomSource();
  if (!rng) throw new Error('Secure randomness is unavailable');
  for (let offset = 0; offset < value.length; offset += 65_536)
    rng.getRandomValues(value.subarray(offset, offset + 65_536));
  return value;
};

const randomByte = (): number => {
  const rng = randomSource();
  if (!rng) throw new Error('Secure randomness is unavailable');
  const buf = new Uint8Array(1);
  rng.getRandomValues(buf);
  return buf[0];
};

const createVariableFrameCodec = (config: FrameCodecConfig): FrameCodec => {
  const key = decodeHex(config.key);
  const tag = decodeHex(config.tag);
  const metadataLength = config.nonceLength + 2 + tag.length;
  const integers = [
    config.headerLength,
    config.nonceLength,
    config.headerCursor,
    config.paddingMinimum,
    config.paddingMaximum,
    config.keyStep,
    config.nonceStep,
  ];
  if (
    config.version !== 2 ||
    integers.some(value => !Number.isSafeInteger(value)) ||
    key.length < 24 ||
    tag.length !== 4 ||
    config.nonceLength < 8 ||
    config.nonceLength > 16 ||
    config.headerLength < config.nonceLength + 12 ||
    config.headerCursor < 1 ||
    config.headerCursor + metadataLength > config.headerLength ||
    config.paddingMinimum < 0 ||
    config.paddingMaximum < config.paddingMinimum ||
    config.paddingMaximum > 63 ||
    !['prefix', 'suffix', 'split'].includes(config.padMode) ||
    config.keyStep < 1 ||
    config.nonceStep < 1
  ) {
    throw new Error('Invalid variable frame codec configuration');
  }

  const nonceOffset = config.headerCursor;
  const paddingOffset = nonceOffset + config.nonceLength;
  const prefixOffset = paddingOffset + 1;
  const tagOffset = prefixOffset + 1;
  const mask = (index: number, nonce: Uint8Array): number =>
    key[(index * config.keyStep + nonce[index % nonce.length]) % key.length] ^
    nonce[(index * config.nonceStep) % nonce.length];

  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const lcm = (a: number, b: number): number => (a / gcd(a, b)) * b;
  const periodLength = lcm(key.length / gcd(config.keyStep, key.length), config.nonceLength);
  const period = new Uint8Array(periodLength);
  const maskPeriod = (nonce: Uint8Array, length: number): Uint8Array => {
    const size = Math.min(periodLength, Math.max(length, 1));
    for (let i = 0; i < size; i++) period[i] = mask(6 + i, nonce);
    return size === periodLength ? period : period.subarray(0, size);
  };
  const xorBlock = (
    output: Uint8Array,
    outputOffset: number,
    input: Uint8Array,
    inputOffset: number,
    length: number,
    period: Uint8Array,
  ): void => {
    const stride = period.length;
    let done = 0;
    if (stride % 4 === 0 && length >= 16) {
      const words = new Uint32Array(stride >> 2);
      for (let i = 0; i < stride; i += 4) {
        words[i >> 2] =
          period[i] | (period[i + 1] << 8) | (period[i + 2] << 16) | (period[i + 3] << 24);
      }
      const viewOut = new DataView(output.buffer, output.byteOffset, output.byteLength);
      const viewIn = new DataView(input.buffer, input.byteOffset, input.byteLength);
      let out = outputOffset;
      let inp = inputOffset;
      let phase = 0;
      for (; done + 4 <= length; done += 4) {
        viewOut.setUint32(out, viewIn.getUint32(inp, true) ^ words[phase >> 2], true);
        out += 4;
        inp += 4;
        phase += 4;
        if (phase === stride) phase = 0;
      }
    }
    let out = outputOffset + done;
    let inp = inputOffset + done;
    for (; done < length; done++) output[out++] = input[inp++] ^ period[done % stride];
  };

  return {
    seal(value) {
      const input = toBytes(value);
      const paddingRange = config.paddingMaximum - config.paddingMinimum + 1;
      const random = fillRandom(new Uint8Array(3));
      const padding = config.paddingMinimum + (random[0] % paddingRange);
      const prefixPadding =
        config.padMode === 'prefix'
          ? padding
          : config.padMode === 'suffix'
            ? 0
            : random[1] % (padding + 1);
      const output = new Uint8Array(config.headerLength + padding + input.length);
      const payloadOffset = config.headerLength + prefixPadding;
      fillRandom(output.subarray(0, config.headerLength));
      fillRandom(output.subarray(config.headerLength, payloadOffset));
      fillRandom(output.subarray(payloadOffset + input.length));
      output[0] = random[2];
      while (output[0] >= 1 && output[0] <= 5) output[0] = randomByte();

      const nonce = output.subarray(nonceOffset, nonceOffset + config.nonceLength);
      output[paddingOffset] = padding ^ mask(0, nonce);
      output[prefixOffset] = prefixPadding ^ mask(1, nonce);
      for (let index = 0; index < tag.length; index++) {
        output[tagOffset + index] = tag[index] ^ mask(index + 2, nonce);
      }

      xorBlock(output, payloadOffset, input, 0, input.length, maskPeriod(nonce, input.length));
      return output.buffer;
    },
    unseal(value) {
      const input = toBytes(value);
      if (input.length < config.headerLength + config.paddingMinimum) {
        throw new Error('Invalid binary transport frame');
      }
      const nonce = input.subarray(nonceOffset, nonceOffset + config.nonceLength);
      const padding = input[paddingOffset] ^ mask(0, nonce);
      const prefixPadding = input[prefixOffset] ^ mask(1, nonce);
      if (
        padding < config.paddingMinimum ||
        padding > config.paddingMaximum ||
        prefixPadding > padding ||
        (config.padMode === 'prefix' && prefixPadding !== padding) ||
        (config.padMode === 'suffix' && prefixPadding !== 0) ||
        input.length < config.headerLength + padding
      ) {
        throw new Error('Invalid binary transport frame');
      }
      for (let index = 0; index < tag.length; index++) {
        if ((input[tagOffset + index] ^ mask(index + 2, nonce)) !== tag[index]) {
          throw new Error('Invalid binary transport frame');
        }
      }

      const output = new Uint8Array(input.length - config.headerLength - padding);
      const payloadOffset = config.headerLength + prefixPadding;
      xorBlock(output, 0, input, payloadOffset, output.length, maskPeriod(nonce, output.length));
      return output.buffer;
    },
  };
};

export const createFrameCodec = (config: FrameCodecConfig): FrameCodec =>
  createVariableFrameCodec(config);

export const wrapSocketChannel = (socket: any, codec: FrameCodec): any => {
  const messageListeners = new WeakMap<object, any>();
  let onmessage: any = null;
  let wrappedSocket: any;

  const wrapEvent = (event: any) => {
    let data: any;
    let hasData = false;
    return new Proxy(event, {
      get(target, property) {
        if (property === 'data') {
          if (!hasData) {
            hasData = true;
            const raw = target.data;
            if (raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) {
              try {
                data = codec.unseal(raw);
              } catch {
                data = raw;
                try {
                  (target as any).target?.close?.(1011, 'Frame decode failed');
                } catch {}
              }
            } else {
              data = raw;
            }
          }
          return data;
        }
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };
  const wrapListener = (listener: any) => (event: any) => {
    const wrappedEvent = wrapEvent(event);
    if (typeof listener === 'function') {
      Reflect.apply(listener, wrappedSocket, [wrappedEvent]);
    } else {
      Reflect.apply(listener.handleEvent, listener, [wrappedEvent]);
    }
  };

  wrappedSocket = new Proxy(socket, {
    get(target, property) {
      switch (property) {
        case 'send':
          return (value: any, ...args: any[]) => {
            const binary = value instanceof ArrayBuffer || ArrayBuffer.isView(value);
            return target.send(binary ? codec.seal(value) : value, ...args);
          };
        case 'addEventListener':
          return (type: any, listener: any, options: any) => {
            if (type !== 'message' || !listener) {
              return target.addEventListener(type, listener, options);
            }
            let wrapped = messageListeners.get(listener);
            if (!wrapped) {
              wrapped = wrapListener(listener);
              messageListeners.set(listener, wrapped);
            }
            return target.addEventListener(type, wrapped, options);
          };
        case 'removeEventListener':
          return (type: any, listener: any, options: any) => {
            const wrapped =
              type === 'message' ? messageListeners.get(listener) || listener : listener;
            if (type === 'message' && listener) messageListeners.delete(listener);
            return target.removeEventListener(type, wrapped, options);
          };
        case 'onmessage':
          return onmessage;
        default: {
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        }
      }
    },
    set(target, property, value) {
      if (property !== 'onmessage') return Reflect.set(target, property, value, target);
      onmessage = value;
      target.onmessage = value ? wrapListener(value) : null;
      return true;
    },
  });

  return wrappedSocket;
};

const socketCtorKey = String.fromCharCode(87, 101, 98, 83, 111, 99, 107, 101, 116);
const nativeSocketKey = Symbol.for('__native_web_socket__');

export function nativeWebSocket(): typeof WebSocket {
  const scope = globalThis as unknown as Record<symbol, unknown>;
  return (scope[nativeSocketKey] as typeof WebSocket | undefined) ?? globalThis.WebSocket;
}

export const installSocketCodec = (
  endpoint: string | ((url: string) => boolean),
  codec: FrameCodec,
): (() => void) => {
  const globalScope = globalThis as unknown as Record<string | symbol, any>;
  const NativeCtor = globalScope[nativeSocketKey] ?? globalScope[socketCtorKey];
  if (typeof NativeCtor !== 'function') return () => {};
  if (!globalScope[nativeSocketKey]) globalScope[nativeSocketKey] = NativeCtor;
  const shouldWrap = typeof endpoint === 'function' ? endpoint : (url: string) => url === endpoint;
  const FramedCtor = new Proxy(NativeCtor, {
    construct(target, args) {
      const socket: any = Reflect.construct(target, args, target);
      let url = '';
      try {
        url = new URL(String(args[0]), location.href).href;
      } catch {}
      if (!shouldWrap(url)) return socket;
      try {
        socket.addEventListener('close', () => {
          globalScope.dispatchEvent?.(new CustomEvent('lunar:wisp-closed', { detail: { socket } }));
        });
      } catch {}
      return wrapSocketChannel(socket, codec);
    },
  });
  globalScope[socketCtorKey] = FramedCtor;
  return () => {
    if (globalScope[socketCtorKey] === FramedCtor) globalScope[socketCtorKey] = NativeCtor;
  };
};
