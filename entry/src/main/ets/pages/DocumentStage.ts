// Trusted-view staging port. Nothing is published until the verified manifest and all bytes have landed.
interface ReadyFrame {v:number;type:string}
// Installed by the committed main frame's private port only. No dispatch of page-provided method names.
export function parkedReply(raw:string):string|null {
  if(typeof raw!=='string'||raw.length>8192)return null
  try{const frame=JSON.parse(raw) as ReadyFrame;return frame!==null&&frame.v===1&&frame.type==='ready'?'{"v":1,"type":"parked"}':null}catch{return null}
}
export class StageFile {
  path:string; type:string; bytes:Uint8Array; written:number=0
  constructor(path:string,type:string,length:number){this.path=path;this.type=type;this.bytes=new Uint8Array(length)}
}
export class DocumentStage {
  private id:string=''; private count:number=0;private size:number=0;private phase:string='absent'
  private files:Map<string,StageFile>=new Map<string,StageFile>()
  private decode:(text:string)=>Uint8Array
  private changed:(id:string)=>void
  constructor(decode:(text:string)=>Uint8Array,changed:(id:string)=>void){this.decode=decode;this.changed=changed}
  begin(id:string,count:number):boolean {
    if(this.id!==''||id.length!==32|| !/^[a-f0-9]+$/.test(id)||!Number.isInteger(count)||count<2||count>257)return false
    this.id=id;this.count=count;this.phase='staging';return true
  }
  asset(id:string,path:string,type:string,length:number):boolean {
    if(this.id!==id||this.phase!=='staging'||this.files.size>=this.count||this.files.has(path)||path.length>255||!Number.isInteger(length)||length<0||length>10485760||length+this.size>34603008)return false
    if(!/^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/.test(path)||/[\r\n]/.test(path)||path.split('/').some((s:string)=>s==='.'||s==='..'))return false
    if(type.length>128||/[\r\n]/.test(type)||!/^[-a-z0-9.+]+\/[-a-z0-9.+]+(?:; charset=[a-z0-9-]+)?$/.test(type))return false
    if(path==='index.html'&&(length===0||type.split(';')[0]!=='text/html'))return false
    if(path==='manifest.json'&&(length===0||length>1048576||type!=='application/json'))return false
    this.files.set(path,new StageFile(path,type,length));this.size+=length;return true
  }
  append(id:string,path:string,offset:number,base64:string):boolean {
    const a=this.files.get(path)
    if(this.id!==id||this.phase!=='staging'||!a||a.written!==offset||base64.length===0||base64.length>65536)return false
    try {const bytes=this.decode(base64);if(!bytes.length||offset+bytes.length>a.bytes.length)return false;a.bytes.set(bytes,offset);a.written+=bytes.length;return true}catch{return false}
  }
  mount(id:string):boolean {
    if(this.id!==id||this.phase!=='staging'||this.files.size!==this.count||!this.files.has('index.html')||!this.files.has('manifest.json'))return false
    for(const a of this.files.values()){if(a.written!==a.bytes.length)return false}
    this.phase='loading';this.changed(id);return true
  }
  state(id:string):string{return this.id===id?this.phase:'absent'}
  // These methods are NOT exported to either Web view.
  status(id:string,phase:string):void{if(this.id===id&&this.phase==='loading')this.phase=phase}
  origin(id:string):string{return 'https://'+id+'.orca-mobile-web.invalid'}
  lookup(id:string,url:string,method:string,main:boolean,range:boolean):StageFile|undefined {
    if(id!==this.id||this.phase!=='loading'||method!=='GET'||range)return undefined
    const prefix=this.origin(id)+'/'
    if(!url.startsWith(prefix)||url.length>prefix.length+255)return undefined
    const path=url.slice(prefix.length)
    if(main)return path===''?this.files.get('index.html'):undefined
    if(path===''||path==='index.html')return undefined
    const asset=this.files.get(path);if(asset?.type.split(';')[0]==='text/html')return undefined
    return asset
  }
  discard(id:string):void{if(this.id!==id||this.id==='')return;this.files.clear();this.size=0;this.count=0;this.id='';this.phase='absent';this.changed('')}
  reset():void{this.discard(this.id)}
}
