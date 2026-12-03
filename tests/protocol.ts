import test from 'node:test'
import assert from 'node:assert/strict'
import nacl from 'tweetnacl'
import {Link,readOffer} from '../client/link'
import {encodeMobileE2EEV2Transcript,validateMobileE2EEV2Handshake} from '../upstream/src/shared/remote-runtime/e2ee/mobile-e2ee-v2-contract'
import {derivePairedE2EEV2KeySchedule as derive} from '../upstream/src/shared/remote-runtime/e2ee/paired-e2ee-v2-key-schedule'
import {openMobileE2EEV2Frame as open,sealMobileE2EEV2Frame as seal} from '../upstream/src/shared/remote-runtime/e2ee/mobile-e2ee-v2-framing'
import {createMobileE2EEV2Fixture,MOBILE_E2EE_V2_VECTOR as vector} from '../upstream/src/shared/remote-runtime/e2ee/mobile-e2ee-v2-fixtures'
import {makePeer} from './direct-peer'
import {startPreProfilePairing,getHost,endSession} from '../client/platform/direct-session'
import {parseHostRoute,workspaceHref} from '../client/platform/workspace-route'
import {inspectWorkspaceRoute} from '../client/platform/direct-session'
import path from 'node:path'
import {DocumentStage,parkedReply} from '../entry/src/main/ets/pages/DocumentStage'
import {createShellPageClient,bootstrapShellPage} from '../upstream/mobile/src/mobile-web-shell/bridge/page-lifecycle/page-bootstrap'
import {createPageReadyFrame} from '../upstream/mobile/src/mobile-web-shell/bridge/client-state/bridge-client-init-handshake'
import {computeMobileWebBundleId} from '../upstream/src/shared/mobile-web-bundle/manifest-contract'
import {openIsolatedDocument} from '../client/platform/session-document'
import {downloadDocument} from '../client/platform/session-assets'
import {MobileWebBundleManifestReplySchema} from '../upstream/mobile/src/transport/web-bundle/mobile-web-bundle-reply-schemas'
const kp=nacl.box.keyPair(),b64=(v:Uint8Array)=>Buffer.from(v).toString('base64'),key=b64(kp.publicKey)
const offer={v:2,endpoint:'ws://192.168.1.2:6768',publicKeyB64:key,deviceToken:'test-only-token',scope:'mobile'}
const code=(p:object)=>Buffer.from(JSON.stringify(p)).toString('base64url')
test('upstream mobile deep link and raw pairing code',()=>{assert.equal(readOffer('orca://pair?code='+code(offer)).publicKeyB64,key);assert.equal(readOffer(code(offer)).label,'192.168.1.2:6768')})
test('reject unsuitable pairing input',()=>{for(const o of [{...offer,v:1},{...offer,scope:'runtime'},{...offer,endpoint:'https://example.org'},{...offer,publicKeyB64:'AA=='}])assert.throws(()=>readOffer(code(o)))})
test('upstream v2 key schedule matches published fixture',()=>{const f=createMobileE2EEV2Fixture(),h=validateMobileE2EEV2Handshake(f.hello,f.ready)!;assert.ok(h);const s=derive({...h,sharedSecret:f.sharedSecret,transcript:encodeMobileE2EEV2Transcript(h)});assert.equal(Buffer.from(s.sessionId).toString('hex'),vector.sessionIdHex);assert.equal(Buffer.from(s.transcriptHash).toString('hex'),vector.transcriptHashHex)})
// An in-memory peer, not an Orca desktop installation. Exercises the real client channel without listening on any port.
let wrongKey=false,oldHost=false
class MockSocket {OPEN=1;readyState=1;bufferedAmount=0;onopen:any;onmessage:any;onclose:any;onerror:any;keys:any;tx=0n;rx=0n;constructor(){queueMicrotask(()=>this.onopen?.())}close(){this.readyState=3}reply(s:string){queueMicrotask(()=>this.onmessage?.({data:s}))}send(frame:string){if(!this.keys){const hello=JSON.parse(frame);assert.equal(hello.v,2);assert.ok(!frame.includes(offer.deviceToken));const ready={type:'e2ee_ready',v:2,desktopPublicKeyB64:wrongKey?b64(nacl.box.keyPair().publicKey):key,clientNonceB64:hello.clientNonceB64,desktopNonceB64:b64(nacl.randomBytes(32)),selection:{framing:2,payloadKinds:['text','binary']},context:hello.context};const h=validateMobileE2EEV2Handshake(hello,ready)!;this.keys=derive({...h,transcript:encodeMobileE2EEV2Transcript(h),sharedSecret:nacl.box.before(h.clientPublicKey,kp.secretKey)});this.reply(JSON.stringify(ready));return}const plain=open({frame:Buffer.from(frame,'base64'),direction:'mobile-to-desktop',key:this.keys.mobileToDesktopKey,sessionId:this.keys.sessionId,payloadKind:'text',expectedCounter:this.rx++});assert.ok(plain);const m=JSON.parse(new TextDecoder().decode(plain));assert.equal(m.deviceToken,offer.deviceToken);const answer=m.type==='e2ee_auth'?{type:'e2ee_authenticated',v:2,transcriptHashB64:b64(this.keys.transcriptHash)}:{id:m.id,ok:true,result:m.method==='status.get'?{protocolVersion:oldHost?0:3,minCompatibleMobileVersion:1}:m.method==='worktree.ps'?{worktrees:[{worktreeId:'w1'}]}:m.method==='terminal.list'?{terminals:[{handle:'t1'}]}:{terminal:{tail:['fixture text']}}};this.reply(b64(seal({payload:new TextEncoder().encode(JSON.stringify(answer)),direction:'desktop-to-mobile',payloadKind:'text',key:this.keys.desktopToMobileKey,sessionId:this.keys.sessionId,counter:this.tx++})))} }
async function withPeer(run:(l:Link)=>Promise<void>){const orig=globalThis.WebSocket;globalThis.WebSocket=MockSocket as any;const l=new Link();try{await run(l)}finally{l.close();wrongKey=oldHost=false;globalThis.WebSocket=orig}}
test('paired read chain and write refusal',()=>withPeer(async l=>{await l.open(readOffer(code(offer)),()=>{});assert.equal((await l.read('worktree.ps')).worktrees[0].worktreeId,'w1');assert.equal((await l.read('terminal.list')).terminals[0].handle,'t1');assert.equal((await l.read('terminal.read')).terminal.tail[0],'fixture text');await assert.rejects(l.read('terminal.send'));l.close();await assert.rejects(l.read('terminal.read'))}))
test('reject mismatched pinned host key',()=>withPeer(async l=>{wrongKey=true;await assert.rejects(l.open(readOffer(code(offer)),()=>{}))}))
test('reject incompatible host',()=>withPeer(async l=>{oldHost=true;await assert.rejects(l.open(readOffer(code(offer)),()=>{}),/不兼容/)}))
for(const mode of ['normal','wrong-key','bad-catalog','rejected','cancel','timeout','runtime'])test('direct session: '+mode,async()=>{
 const peer=makePeer(),original=globalThis.WebSocket;globalThis.WebSocket=peer.Socket as any;peer.state.mode=['timeout','cancel'].includes(mode)?'silent':mode
 try{const attempt=startPreProfilePairing({offer:{...peer.offer,scope:mode==='runtime'?'runtime':'mobile'},timeoutMs:mode==='timeout'?15:5000});if(mode==='cancel')attempt.dispose()
 if(mode==='normal'){const {hostId}=await attempt.result;attempt.dispose();assert.equal(getHost()?.id,hostId);assert.equal(getHost()?.rows[0].displayName,'Fixture workspace 1');assert.ok(!JSON.stringify(getHost()).includes(peer.offer.deviceToken));endSession()}
 else{if(mode==='rejected')await assert.rejects(attempt.result,/desktop rejected the pairing code/);else await assert.rejects(attempt.result);assert.equal(attempt.timedOut,mode==='timeout');if(mode==='wrong-key'||mode==='runtime')assert.deepEqual(peer.state.methods,[])}
 assert.equal(getHost(),null);assert.equal(peer.state.closed,peer.state.connections)
 }finally{endSession();globalThis.WebSocket=original}
})
test('direct route is canonical, catalog-bound, and cannot redirect a relay row to the PC',()=>{
 const h='host-'+'f'.repeat(32),root='/h/'+h,row={worktreeId:'C:/中文/a?b#c',repo:'repo',displayName:'A & B'}
 const url=workspaceHref(h,[row],row,'pane/a?')!;assert.ok(url);assert.deepEqual(parseHostRoute(url),{hostId:h,worktreeId:row.worktreeId,params:{name:'A & B',paneKey:'pane/a?'}})
 for(const bad of ['..','%2E%2E','%','x?executionHost=runtime%3Aremote','x?name=one&name=two','x/y','x?hostId=z','x?paneKey=%zz','x?q=2','x'.repeat(1025)]) assert.equal(parseHostRoute(root+'/session/'+bad),null,bad)
 for(const bad of [{...row,hostId:'runtime:other'},{...row,hostId:'unknown'}]) assert.equal(workspaceHref(h,[row,bad],bad),null)
 assert.equal(workspaceHref(h,[row,row],row),null);assert.equal(workspaceHref(h,[],row),null)
})
for(const mode of ['normal','no-bundle','bad-manifest','no-session-route','incompatible'])test('workspace preflight: '+mode,async()=>{
 const peer=makePeer(),original=globalThis.WebSocket;globalThis.WebSocket=peer.Socket as any;peer.state.mode=mode
 try{const {hostId}=await startPreProfilePairing({offer:peer.offer,timeoutMs:5000}).result
 await assert.rejects(inspectWorkspaceRoute('other','fixture:1'));await assert.rejects(inspectWorkspaceRoute(hostId,'not-in-catalog'));assert.equal(peer.state.methods.length,2)
 const checking=inspectWorkspaceRoute(hostId,'fixture:1');if(mode==='bad-manifest')await assert.rejects(checking);else assert.equal(await checking,mode==='normal'?'no-native-view':mode)
 assert.equal(peer.state.methods.filter(m=>m==='mobileWeb.bundle.manifest').length,mode==='no-bundle'?0:1)
 }finally{endSession();globalThis.WebSocket=original}
})
for(const mode of ['gzip','changed-build','wrong-offset','short','corrupt'])test('document windows: '+mode,async()=>{
 const peer=makePeer(),original=globalThis.WebSocket;globalThis.WebSocket=peer.Socket as any;peer.state.mode=mode
 try{const {hostId}=await startPreProfilePairing({offer:peer.offer,timeoutMs:5000}).result
 const p=inspectWorkspaceRoute(hostId,'fixture:1');if(mode==='gzip'){assert.equal(await p,'no-native-view');assert.equal(peer.state.methods.filter(m=>m==='mobileWeb.bundle.range').length,5)}
 else{await assert.rejects(p,mode==='changed-build'?/changed mid-fetch/:mode==='wrong-offset'?/window answered/:mode==='short'?/ended at/:/checksum-mismatch/);assert.equal(peer.state.methods.at(-1),'mobileWeb.bundle.chunk')}
 }finally{endSession();globalThis.WebSocket=original}
})
for(const change of ['back','switch','disconnect'])test('retire an in-flight read on '+change,async()=>{
 let held!:()=>void;const reading=new Promise<void>(r=>held=r),peer=makePeer(held),original=globalThis.WebSocket;globalThis.WebSocket=peer.Socket as any;peer.state.mode='hold'
 try{const {hostId}=await startPreProfilePairing({offer:peer.offer,timeoutMs:5000}).result,controller=new AbortController()
 const first=assert.rejects(inspectWorkspaceRoute(hostId,'fixture:1',controller.signal));await reading
 if(change==='back')controller.abort();else if(change==='disconnect')endSession();else{peer.state.mode='normal';assert.equal(await inspectWorkspaceRoute(hostId,'two/中文?#'),'no-native-view')}
 await first;assert.equal(peer.state.connections,1);assert.equal(peer.state.closed,change==='disconnect'?1:0)
 }finally{endSession();globalThis.WebSocket=original}
})
test('directory aliases, reserved manifest and invalid document rejected before byte reads',async()=>{
 const h='0'.repeat(64),index={path:'index.html',byteLength:1,contentType:'text/html',sha256:h}
 for(const assets of [[index,{...index,path:'INDEX.html'}],[index,{...index,path:'Manifest.Json'}],[{...index,contentType:'text/plain'}],[index,{...index,path:'one.js',contentType:'text/javascript\r\n'}]]){
 const opened=MobileWebBundleManifestReplySchema.parse({chunkBytes:16,manifest:{buildId:computeMobileWebBundleId(assets),entrypoint:'index.html',schemaVersion:1,totalBytes:assets.length,runtimeProtocolVersion:3,minCompatibleRuntimeProtocolVersion:1,assets}})
 let reads=0;await assert.rejects(downloadDocument(opened,async()=>{reads++;return null},()=>{}));assert.equal(reads,0)
 }
})
test('native staging publishes atomically and serves only the active document origin',()=>{
 const id='1'.repeat(32),later='2'.repeat(32),events:string[]=[],s=new DocumentStage(v=>Buffer.from(v,'base64'),v=>events.push(v)),root=s.origin(id)+'/'
 assert.ok(s.begin(id,3));assert.ok(s.asset(id,'index.html','text/html',1));assert.ok(s.asset(id,'manifest.json','application/json',2));assert.ok(s.asset(id,'app.js','text/javascript',1))
 assert.ok(!s.mount(id));assert.equal(s.lookup(id,root,'GET',true,false),undefined);assert.ok(!s.append(id,'index.html',1,'YQ=='))
 assert.ok(s.append(id,'index.html',0,'YQ=='));assert.ok(s.append(id,'manifest.json',0,'e30='));assert.ok(s.append(id,'app.js',0,'Yg=='));assert.ok(s.mount(id));assert.deepEqual(events,[id]);assert.deepEqual([...s.lookup(id,root,'GET',true,false)!.bytes],[97]);assert.ok(s.lookup(id,root+'app.js','GET',false,false));assert.ok(s.lookup(id,root+'manifest.json','GET',false,false))
 for(const [url,main] of [[root+'index.html',false],[root,false],[root+'app.js',true],[root+'../app.js',false],[root+'app.js?q',false],[s.origin(later)+'/app.js',false],['file:///data/app.js',false]] as const)assert.equal(s.lookup(id,url,'GET',main,false),undefined)
 assert.equal(s.lookup(id,root,'POST',true,false),undefined);assert.equal(s.lookup(id,root,'GET',true,true),undefined);s.discard(id);assert.ok(s.begin(later,2));s.discard(id);assert.equal(s.state(later),'staging');assert.equal(s.lookup(id,root,'GET',true,false),undefined)
})
test('original page ready frame parks the document without granting an operation',()=>{
 assert.deepEqual(JSON.parse(parkedReply(JSON.stringify(createPageReadyFrame()))!),{v:1,type:'parked'})
 for(const v of ['{}','null','x','{"v":2,"type":"ready"}','{"v":1,"type":"request","method":"agentSession.send"}','a'.repeat(8193)])assert.equal(parkedReply(v),null)
})
test('unmodified mobile page bootstrap reads parked on a message channel and does not mount a session',async()=>{
 const scope=globalThis as any,transit=new MessageChannel(),frames:string[]=[];let resolve!:()=>void
 const delivered=new Promise<void>(r=>resolve=r);let mounted=false,navigated=false
 const shim={onmessage:null as null|((e:{data:string})=>void),postMessage:(s:string)=>transit.port1.postMessage(s)};scope.orcaBridge=shim
 transit.port2.onmessage=e=>{const response=parkedReply(e.data);frames.push(JSON.parse(e.data).type);if(response!==null)transit.port2.postMessage(response)}
 transit.port1.onmessage=e=>{shim.onmessage?.({data:e.data});resolve()}
 const client=createShellPageClient()!
 try{bootstrapShellPage({target:{dataset:{}},client,replaceUrl:()=>{navigated=true},mount:()=>{mounted=true},refuseUnroutedShell:()=>assert.fail('no init was sent')});await delivered;assert.equal(frames[0],'ready');assert.equal(client.getShellSession(),null);assert.equal(mounted,false);assert.equal(navigated,false)}finally{client.close();delete scope.orcaBridge;transit.port1.close();transit.port2.close()}
})
test('verified generation transferred in bounded chunks then retired after simulated native readiness',async()=>{
 const bytes=new Uint8Array(100001).fill(42),events:string[]=[],control=new AbortController();let id=''
 const stage=new DocumentStage(v=>{assert.ok(v.length<=65536);return Buffer.from(v,'base64')},v=>{events.push(v);if(!v)return;id=v;assert.deepEqual(stage.lookup(v,stage.origin(v)+'/','GET',true,false)?.bytes,bytes);stage.status(v,'ready')})
 const global=globalThis as any;global.orcaDocumentStage=stage
 try{assert.equal(await openIsolatedDocument({buildId:'a'.repeat(64),assets:[{path:'index.html',contentType:'text/html',bytes},{path:'manifest.json',contentType:'application/json',bytes:Buffer.from('{}')}]},control.signal,()=>{}),'bridge-awaiting-init');assert.deepEqual(events,[id,'']);assert.equal(stage.state(id),'absent')}finally{delete global.orcaDocumentStage}
})
test('packaged app routes two workspace rows over one connection; offline build refuses the same offer',async()=>{await require(path.join(process.env.ORCA_TABLET_ROOT!,'tests/app-ui.cjs'))(makePeer())})
