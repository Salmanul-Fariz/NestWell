import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <App />
)

if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then(async (registrations) => {
    const appWorkerUrl = new URL('/sw.js', window.location.origin).href
    const appRegistrations = registrations.filter((registration) =>
      [registration.active, registration.waiting, registration.installing].some(
        (worker) => worker?.scriptURL === appWorkerUrl,
      ),
    )

    await Promise.all(
      appRegistrations.map(async (registration) => {
        const subscription = await registration.pushManager.getSubscription()
        if (subscription) await subscription.unsubscribe()
        await registration.unregister()
      }),
    )
  }).catch((error) => {
    console.error('Failed to remove the legacy notification service worker', error)
  })
}
