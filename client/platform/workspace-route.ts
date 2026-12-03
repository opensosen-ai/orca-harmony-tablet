import { BRIDGE_MAX_ROUTE_HREF_CHARS, BRIDGE_ROUTE_HREF_PATTERN } from '../../upstream/mobile/src/mobile-web-shell/bridge/protocol/bridge-caps'
import { shellScreenRoute } from '../../upstream/mobile/src/mobile-web-shell/routing/shell-screen-route'

export type TabletHostRoute = { hostId: string; worktreeId?: string; params: Record<string, string> }
export function parseHostRoute(href: string): TabletHostRoute | null {
  if (href.length > BRIDGE_MAX_ROUTE_HREF_CHARS || !BRIDGE_ROUTE_HREF_PATTERN.test(href)) return null
  const q = href.indexOf('?'), pathname = q < 0 ? href : href.slice(0, q)
  const match = /^\/h\/(host-[0-9a-f]{32})(?:\/session\/([^/]+))?$/.exec(pathname)
  if (!match || (!match[2] && q >= 0)) return null
  const params: Record<string,string> = {}
  try {
    // Decode a segment once. Slashes in a desktop workspace id are data, not new screens.
    const worktreeId = match[2] ? decodeURIComponent(match[2]) : undefined
    if (worktreeId && (encodeURIComponent(worktreeId) !== match[2] || /[\x00-\x1f\x7f]/.test(worktreeId))) return null
    if (q >= 0) for (const part of href.slice(q + 1).split('&')) {
      const at = part.indexOf('='), key = part.slice(0, at)
      if (at < 1 || !['name','paneKey'].includes(key) || Object.prototype.hasOwnProperty.call(params,key)) return null
      params[key] = decodeURIComponent(part.slice(at+1).replace(/\+/g,' '))
    }
    return shellScreenRoute({pathname,params}) ? {hostId:match[1],worktreeId,params} : null
  } catch {return null}
}

type Row = {worktreeId:string; hostId?:string; displayName:string; repo:string}
export function desktopRow(rows:readonly Row[], id:string) {
  const matches=rows.filter(r=>r.worktreeId===id && (r.hostId===undefined || r.hostId==='local' || /^ssh:.+/.test(r.hostId)))
  return matches.length===1 ? matches[0] : null
}
export function workspaceHref(hostId:string,rows:readonly Row[],item:Row,paneKey?:string) {
  const selected=desktopRow(rows,item.worktreeId)
  if(!selected || selected.hostId!==item.hostId) return null
  try {
    const href=`/h/${hostId}/session/${encodeURIComponent(selected.worktreeId)}?name=${encodeURIComponent(selected.displayName || selected.repo)}${paneKey ? '&paneKey='+encodeURIComponent(paneKey) : ''}`
    return parseHostRoute(href) ? href : null
  } catch {return null}
}
