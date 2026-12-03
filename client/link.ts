import { parsePairingCode } from '../upstream/mobile/src/pairing/pairing'
import { MobileE2EEV2ClientSession } from '../upstream/mobile/src/transport/encryption/mobile-e2ee-v2-client-session'
import { MobileE2EEV2PhysicalChannel, MobileE2EEAuthenticationError } from '../upstream/mobile/src/transport/encryption/mobile-e2ee-v2-physical-channel'
import { websocketPayloadToUint8 } from '../upstream/mobile/src/transport/encryption/websocket-payload-bytes'
import { evaluateCompat } from '../upstream/mobile/src/transport/connection/protocol-compat'

export function readOffer(input: string) {
  return directOffer(parsePairingCode(input))
}
export function directOffer(p:ReturnType<typeof parsePairingCode>) {
  if (!p || p.scope === 'runtime') throw Error('请使用 Orca 桌面端的移动配对码。')
  const u = new URL(p.endpoint)
  if (!['ws:', 'wss:'].includes(u.protocol) || u.username || u.password || u.search || u.hash || !u.hostname || atob(p.publicKeyB64).length !== 32) throw Error('直连地址或主机公钥无效。')
  return { endpoint:u.href, deviceToken:p.deviceToken, publicKeyB64:p.publicKeyB64, label:u.host }
}
export class PairingCodeRejectedError extends Error {constructor(){super('desktop rejected the pairing code')}}
const allowed = new Set(['status.get','worktree.ps','terminal.list','terminal.read','mobileWeb.bundle.manifest','mobileWeb.bundle.chunk','mobileWeb.bundle.range'])
export class Link {
  private socket?: WebSocket
  private channel?: MobileE2EEV2PhysicalChannel
  private pending = new Map<string,{ resolve:(x:any)=>void, reject:(e:Error)=>void, timer: ReturnType<typeof setTimeout> }>()
  private counter=0
  private token=''
  private onClosed?:()=>void
  private stopOpening?:()=>void
  private active=false
  async open(p:ReturnType<typeof readOffer>, onClosed:()=>void) {
    this.close(); this.token=p.deviceToken
    const session=MobileE2EEV2ClientSession.create({desktopPublicKeyB64:p.publicKeyB64,transport:'direct'})
    const s=new WebSocket(p.endpoint); this.socket=s; s.binaryType='arraybuffer'
    await new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(()=>this.close(),10000)
      this.stopOpening=()=>{clearTimeout(timer); reject(Error('连接未建立：请检查同一局域网、配对码及桌面端的 v2 支持。'))}
      const channel=new MobileE2EEV2PhysicalChannel({session,socket:s,deviceToken:p.deviceToken,decodeBinary:websocketPayloadToUint8,
        onAuthenticated:()=>{clearTimeout(timer);this.stopOpening=undefined;this.active=true;this.onClosed=onClosed;resolve()},
        onText:text=>{const r=JSON.parse(text);const cb=this.pending.get(r.id);if(!cb)return; this.pending.delete(r.id);clearTimeout(cb.timer);if(r.ok!==true || !r.result || r.result.ok===false)cb.reject(Error('桌面端拒绝了这次读取。'));else cb.resolve(r.result)},
        onBinary:()=>{},onError:error=>{if(this.socket!==s)return;if(error instanceof MobileE2EEAuthenticationError)reject(new PairingCodeRejectedError());this.close()}})
      this.channel=channel
      s.onopen=()=>{if(this.socket===s) channel.start()}; s.onmessage=e=>{if(this.socket!==s)return;if((typeof e.data==='string'?e.data.length:e.data.byteLength)>8388608){this.close();return} void channel.handleMessage(e.data).catch(()=>{if(this.socket===s)this.close()})}; s.onerror=s.onclose=()=>{if(this.socket===s)this.close()}
    })
    try {const r=await this.read('status.get');if(!Number.isSafeInteger(r.protocolVersion)||r.protocolVersion<0||(r.minCompatibleMobileVersion!==undefined&&(!Number.isSafeInteger(r.minCompatibleMobileVersion)||r.minCompatibleMobileVersion<0)))throw Error('桌面端返回了无效的协议版本。');const verdict=evaluateCompat({desktopProtocolVersion:r.protocolVersion,desktopMinCompatibleMobileVersion:r.minCompatibleMobileVersion});if(verdict.kind!=='ok') throw Error('桌面端与平板端的协议版本不兼容。');return {machineName:typeof r.machineName==='string'?r.machineName.trim().slice(0,128):'',protocolVersion:r.protocolVersion as number,minCompatibleMobileVersion:r.minCompatibleMobileVersion as number|undefined,capabilities:(Array.isArray(r.capabilities)&&r.capabilities.every((v:unknown)=>typeof v==='string')?r.capabilities:[]) as string[]}}catch(e){this.close();throw e}
  }
  read(method:string,params?:unknown,signal?:AbortSignal):Promise<any>{
    if(signal?.aborted)return Promise.reject(Error('读取已取消。'))
    if(!allowed.has(method)||!this.active||!this.channel)return Promise.reject(Error('只允许在已配对会话中读取。'))
    const id='tab-'+(++this.counter)
    return new Promise((resolve,reject)=>{
      const clean=()=>{clearTimeout(timer);this.pending.delete(id);signal?.removeEventListener('abort',abort)}
      const fail=(e:Error)=>{clean();reject(e)},abort=()=>fail(Error('读取已取消。'))
      const timer=setTimeout(()=>fail(Error('读取超时，请刷新重试。')),signal?30000:8000)
      this.pending.set(id,{resolve:v=>{clean();resolve(v)},reject:fail,timer});signal?.addEventListener('abort',abort,{once:true})
      try{if(!this.channel?.sendText(JSON.stringify({id,deviceToken:this.token,method,params})))throw Error()}catch{fail(Error('连接已断开。'))}
    })
  }
  close(){const s=this.socket,c=this.channel,notify=this.onClosed;this.socket=undefined;this.channel=undefined;this.onClosed=undefined;this.active=false;this.token='';this.stopOpening?.();this.stopOpening=undefined;c?.dispose();if(s){s.onclose=s.onopen=s.onmessage=s.onerror=null;try{s.close()}catch{}}for(const cb of this.pending.values()){clearTimeout(cb.timer);cb.reject(Error('连接已断开。'))}this.pending.clear();notify?.()}
}
