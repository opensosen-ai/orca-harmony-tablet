import {useSyncExternalStore} from 'react'
import {applyMobileColorScheme} from '../../upstream/mobile/src/theme/mobile-theme'
import {useKeyboardOcclusion} from '../../upstream/mobile/src/platform/keyboard/keyboard-occlusion.web'
export * from '../../upstream/mobile/src/platform/keyboard/keyboard-occlusion.web'
export function useSoftKeyboard(){const height=useKeyboardOcclusion();return {height,visible:height>0}}
export const getLocales=()=>(navigator.languages?.length?navigator.languages:[navigator.language]).map(languageTag=>({languageTag}))
const memory=new Map<string,string>()
export default {async getItem(k:string){try{return localStorage.getItem(k)??memory.get(k)??null}catch{return memory.get(k)??null}},async setItem(k:string,v:string){memory.set(k,v);try{localStorage.setItem(k,v)}catch{}},async removeItem(k:string){memory.delete(k);try{localStorage.removeItem(k)}catch{}}}
const listeners=new Set<()=>void>(),mq=matchMedia('(prefers-color-scheme: dark)');type Choice='system'|'light'|'dark';let choice:Choice='system';try{const v=localStorage.getItem('orca:appearance');if(v==='light'||v==='dark') choice=v}catch{}
function apply(){const c=choice==='system'?(mq.matches?'dark':'light'):choice;document.documentElement.style.colorScheme=c;applyMobileColorScheme(c)}
apply();mq.addEventListener('change',apply)
export const useMobileAppearancePreference=()=>useSyncExternalStore(f=>{listeners.add(f);return ()=>listeners.delete(f)},()=>choice)
export async function setMobileAppearancePreference(v:Choice){choice=v;apply();listeners.forEach(f=>f());try{localStorage.setItem('orca:appearance',v)}catch{}}
