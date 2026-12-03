import { sha256 } from '../../upstream/src/shared/hashing/sha256'
import { MOBILE_WEB_BUNDLE_CHUNK_METHOD, MOBILE_WEB_BUNDLE_RANGE_METHOD } from '../../upstream/src/shared/mobile-web-bundle/bundle-rpc-contract'
import { MobileWebBundleChunkReplySchema, MobileWebBundleRangeReplySchema, type MobileWebBundleManifestReply } from '../../upstream/mobile/src/transport/web-bundle/mobile-web-bundle-reply-schemas'
import { assertWindowDescribesAsset, assertWindowFillsItsSlot, windowSlotBytes } from '../../upstream/mobile/src/transport/web-bundle/mobile-web-bundle-window-checks'
import { decodeMobileWebBundleRange } from '../../upstream/mobile/src/transport/web-bundle/mobile-web-bundle-range-decode'
import { decodeCanonicalBase64Bytes } from '../../upstream/mobile/src/transport/encryption/base64-byte-codec'

type Asset = { path:string; contentType:string; bytes:Uint8Array }
export type VerifiedDocument = {buildId:string; assets:Asset[]}
export const hex = (bytes:Uint8Array) => Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('')
const mime = /^[a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*(?:; charset=[a-z0-9-]+)?$/
// Only a complete, verified generation escapes. No partial cache, filesystem paths or RPC object in the result.
export async function downloadDocument(opened:MobileWebBundleManifestReply, read:(method:string,params:unknown)=>Promise<unknown>, check:()=>void):Promise<VerifiedDocument> {
  const {manifest,rangeBytes,chunkBytes}=opened, grid=rangeBytes??chunkBytes, paths=new Set<string>()
  let total=0
  for(const asset of manifest.assets){
    const key=asset.path.toLowerCase()
    if(paths.has(key)||key==='manifest.json'||asset.contentType.length>128||!mime.test(asset.contentType)||/[\r\n]/.test(asset.contentType)) throw Error('asset-directory-invalid')
    paths.add(key);total+=asset.byteLength
  }
  // Unlike the Expo shell this host does not grant hostCatalogs. Keep the bundle's own language chunks locally available.
  const wanted=manifest.assets
  if(manifest.entrypoint!=='index.html'||total!==manifest.totalBytes||!wanted.some(v=>v.path==='index.html'&&v.contentType.split(';')[0]==='text/html'&&v.byteLength>0)) throw Error('document-entry-invalid')
  // A newer desktop may advertise a smaller grid. Bound even a validly shaped but unusable one before any allocation.
  if(wanted.reduce((n,a)=>n+Math.max(1,Math.ceil(a.byteLength/grid)),0)>16384) throw Error('bundle-grid-too-small')
  const verified:Asset[]=[]
  for(const asset of wanted){
    check();const whole=new Uint8Array(asset.byteLength)
    for(let offset=0;offset<asset.byteLength||offset===0;offset+=grid){
      check();const raw=await read(rangeBytes===undefined?MOBILE_WEB_BUNDLE_CHUNK_METHOD:MOBILE_WEB_BUNDLE_RANGE_METHOD,{buildId:manifest.buildId,path:asset.path,offset});check()
      const reply=rangeBytes===undefined?MobileWebBundleChunkReplySchema.parse(raw):MobileWebBundleRangeReplySchema.parse(raw)
      assertWindowDescribesAsset(reply,asset,manifest.buildId,offset)
      const bytes=decodeCanonicalBase64Bytes(reply.dataBase64);if(!bytes)throw Error('bundle-base64-invalid')
      const window=rangeBytes===undefined?bytes:decodeMobileWebBundleRange({path:asset.path,offset,encoding:String(reply.encoding)},bytes,windowSlotBytes(asset,offset,grid))
      assertWindowFillsItsSlot(asset,offset,window.byteLength,reply.eof,grid);whole.set(window,offset)
    }
    const digest=globalThis.crypto?.subtle?new Uint8Array(await crypto.subtle.digest('SHA-256',whole)):sha256(whole)
    check();if(hex(digest)!==asset.sha256)throw Error('asset-checksum-mismatch')
    verified.push({path:asset.path,contentType:asset.contentType,bytes:whole})
  }
  // Do not send loose, unrecognised envelope fields across the document boundary.
  const {schemaVersion,buildId,entrypoint,totalBytes,pageVersion,runtimeProtocolVersion,minCompatibleRuntimeProtocolVersion,desktopVersion}=manifest
  const metadata={schemaVersion,buildId,entrypoint,totalBytes,pageVersion,runtimeProtocolVersion,minCompatibleRuntimeProtocolVersion,desktopVersion:typeof desktopVersion==='string'?desktopVersion:undefined,
    assets:manifest.assets.map(({path,byteLength,sha256,contentType,kind,brotliByteLength})=>({path,byteLength,sha256,contentType,kind,brotliByteLength})),
    routes:manifest.routes?.map(({pathname,grants,optionalGrants,canOwnHostArea,canOwnHostAreaAcrossLayouts})=>({pathname,grants,optionalGrants,canOwnHostArea,canOwnHostAreaAcrossLayouts}))}
  verified.push({path:'manifest.json',contentType:'application/json',bytes:new TextEncoder().encode(JSON.stringify(metadata))})
  check();return {buildId,assets:verified}
}
