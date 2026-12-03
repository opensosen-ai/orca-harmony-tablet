import assert from 'node:assert/strict'
import nacl from 'tweetnacl'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {encodeMobileE2EEV2Transcript,validateMobileE2EEV2Handshake} from '../upstream/src/shared/remote-runtime/e2ee/mobile-e2ee-v2-contract'
import {derivePairedE2EEV2KeySchedule as derive} from '../upstream/src/shared/remote-runtime/e2ee/paired-e2ee-v2-key-schedule'
import {openMobileE2EEV2Frame as open,sealMobileE2EEV2Frame as seal} from '../upstream/src/shared/remote-runtime/e2ee/mobile-e2ee-v2-framing'
import {computeMobileWebBundleId} from '../upstream/src/shared/mobile-web-bundle/manifest-contract'
import {MOBILE_WEB_BUNDLE_CAPABILITY} from '../upstream/src/shared/mobile-web-bundle/mobile-web-bundle-capability'
const b64=(bytes:Uint8Array)=>Buffer.from(bytes).toString('base64')
export function makePeer(onHold?:()=>void){
 const kp=nacl.box.keyPair(),offer={v:2 as const,scope:'mobile' as const,endpoint:'ws://fixture.invalid:6768',publicKeyB64:b64(kp.publicKey),deviceToken:'synthetic-direct-session-token'}
 const state={connections:0,closed:0,methods:[] as string[],mode:'normal',count:0}
 const files=new Map([['app.js',Buffer.from('/* fixture script */')],['index.html',Buffer.from('<!doctype html><script src="/app.js"></script>')]])
 const assets=Array.from(files,([path,bytes])=>({path,byteLength:bytes.length,contentType:path.endsWith('.html')?'text/html':'text/javascript',sha256:createHash('sha256').update(bytes).digest('hex')}))
 const buildId=computeMobileWebBundleId(assets), totalBytes=assets.reduce((s,a)=>s+a.byteLength,0)
 class Socket{
  OPEN=1;readyState=1;bufferedAmount=0;onopen?:()=>void;onmessage?:(e:any)=>void;onclose?:()=>void;keys?:ReturnType<typeof derive>;tx=0n;rx=0n
  constructor(url:string){assert.equal(new URL(url).hostname,'fixture.invalid');state.connections++;queueMicrotask(()=>this.onopen?.())}
  close(){if(this.readyState!==3)state.closed++;this.readyState=3}
  reply(s:string){queueMicrotask(()=>this.onmessage?.({data:s}))}
  send(frame:string){
   if(!this.keys){assert.ok(!frame.includes(offer.deviceToken));if(state.mode==='silent')return;const hello=JSON.parse(frame),ready={type:'e2ee_ready',v:2,desktopPublicKeyB64:state.mode==='wrong-key'?b64(nacl.box.keyPair().publicKey):offer.publicKeyB64,clientNonceB64:hello.clientNonceB64,desktopNonceB64:b64(nacl.randomBytes(32)),selection:{framing:2,payloadKinds:['text','binary']},context:hello.context};if(state.mode!=='wrong-key'){const h=validateMobileE2EEV2Handshake(hello,ready)!;assert.ok(h);this.keys=derive({...h,transcript:encodeMobileE2EEV2Transcript(h),sharedSecret:nacl.box.before(h.clientPublicKey,kp.secretKey)})}this.reply(JSON.stringify(ready));return}
   const payload=open({frame:Buffer.from(frame,'base64'),direction:'mobile-to-desktop',key:this.keys.mobileToDesktopKey,sessionId:this.keys.sessionId,payloadKind:'text',expectedCounter:this.rx++});assert.ok(payload);const m=JSON.parse(new TextDecoder().decode(payload));assert.equal(m.deviceToken,offer.deviceToken)
   let answer:object
   if(m.type==='e2ee_auth')answer=state.mode==='rejected'?{type:'e2ee_error'}:{type:'e2ee_authenticated',v:2,transcriptHashB64:b64(this.keys.transcriptHash)}
   else {
     state.methods.push(m.method);let result:object
     if(m.method==='status.get')result={protocolVersion:3,minCompatibleMobileVersion:1,machineName:'Test Desktop',capabilities:state.mode==='no-bundle'?[]:[MOBILE_WEB_BUNDLE_CAPABILITY]}
     else if(m.method==='mobileWeb.bundle.manifest') {
       assert.equal(m.params,null)
       result={chunkBytes:32,...(state.mode==='gzip'?{rangeBytes:16}:{}),manifest:{assets,entrypoint:'index.html',totalBytes,buildId:state.mode==='bad-manifest'?'0'.repeat(64):buildId,schemaVersion:1,pageVersion:state.mode==='incompatible'?0:4,runtimeProtocolVersion:3,minCompatibleRuntimeProtocolVersion:1,routes:state.mode==='no-session-route'?[]:[{pathname:'/h/[hostId]/session/[worktreeId]',grants:['navigate','storage']}]}}
     } else if(m.method==='mobileWeb.bundle.chunk'||m.method==='mobileWeb.bundle.range'){
       const {path,offset}=m.params,range=m.method.endsWith('.range'),grid=range?16:32,asset=assets.find(a=>a.path===path)!
       assert.equal(m.params.buildId,buildId);assert.equal(offset%grid,0)
       const bytes=Buffer.from(files.get(path)!.subarray(offset,offset+grid));if(state.mode==='corrupt')bytes[0]^=1
       if(state.mode==='hold'){onHold?.();return}
       result={path,offset:offset+(state.mode==='wrong-offset'?1:0),assetByteLength:asset.byteLength,sha256:asset.sha256,buildId:state.mode==='changed-build'?'0'.repeat(64):buildId,eof:state.mode==='short'?true:offset+grid>=asset.byteLength,...(range?{encoding:'gzip'}:{}),dataBase64:b64(range?gzipSync(bytes):state.mode==='short'?bytes.subarray(1):bytes)}
     } else {
       assert.equal(m.method,'worktree.ps');assert.equal(m.params.limit,10000)
       const row={worktreeId:'fixture:1',repoId:'repo-1',repo:'Fixture repo',branch:'main',displayName:'Fixture workspace '+(++state.count),path:'/fixture',liveTerminalCount:2,hasAttachedPty:true,unread:false,isPinned:false,linkedPR:null}
       result=state.mode==='bad-catalog'?{unchanged:true}:{worktrees:[row,{...row,worktreeId:'two/中文?#',displayName:'Another workspace'}]}
     }
     answer={id:m.id,ok:true,result}
   }
   this.reply(b64(seal({payload:new TextEncoder().encode(JSON.stringify(answer)),direction:'desktop-to-mobile',payloadKind:'text',key:this.keys.desktopToMobileKey,sessionId:this.keys.sessionId,counter:this.tx++})))
  }
 }
 return {Socket,offer,state,code:Buffer.from(JSON.stringify(offer)).toString('base64url')}
}
