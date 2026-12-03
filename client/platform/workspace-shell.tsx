import {useEffect,useState,useSyncExternalStore,type ComponentType} from 'react'
import {View} from 'react-native'
import {CircleAlert} from 'lucide-react-native'
import {MobileStateView} from '../../upstream/mobile/src/components/feedback/MobileStateView'
import {useMobileTranslation,useMobileUiLocale} from '../../upstream/mobile/src/i18n/use-mobile-translation'
import {useThemedStyles} from '../../upstream/mobile/src/theme/themed-styles'
import {stylesSheet} from '../../upstream/mobile/src/session/mobile-session-styles'
import type {BridgeInitRoute} from '../../upstream/mobile/src/mobile-web-shell/bridge/protocol/bridge-init-route'
import {desktopRow,parseHostRoute} from './workspace-route'
import {getHost,subscribeHost,inspectWorkspaceRoute} from './direct-session'
import {router,useRoute} from './router'

// Host adapters for the unchanged upstream native session route. This build
// supports the paired desktop only; do not turn a relay target into a local id.
export function withWorkspaceRoute(Screen:ComponentType) {
  return function OwnedWorkspaceRoute() {
    const host=useSyncExternalStore(subscribeHost,getHost), route=parseHostRoute(useRoute())
    if(!host || host.id!==route?.hostId || !route.worktreeId || !desktopRow(host.rows,route.worktreeId)) return <PageRouteUnavailableScreen/>
    return <Screen/>
  }
}
export function PageRouteUnavailableScreen() {
  const t=useMobileTranslation(), styles=useThemedStyles(stylesSheet)
  return <View style={styles.container}><MobileStateView icon={CircleAlert} title={t('hostScreen.hostScreenHeader.notConnected','Not connected')} action={{label:t('common.back','Back'),onPress:()=>router.replace('/')}}/></View>
}
const messages={
  'no-bundle':['这台电脑没有提供 Orca 移动页面。','This computer does not offer the Orca mobile page.'],
  'incompatible':['此移动页面与当前版本不兼容。','This version of the mobile page is not compatible.'],
  'no-session-route':['这台电脑的移动页面没有声明工作区会话入口。','The mobile page on this computer does not declare a workspace session route.'],
  'no-native-view':['移动页面文件已校验。此环境没有鸿蒙会话视图，无法发送指令。','Mobile page files verified. The native HarmonyOS session view is unavailable here. No instruction was sent.'],
  'bridge-awaiting-init':['移动页面已就绪，尚未接通工作区消息。电脑没有收到指令。','The mobile page is ready, but the workspace message channel is not connected. No instruction was sent.'],
  'view-error':['移动页面文件已校验，但独立视图未能启动页面。','Mobile page files verified, but the isolated view could not start the page.'],
  'read-error':['未能验证电脑上的移动页面。','Could not verify the mobile page on this computer.']
} as const
export function MobileWebShellScreen({hostId,route}:{hostId:string;route:BridgeInitRoute}) {
  const t=useMobileTranslation(), zh=useMobileUiLocale().startsWith('zh'),styles=useThemedStyles(stylesSheet)
  const host=useSyncExternalStore(subscribeHost,getHost),worktreeId=parseHostRoute(route.pathname)?.worktreeId
  const row=host && host.id===hostId && worktreeId ? desktopRow(host.rows,worktreeId) : null
  const [result,setResult]=useState<keyof typeof messages|null>(null),[retry,setRetry]=useState(0)
  useEffect(()=>{const owner=new AbortController();setResult(null);if(worktreeId && row) void inspectWorkspaceRoute(hostId,worktreeId,owner.signal).then(v=>{if(!owner.signal.aborted)setResult(v)},()=>{if(!owner.signal.aborted)setResult('read-error')});return ()=>owner.abort()},[hostId,worktreeId,row,retry])
  if(!row)return <PageRouteUnavailableScreen/>
  const back={label:t('common.back','Back'),onPress:router.back}
  return <View style={styles.container}><MobileStateView icon={CircleAlert} loading={result===null} title={result===null?t('session.routeScreen.openingWorkspace','Opening workspace'):row.displayName||row.repo} message={result && messages[result][zh?0:1]} action={back} secondaryAction={result==='read-error'||result==='view-error'?{label:t('common.retry','Retry'),onPress:()=>setRetry(n=>n+1)}:undefined}/></View>
}
