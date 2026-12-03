import {useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react'
import {View} from 'react-native'
import {ChevronLeft,RefreshCw,WifiOff} from 'lucide-react-native'
import {SafeAreaView,useSafeAreaInsets} from 'react-native-safe-area-context'
import {NavBar,NavBarSubtitleText} from '../../upstream/mobile/src/components/nav-bar/NavBar'
import {NavBarButton} from '../../upstream/mobile/src/components/nav-bar/NavBarButton'
import {PageTitle,useCollapsingTitle} from '../../upstream/mobile/src/components/nav-bar/PageTitle'
import {MobileStateView} from '../../upstream/mobile/src/components/feedback/MobileStateView'
import {HostWorkspaceList} from '../../upstream/mobile/src/host-screen/workspace-list/host-workspace-list'
import {hostScreenStylesSheet} from '../../upstream/mobile/src/host-screen/host-screen-styles'
import {useThemedStyles} from '../../upstream/mobile/src/theme/themed-styles'
import {useResponsiveLayout} from '../../upstream/mobile/src/layout/responsive-layout'
import {useMobileTranslation} from '../../upstream/mobile/src/i18n/use-mobile-translation'
import {INITIAL_MOBILE_VIEW} from '../../upstream/mobile/src/worktree/workspace-list/workspace-view-settings'
import {buildMobileWorkspacePlan} from '../../upstream/mobile/src/worktree/workspace-list/workspace-list-sections'
import type {SectionRepo,Worktree} from '../../upstream/mobile/src/worktree/workspace-list/workspace-list-types'
import type {HostScreenController} from '../../upstream/mobile/src/host-screen/use-host-screen-controller'
import {workspaceHref} from './workspace-route'
export {default as DirectWorkspaceRoute} from '../../upstream/mobile/app/h/[hostId]/session/[worktreeId].tsx'
import {getHost,refreshCatalog,subscribeHost} from './direct-session'
import {router,unavailable,useRoute} from './router'

// Provide the list's read-only controller slice; the upstream list owns rows, separators,
// headings, gestures, disclosure, empty state, widths and title collapse.
export function DirectHostScreen(){
  const session=useSyncExternalStore(subscribeHost,getHost),route=useRoute()
  const host=session&&route===`/h/${session.id}`?session:null
  const t=useMobileTranslation(),styles=useThemedStyles(hostScreenStylesSheet),insets=useSafeAreaInsets(),layout=useResponsiveLayout()
  const list=useRef<any>(null),collapse=useCollapsingTitle(useCallback(y=>list.current?.getScrollResponder()?.scrollTo({y,animated:true}),[]))
  const [folds,setFolds]=useState(new Set<string>()),[refreshing,setRefreshing]=useState(false),[error,setError]=useState('')
  const mounted=useRef(true)
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false}},[])
  const refresh=async()=>{if(refreshing)return;setRefreshing(true);setError('');try{await refreshCatalog()}catch{if(mounted.current)setError(t('worktree.hostWorkspaceListStates.loadFailed','Couldn’t load workspaces'))}finally{if(mounted.current)setRefreshing(false)}}
  const grouped=useMemo(()=>{
    const view=INITIAL_MOBILE_VIEW
    const plan=buildMobileWorkspacePlan(t,(host?.rows??[]) as Worktree[],view.sortBy,view.filters,'',view.groupBy,new Set())
    const rawSections=plan.render(new Set()),repoById=new Map<string,SectionRepo>()
    for(const s of rawSections)if(s.repo)repoById.set(s.repo.id,s.repo)
    return {repoById,rawSections,sections:plan.render(folds).map(s=>folds.has(s.collapseKey??s.key)?{...s,data:[]}:s)}
  },[host,folds,t])
  if(!host)return <View style={styles.container}><MobileStateView icon={WifiOff} title={t('hostScreen.hostScreenHeader.notConnected','Not connected')} action={{label:t('common.back','Back'),onPress:()=>router.replace('/')}}/></View>
  const connected=t('connection.connectionHealth.connected','Connected')
  const controller={...layout,insets,hostId:host.id,embedded:false,connState:'connected',connectionVerdict:{kind:'normal',label:connected},isReadOnly:false,activeFilterCount:0,
    actions:{openNewWorktreeModal:unavailable,openWorktreeSession:(item:Worktree,paneKey?:string)=>{const target=workspaceHref(host.id,host.rows,item,paneKey);if(target)router.push(target);else unavailable()},setWorktreeUnread:unavailable,togglePin:unavailable},activeWorktreeScroll:{sectionListRef:list},catalog:{refreshing,onRefresh:refresh},displayWorktrees:host.rows,
    sectionsResult:grouped,collapsedGroups:folds,settings:{pendingViewChanges:{pending:[]},toggleCollapsed:(key:string)=>setFolds(f=>{const n=new Set(f);if(!n.delete(key))n.add(key);return n})},
    state:{view:INITIAL_MOBILE_VIEW,actionError:error,setActionError:setError,actionTarget:null,pinnedIds:new Set(),worktreesLoaded:true,search:'',catalogError:null},router}
  return <View style={styles.container}><SafeAreaView edges={['top']} style={styles.topChromeSafeArea}><NavBar title={host.name} titleOpacity={collapse.barTitleOpacity} dividerOpacity={collapse.barDividerOpacity}
    subtitle={<NavBarSubtitleText>{connected}</NavBarSubtitleText>} leading={<NavBarButton icon={ChevronLeft} accessibilityLabel={t('common.back','Back')} onPress={router.back}/>} trailing={<NavBarButton icon={RefreshCw} accessibilityLabel={t('common.refresh','Refresh')} onPress={refresh}/>}/></SafeAreaView>
    <HostWorkspaceList controller={controller as unknown as HostScreenController} bottomBarHeight={0} pageTitle={{element:<PageTitle title={host.name} onLayout={collapse.onTitleLayout} subtitle={<NavBarSubtitleText>{connected}</NavBarSubtitleText>}/>,collapsing:collapse}}/></View>
}
