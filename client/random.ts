// ArkWeb host replacement for expo-crypto; never fall back to Math.random.
export function getRandomBytes(length: number) { return globalThis.crypto.getRandomValues(new Uint8Array(length)) }
