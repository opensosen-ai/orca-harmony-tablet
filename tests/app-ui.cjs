const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
module.exports=async function testAppUI(peer){
 const {Window}=await import(require('node:url').pathToFileURL(require.resolve('happy-dom')).href);
 for(const mode of ['app','leave-during-success','preview']){
  const file=mode!=='preview'?'entry/src/main/resources/rawfile/orca/index.html':'tablet-preview.html';
  const html=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
  const js=html.slice(html.indexOf('<script>')+8,html.lastIndexOf('</script>'));
  assert.ok(html.includes("script-src 'sha256-"+crypto.createHash('sha256').update(js).digest('base64')+"'"));
  assert.ok(html.includes(mode!=='preview'?"connect-src ws: wss:;":"connect-src 'none';"));
  const w=new Window({url:'https://tablet.invalid/',width:1000,height:800,console,settings:{enableJavaScriptEvaluation:true,suppressInsecureJavaScriptEnvironmentWarning:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
  const d=w.document;w.WebSocket=peer.Socket;d.body.innerHTML='<div id="root"></div>';
  const button=s=>Array.from(d.querySelectorAll('button,[role="button"]')).find(n=>n.textContent===s||n.getAttribute('aria-label')===s);
  const wait=async(f,label)=>{for(let i=0;i<120;i++){if(f())return;await new Promise(r=>setTimeout(r,40))}throw Error(label+' / '+w.location.hash+' / '+d.body.textContent.slice(-600))};
  try{
   const before=peer.state.connections;w.eval(js);await wait(()=>button('Paste code'),'home');button('Paste code').click();await wait(()=>d.querySelector('input'),'paste sheet');
   const input=d.querySelector('input');Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(input,peer.code);input.dispatchEvent(new w.Event('input',{bubbles:true}));await wait(()=>button('Save')&&button('Save').getAttribute('aria-disabled')!=='true','submit');button('Save').click();
   if(mode==='preview'){await wait(()=>d.body.textContent.includes('offline preview cannot connect'),'offline refusal');assert.equal(peer.state.connections,before);continue}
   if(mode==='leave-during-success'){await wait(()=>w.location.hash==='#/pair-scan'&&d.body.textContent.includes('Connected'),'success hold');w.location.hash='/';await wait(()=>peer.state.closed===peer.state.connections,'cancel after verification');continue}
   await wait(()=>d.body.textContent.includes('Fixture workspace 1')&&/^#\/h\/host-[0-9a-f]{32}$/.test(w.location.hash),'paired workspace');assert.ok(d.body.textContent.includes('Test Desktop'));assert.deepEqual(peer.state.methods,['status.get','worktree.ps']);
   button('Refresh').click();await wait(()=>d.body.textContent.includes('Fixture workspace 2'),'refresh');
   const root=w.location.hash;
   for(const [name,id] of [['Fixture workspace 2','fixture:1'],['Another workspace','two/中文?#']]){
    const title=Array.from(d.querySelectorAll('*')).find(el=>el.childElementCount===0&&el.textContent===name);assert.ok(title,'original workspace row');title.click();
    await wait(()=>w.location.hash.startsWith(root+'/session/'+encodeURIComponent(id)+'?')&&d.body.textContent.includes('Mobile page files verified'),'verified mobile session entry');assert.ok(d.body.textContent.includes(name));assert.equal(peer.state.connections,before+1);assert.equal(peer.state.closed,before);
    button('Back').click();await wait(()=>w.location.hash===root&&button('Refresh'),'return to same host');assert.equal(peer.state.closed,before);
   }
   const fetch=['mobileWeb.bundle.manifest',...Array(3).fill('mobileWeb.bundle.chunk')];assert.deepEqual(peer.state.methods,['status.get','worktree.ps','worktree.ps',...fetch,...fetch]);
   for(const store of [w.localStorage,w.sessionStorage])for(let i=0;i<store.length;i++){const v=store.key(i)+store.getItem(store.key(i));assert.ok(!v.includes(peer.offer.deviceToken)&&!v.includes(peer.code)&&!v.includes(peer.offer.publicKeyB64))}
   assert.ok(!w.location.href.includes(peer.code));button('Back').click();await wait(()=>peer.state.closed===peer.state.connections,'close on exit');
  }finally{await w.happyDOM.close()}
 }
};
