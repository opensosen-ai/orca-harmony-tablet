import { webview } from '@kit.ArkWeb';
import { DocumentStage, parkedReply } from './DocumentStage';

// At this stage the only permitted exchange is ready -> parked. No RPC, write, credentials or grants.
const START_SCRIPT = `(function(){
  if(window!==window.top)return;
  const deny=function(){throw new TypeError('Network disabled')};
  for(const name of ['WebSocket','RTCPeerConnection','webkitRTCPeerConnection','WebTransport','Worker','SharedWorker']){
    Object.defineProperty(globalThis,name,{value:deny,configurable:false,writable:false});
  }
  Object.defineProperty(navigator,'serviceWorker',{value:undefined,configurable:false,writable:false});
  let port=null; const channel={onmessage:null,postMessage(s){if(port&&typeof s==='string'&&s.length<=8192)port.postMessage(s)}};
  Object.defineProperty(globalThis,'orcaBridge',{value:channel,configurable:false,writable:false});
  window.addEventListener('message',e=>{if(port||!e.isTrusted||e.data!=='orca-document-port-v1'||e.ports.length!==1)return;
    port=e.ports[0];port.onmessage=m=>{if(typeof m.data==='string'&&channel.onmessage)channel.onmessage({data:m.data})};port.start();});
})();`;
const CSP="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; media-src blob:; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
@Component
export struct SessionDocument {
  docId:string=''; stage:DocumentStage;
  private controller:webview.WebviewController=new webview.WebviewController();
  private port:webview.WebMessagePort|null=null;
  private servedRoot:boolean=false;
  private committed:boolean=false;
  private dead:boolean=false;
  private drop():void{this.dead=true;this.committed=false;if(this.port){try{this.port.close()}catch{}this.port=null}}
  private fail():void{this.drop();this.stage.status(this.docId,'failed')}
  aboutToDisappear():void{this.drop()}
  private response(req:WebResourceRequest):WebResourceResponse {
    const asset=this.dead||req.isRedirect()?undefined:this.stage.lookup(this.docId,req.getRequestUrl(),req.getRequestMethod(),req.isMainFrame(),req.getRequestHeader().some((h:Header)=>h.headerKey.toLowerCase()==='range'));
    const ok=asset!==undefined&&(!req.isMainFrame()||!this.servedRoot);
    if(req.isMainFrame()){if(ok)this.servedRoot=true;else this.fail()}
    const res=new WebResourceResponse();
    res.setResponseCode(ok?200:403);res.setReasonMessage(ok?'OK':'Forbidden');
    const parts=ok&&asset?asset.type.split('; charset='):['text/plain','utf-8'];
    res.setResponseMimeType(parts[0]);if(parts.length>1)res.setResponseEncoding(parts[1]);
    res.setResponseHeader([{headerKey:'Content-Security-Policy',headerValue:CSP},{headerKey:'Cache-Control',headerValue:'no-store'},{headerKey:'Referrer-Policy',headerValue:'no-referrer'},{headerKey:'X-Content-Type-Options',headerValue:'nosniff'},{headerKey:'Permissions-Policy',headerValue:'camera=(), microphone=(), geolocation=(), display-capture=()'}]);
    if(ok&&asset){res.setResponseData(asset.bytes.buffer as ArrayBuffer)}else{res.setResponseData('')}
    return res;
  }
  private commit(details:LoadCommittedDetails):void {
    if(!details.isMainFrame||details.isSameDocument)return;
    const origin=this.stage.origin(this.docId);
    if(this.dead||this.committed||!this.servedRoot||details.url!==origin+'/'||this.stage.state(this.docId)!=='loading'){this.fail();return}
    this.committed=true;
    try {
      const ports=this.controller.createWebMessagePorts();this.port=ports[0];
      ports[0].onMessageEvent((data:webview.WebMessage)=>{
        if(this.dead||!this.committed||this.stage.state(this.docId)!=='loading'||typeof data!=='string'||data.length>8192)return;
        try{const reply=parkedReply(data);if(reply===null)return;
          ports[0].postMessageEvent(reply);this.stage.status(this.docId,'ready');
        }catch{this.fail()}
      });
      this.controller.postMessage('orca-document-port-v1',[ports[1]],origin);
    }catch{this.fail()}
  }
  build(){
    Web({src:this.stage.origin(this.docId)+'/',controller:this.controller,incognitoMode:true})
      .javaScriptAccess(true).fileAccess(false).domStorageAccess(false).databaseAccess(false).geolocationAccess(false)
      .blockNetwork(true).multiWindowAccess(false).mixedMode(MixedMode.None).cacheMode(CacheMode.None)
      .javaScriptOnDocumentStart([{script:START_SCRIPT,scriptRules:[this.stage.origin(this.docId)]}])
      .onInterceptRequest((event)=>this.response(event.request))
      .onOverrideUrlLoading((req)=>this.dead||this.servedRoot||!req.isMainFrame()||req.isRedirect()||req.getRequestMethod()!=='GET'||req.getRequestUrl()!==this.stage.origin(this.docId)+'/')
      .onNavigationEntryCommitted((details)=>this.commit(details))
      .onPermissionRequest((event)=>event.request.deny()).onScreenCaptureRequest((event)=>event.handler.deny())
      .onShowFileSelector(()=>true).onRenderExited(()=>this.fail())
      .width('100%').height('100%').enabled(false)
  }
}
