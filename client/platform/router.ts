import {useSyncExternalStore, useEffect} from 'react'
import {parseHostRoute} from './workspace-route'
const paths = new Set(['/','/settings','/appearance-settings','/about','/browser-settings','/pair-scan'])
const listeners = new Set<() => void>()
declare const __APP__:boolean
const known=(path:string)=>paths.has(path)||(__APP__ && parseHostRoute(path)!==null)
const read = () => known(location.hash.slice(1)) ? location.hash.slice(1) : '/'
export const unavailable = () => window.alert(/zh/i.test(navigator.language) ? '此功能尚未接入鸿蒙平板版本。' : 'This feature is not connected in the HarmonyOS tablet build yet.')
export const router = {setParams(params:Record<string,string>){const route=parseHostRoute(read());if(!route?.worktreeId || Object.keys(params).some(k=>k!=='paneKey') || params.paneKey!=='')return;const [pathname,query]=read().split('?');const q=new URLSearchParams(query);q.delete('paneKey');location.replace('#'+pathname+(q.size?'?'+q.toString():''))},push(path:string){ if(!known(path)) return unavailable(); if(read()!==path) location.hash=path }, replace(path:string){if(!known(path))return unavailable();location.replace('#'+path)}, back(){ if(read()!=='/') { if(history.state?.orcaInitial) location.replace('#/'); else history.back() } }}
window.addEventListener('hashchange',()=>listeners.forEach(f=>f()))
export const useRouter = () => router
export function useLocalSearchParams<T = Record<string,string>>() {
  const parsed=parseHostRoute(useRoute()); return (parsed ? {...parsed.params,hostId:parsed.hostId,worktreeId:parsed.worktreeId} : {}) as T
}
export const useRoute = () => useSyncExternalStore((f)=>{listeners.add(f);return ()=>listeners.delete(f)},read)
export function useFocusEffect(f:()=>void|(()=>void)){const route=useRoute();useEffect(()=>route==='/'?f():undefined,[route,f])}
export const backClaims = new Set<()=>boolean>()
export function dispatchBack(){for(const claim of [...backClaims].reverse()) if(claim()) return true; if(read()!=='/'){router.back();return true} return false}
window.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&!ev.defaultPrevented&&dispatchBack())ev.preventDefault()})
export async function openExternal(_url:string){unavailable()}
