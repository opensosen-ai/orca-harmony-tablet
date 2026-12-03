import {router,unavailable} from './router'
// Only the unpaired launch surface is mounted. Never hand this provider a connected profile.
const hosts: never[] = []
const bots={rows:[],computers:[],labels:new Map(),needsYou:0,unavailable:[],awaiting:false,listable:false,activityByHost:new Map()}
const snapshot={hostCatalogLoaded:true,homeListsReady:true,hostCatalog:hosts,sortedHosts:hosts,connectedHosts:hosts,agentsNeedingYou:[],allClients:[],hostStates:{},hostConnections:{},hostLastConnected:{},unreachableHosts:new Set(),autoConnectHostIds:new Set(),bots,botsByHost:{},accountsByHost:{},stats:null,worktreeInfo:{},agentList:{hosts,now:0},router,refreshAgents:async()=>{}}
export const useMobileHomeData=()=>snapshot
export const useHomeSparePage=()=>{}
export const useMobileDictationClearance=()=>{}
export {useRefreshHostClient} from './pairing-preview'
export const useQueryClient=()=>null
export const useHostClient=()=>({client:null})
export const useHostDisplay=()=>({title:''})
export const hostPickerOptions=()=>[]
export const useAgentListRowActions=()=>({handlers:{},sheet:null})
export const useHomeNewGroup=()=>({available:false,sheets:null})
export const homeNewBotComputers=()=>[]
export const homeBotRowsByComputer=()=>[]
export const spansComputers=()=>false
export function MobileHomeBotRows(){throw Error('Bot rows require a paired computer')}
export const useOpenMobileAccounts=()=>unavailable, useOpenMobileAutomations=()=>unavailable,useOpenMobileTasks=()=>unavailable,useOpenMobileHostEdit=()=>unavailable,useOpenBotHome=()=>unavailable,useForceReconnect=()=>unavailable,useForgetHostClient=()=>unavailable,useDisconnectHostClient=()=>unavailable
export const isRetiredGithubAndroidApp=false,playStoreAvailable=false
export const openAppMoveScreen=unavailable
export function HomeNewBotSheet({visible}:{visible:boolean}){if(visible)throw Error('No paired computer');return null}
