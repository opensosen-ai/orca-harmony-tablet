import {createRoot} from 'react-dom/client'
import {View} from 'react-native'
import {SafeAreaProvider} from 'react-native-safe-area-context'
import {SideSafeArea} from '../upstream/mobile/src/layout/side-safe-area'
import Home from '../upstream/mobile/app/index'
import Settings from '../upstream/mobile/src/settings/settings-menu-screen'
import Appearance from '../upstream/mobile/src/settings/appearance-settings-screen'
import BrowserSettings from '../upstream/mobile/app/browser-settings'
import PairScan from '../upstream/mobile/app/pair-scan'
import About from '../upstream/mobile/src/settings/about-screen'
import {startMobileUiLanguage,followDeviceUiLocale} from '../upstream/mobile/src/i18n/ui-language-preference'
import {getLocales} from './platform/device'
import {router,useRoute,openExternal} from './platform/router'
import {DirectHostScreen,DirectWorkspaceRoute} from './platform/direct-host'
declare const __APP__:boolean
declare const __VERSION__:string
function App(){const route=useRoute();return <SafeAreaProvider initialMetrics={{frame:{x:0,y:0,width:window.innerWidth,height:window.innerHeight},insets:{top:0,left:0,right:0,bottom:0}}}><SideSafeArea><View style={route==='/'?{flex:1}:{display:'none'}}><Home/></View>{route==='/settings'?<Settings push={router.push} onBack={router.back} openExternal={openExternal} aboutValue={__VERSION__}/>:route==='/appearance-settings'?<Appearance/>:route==='/about'?<About onBack={router.back} versionLabel={'v'+__VERSION__+' (3)'} openExternal={openExternal}/>:route==='/pair-scan'?<PairScan/>:route==='/browser-settings'?<BrowserSettings/>:__APP__&&route.startsWith('/h/')?(route.split('?')[0].includes('/session/')?<DirectWorkspaceRoute/>:<DirectHostScreen/>):null}</SideSafeArea></SafeAreaProvider>}
window.addEventListener('languagechange',()=>void followDeviceUiLocale(getLocales().map(l=>l.languageTag)))
void startMobileUiLanguage().then(()=>createRoot(document.getElementById('root')!).render(<App/>))
