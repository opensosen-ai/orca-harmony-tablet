import {Pressable as WebPressable} from 'react-native-web'
import {Linking as WebLinking} from 'react-native-web'
import {backClaims,unavailable} from './router'
export const Linking={...WebLinking,openSettings:async()=>unavailable()}
export * from 'react-native-web'
// RN Web accepts aria-*; the upstream native controls use accessibilityState.
export function Pressable({accessibilityState:s,...props}:any){return <WebPressable {...props} aria-selected={props['aria-selected']??s?.selected} aria-checked={props['aria-checked']??s?.checked} aria-disabled={props['aria-disabled']??s?.disabled} aria-expanded={props['aria-expanded']??s?.expanded}/>}
export const BackHandler={addEventListener(_name:string,f:()=>boolean){backClaims.add(f);return {remove:()=>backClaims.delete(f)}}}
