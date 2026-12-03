// An offline host cannot take a camera grant, receive a device token, or save a profile.
// Leave the upstream scan screen in its normal camera-off state. Never report successful pairing.
const permission=Object.freeze({granted:false,canAskAgain:false,status:'denied'});
const denied=async()=>permission;
export function useCameraPermissions(){return [permission,denied,denied] as const}
export function CameraView(){throw Error('Camera unavailable in offline build')}
export const useRefreshHostClient=()=>()=>{};
export function startPreProfilePairing(){return {result:Promise.reject(new Error(/zh/i.test(navigator.language)?'此离线预览不会连接电脑。':'This offline preview cannot connect to a computer.')),timedOut:false,dispose(){}}}
export class PairingCodeRejectedError extends Error{}
