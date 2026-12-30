// Runs before every test file (see "setupFiles" in package.json).
// jsdom does not provide TextEncoder/TextDecoder, but react-router and
// AuthPage's password byte check need them, so use Node's versions.
import { TextDecoder, TextEncoder } from 'node:util'

if (!globalThis.TextEncoder) {
  globalThis.TextEncoder = TextEncoder
  globalThis.TextDecoder = TextDecoder
}
