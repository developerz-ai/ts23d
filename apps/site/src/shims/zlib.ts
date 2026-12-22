// Browser stand-in for node:zlib. The library unpacks PNGs with it (images stamped into cells, the
// model outputs that a hybrid's recipe mends while it compiles), so that half is real. PNG encoding
// is the library's own deflate; nothing here packs, and the stub fails loudly if that changes.

export { inflate as inflateSync } from './inflate.ts';

export function deflateSync(_data: Uint8Array): Uint8Array {
  throw new Error('deflateSync is not available in the browser build of the ts23d site');
}
