import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { PushNotifications } from '@capacitor/push-notifications'
import { useAuth } from '../context/AuthContext'
import { isNativeApp } from '../lib/app'
import { enablePush, setDeviceToken } from '../lib/push'

/**
 * Android app only: phone notifications. Signs the phone up when someone is
 * signed in, and opens the right page when a notification is tapped.
 */
export function PushSetup() {
  const { profile } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (!isNativeApp) return
    PushNotifications.createChannel({
      id: 'pawtrack',
      name: 'PawTrack',
      description: 'Applications, donations, messages and community activity',
      importance: 4,
      visibility: 1,
    }).catch(() => {})
    const subs = [
      PushNotifications.addListener('registration', (t) => setDeviceToken(t.value)),
      PushNotifications.addListener('registrationError', (e) => console.warn('Push registration failed:', e.error)),
      PushNotifications.addListener('pushNotificationActionPerformed', (a) => {
        const url = a.notification.data?.url
        if (typeof url === 'string' && url.startsWith('/')) navigate(url)
      }),
    ]
    return () => { subs.forEach((s) => s.then((h) => h.remove())) }
  }, [navigate])

  useEffect(() => {
    if (profile?.id && profile.status === 'active') void enablePush(profile.id)
  }, [profile?.id, profile?.status])

  return null
}
