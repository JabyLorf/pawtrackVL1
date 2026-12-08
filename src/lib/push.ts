import { PushNotifications } from '@capacitor/push-notifications'
import { isNativeApp } from './app'
import { supabase } from './supabase'

// The phone's Firebase address, once Android has given it to us.
let deviceToken = ''
let wantedUser = ''

export function setDeviceToken(token: string) {
  deviceToken = token
  if (wantedUser) void saveToken()
}

async function saveToken() {
  if (!deviceToken) return
  const { error } = await supabase.rpc('register_device', { p_token: deviceToken, p_platform: 'android' })
  if (error) console.warn('Could not save this phone for notifications:', error.message)
}

/** Ask for permission (first time only) and sign this phone up for notifications. */
export async function enablePush(userId: string) {
  if (!isNativeApp) return
  wantedUser = userId
  try {
    let perm = await PushNotifications.checkPermissions()
    if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') perm = await PushNotifications.requestPermissions()
    if (perm.receive !== 'granted') return
    if (deviceToken) await saveToken()
    await PushNotifications.register() // the token arrives in the 'registration' listener
  } catch (e) {
    console.warn('Push setup failed:', e)
  }
}

/** Called before signing out, while we still can: stop notifications on this phone. */
export async function disablePush() {
  wantedUser = ''
  if (!isNativeApp || !deviceToken) return
  await supabase.rpc('unregister_device', { p_token: deviceToken })
}
