import { webview } from '@kit.ArkWeb';
import { util } from '@kit.ArkTS';
import { DocumentStage } from './DocumentStage';
import { SessionDocument } from './SessionDocument';

@Entry
@Component
struct Index {
  private controller:webview.WebviewController=new webview.WebviewController();
  @State private documentIds:string[]=[];
  private base64:util.Base64Helper=new util.Base64Helper();
  private stage:DocumentStage=new DocumentStage((s:string)=>this.base64.decodeSync(s),(id:string)=>{this.documentIds=id?[id]:[]});
  aboutToDisappear():void{this.stage.reset()}
  build(){
    Stack(){
      // Mount a fresh keyed view underneath the trusted UI. It is not exposed as an interactive
      // workspace until the original init and route grants can actually be satisfied.
      ForEach(this.documentIds,(id:string)=>{SessionDocument({docId:id,stage:this.stage})},(id:string)=>id)
      Web({src:$rawfile('orca/index.html'),controller:this.controller})
        .javaScriptAccess(true).domStorageAccess(true).fileAccess(false)
        .javaScriptProxy({object:this.stage,name:'orcaDocumentStage',methodList:['begin','asset','append','mount','state','discard'],controller:this.controller})
        // The rawfile is loaded by ArkUI. Never navigate this privileged view to desktop content.
        .onOverrideUrlLoading(()=>true)
        .onRenderExited(()=>this.stage.reset())
        .width('100%').height('100%')
    }.width('100%').height('100%')
  }
}
