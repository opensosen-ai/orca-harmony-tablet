import { z } from 'zod'
import { desktopRow, parseHostRoute } from './workspace-route'
import { MobileWebBundleManifestReplySchema } from '../../upstream/mobile/src/transport/web-bundle/mobile-web-bundle-reply-schemas'
import { evaluateMobileWebBundleCompat } from '../../upstream/mobile/src/transport/web-bundle/mobile-web-bundle-compat'
import { MOBILE_WEB_BUNDLE_MANIFEST_METHOD } from '../../upstream/src/shared/mobile-web-bundle/bundle-rpc-contract'
import { directOffer, Link } from '../link'
import {downloadDocument} from './session-assets'
import {openIsolatedDocument} from './session-document'
import { assertMobilePairingOffer } from '../../upstream/mobile/src/pairing/mobile-pairing-offer-scope'
import type { PairingOffer } from '../../upstream/src/shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import type { PreProfilePairingAttempt } from '../../upstream/mobile/src/pairing/pre-profile-pairing-coordinator'

// A direct, temporary session. Do not rotate a desktop ticket until we have
// a native credential vault in which to commit the replacement. No token in router/UI state.
const row = z.object({worktreeId:z.string().min(1),hostId:z.string().optional(),repoId:z.string(),repo:z.string(),branch:z.string(),
  displayName:z.string(),path:z.string(),liveTerminalCount:z.number().int().nonnegative(),
  hasAttachedPty:z.boolean(),unread:z.boolean(),isPinned:z.boolean(),linkedPR:z.object({number:z.number(),state:z.string()}).nullable(),
  comment:z.string().nullish(),workspaceKind:z.enum(['folder-workspace','git-worktree']).optional().catch(undefined),
  isActive:z.boolean().optional(),createdAt:z.number().optional(),lastActivityAt:z.number().optional()})
const full = z.object({worktrees:z.array(row).max(10000)})
export type DirectHost = {id:string;name:string;rows:z.output<typeof row>[]}
let active:{link:Link,host:DirectHost,status:Awaited<ReturnType<Link['open']>>,entered:boolean}|null=null
let cancelPending:(()=>void)|undefined
const listeners=new Set<()=>void>()
const emit=()=>{for(const f of listeners)f()}
export const subscribeHost=(f:()=>void)=>{listeners.add(f);return ()=>{listeners.delete(f)}}
export const getHost=()=>active?.host??null
export function endSession(){cancelPending?.();active?.link.close()}
async function readRows(link:Link) {
  const reply=await link.read('worktree.ps',{limit:10000})
  const catalog=full.safeParse(reply)
  if(!catalog.success)throw Error('工作区目录格式无效，请检查桌面端版本。')
  return catalog.data.worktrees
}
export async function refreshCatalog(){const held=active;if(!held)throw Error('已断开连接。');const rows=await readRows(held.link);if(active===held){held.host={...held.host,rows};emit()}}
// Only the paired catalog can name a workspace. Downloaded scripts belong to a
// separate, noninteractive document; a ready report is not authority for RPC.
let documentOwner:AbortController|undefined
export async function inspectWorkspaceRoute(hostId:string, worktreeId:string, caller?:AbortSignal) {
  const held=active
  const owns=()=>active===held && held?.host.id===hostId && desktopRow(held.host.rows,worktreeId)!==null
  if(!held || !owns() || caller?.aborted) throw Error('workspace-not-owned')
  documentOwner?.abort();const owner=new AbortController();documentOwner=owner
  const abort=()=>owner.abort();caller?.addEventListener('abort',abort,{once:true})
  function check(){
    if(owner.signal.aborted || !owns())throw Error('workspace-no-longer-owned')
    if(typeof window!=='undefined'){
      const current=parseHostRoute(window.location.hash.slice(1));if(current?.hostId!==hostId || current.worktreeId!==worktreeId)throw Error('workspace-route-changed')
    }
  }
  try {
  check()
  const facts={hostStatus:held.status,hostCapabilities:held.status.capabilities}
  if(evaluateMobileWebBundleCompat({...facts,manifest:null}).kind!=='ok') return 'no-bundle' as const
  const reply=await held.link.read(MOBILE_WEB_BUNDLE_MANIFEST_METHOD,null,owner.signal)
  check()
  const opened=MobileWebBundleManifestReplySchema.parse(reply), {manifest}=opened
  if(evaluateMobileWebBundleCompat({...facts,manifest}).kind!=='ok') return 'incompatible' as const
  const entries=manifest.routes?.filter(r=>r.pathname==='/h/[hostId]/session/[worktreeId]') ?? []
  if(entries.length!==1) return 'no-session-route' as const
  const doc=await downloadDocument(opened,(m,p)=>held.link.read(m,p,owner.signal),check)
  check()
  try{return await openIsolatedDocument(doc,owner.signal,check)}catch{check();return 'view-error' as const}
  } finally {caller?.removeEventListener('abort',abort);owner.abort();if(documentOwner===owner)documentOwner=undefined}
}
export function startPreProfilePairing({offer,timeoutMs}:{offer:PairingOffer;timeoutMs:number}):PreProfilePairingAttempt {
  cancelPending?.()
  const link=new Link()
  let disposed=false,transferred=false,timedOut=false,closed=false
  function dispose(){disposed=true;if(!transferred)link.close()}
  const timer=setTimeout(()=>{timedOut=true;dispose()},timeoutMs)
  cancelPending=dispose
  const result=(async()=>{
    assertMobilePairingOffer(offer)
    const p=directOffer(offer)
    const status=await link.open(p,()=>{closed=true;if(active?.link===link){active=null;documentOwner?.abort();emit()}})
    const rows=await readRows(link)
    if(disposed||closed)throw Error('连接已取消。')
    const id='host-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
    active?.link.close()
    active={link,status,entered:false,host:{id,name:status.machineName||p.label,rows}};transferred=true;emit()
    return {hostId:id}
  })().finally(()=>{clearTimeout(timer);if(cancelPending===dispose)cancelPending=undefined;if(!transferred)link.close()})
  return {result,get timedOut(){return timedOut},dispose}
}
if(typeof window!=='undefined'){
  window.addEventListener('pagehide',endSession)
  // The upstream scan page disposes the attempt on success, then holds a success animation
  // for 450ms before replace(). Back during that hold must also discard the adopted socket.
  window.addEventListener('hashchange',()=>{
    const route=window.location.hash.slice(1)
    if(route==='/pair-scan' && !active?.entered)return
    const next=parseHostRoute(route)
    if(active && next?.hostId===active.host.id && (!next.worktreeId || desktopRow(active.host.rows,next.worktreeId))){active.entered=true;return}
    endSession()
  })
}
