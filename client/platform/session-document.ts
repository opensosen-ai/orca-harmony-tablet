import {encodeBase64Bytes} from '../../upstream/mobile/src/transport/encryption/base64-byte-codec'
import {hex,type VerifiedDocument} from './session-assets'

// On the trusted local view only. The remote view receives a document-scoped WebMessagePort, never this interface.
interface DocumentStage {
  begin(id:string, count:number):boolean
  asset(id:string,path:string,type:string,length:number):boolean
  append(id:string,path:string,offset:number,base64:string):boolean
  mount(id:string):boolean
  state(id:string):string
  discard(id:string):void
}
export async function openIsolatedDocument(doc:VerifiedDocument, signal:AbortSignal, check:()=>void) {
  const stage=(globalThis as typeof globalThis & {orcaDocumentStage?:DocumentStage}).orcaDocumentStage
  if(!stage)return 'no-native-view' as const
  const id=hex(crypto.getRandomValues(new Uint8Array(16)))
  const discard=()=>stage.discard(id)
  signal.addEventListener('abort',discard,{once:true})
  const yieldToHost=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms))
  try {
    check();if(!stage.begin(id,doc.assets.length))throw Error('stage-busy')
    for(const a of doc.assets){
      check();if(!stage.asset(id,a.path,a.contentType,a.bytes.length))throw Error('stage-asset')
      for(let i=0;i<a.bytes.length;i+=49152){
        if(i%393216===0){await yieldToHost(0);check()}
        if(!stage.append(id,a.path,i,encodeBase64Bytes(a.bytes.subarray(i,i+49152))))throw Error('stage-bytes')
      }
    }
    check();if(!stage.mount(id))throw Error('stage-incomplete')
    const until=Date.now()+20000
    while(Date.now()<until){
      check();const state=stage.state(id)
      if(state==='ready')return 'bridge-awaiting-init' as const
      if(state!=='loading')throw Error('document-load-failed')
      await yieldToHost(100)
    }
    throw Error('page-ready-timeout')
  } finally {signal.removeEventListener('abort',discard);discard()}
}
