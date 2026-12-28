import { useEffect } from 'react'

const GA_ID = import.meta.env.VITE_GA_MEASUREMENT_ID

/**
 * Loads Google Analytics only after cookie consent and only when a measurement
 * ID is configured. Configuration is pushed through `dataLayer` instead of an
 * inline script so the production CSP does not need `script-src 'unsafe-inline'`.
 */
export default function Analytics() {
  useEffect(() => {
    if (!GA_ID) return
    const load = () => {
      if (document.getElementById('ga-script')) return
      window.dataLayer = window.dataLayer || []
      window.dataLayer.push(['js', new Date()], ['config', GA_ID, { anonymize_ip: true }])
      const s = document.createElement('script')
      s.id = 'ga-script'
      s.async = true
      s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`
      document.head.appendChild(s)
    }
    const onConsent = (e: Event) => {
      if ((e as CustomEvent).detail === 'accepted') load()
    }
    try {
      if (localStorage.getItem('sahayak-cookie-consent') === 'accepted') load()
    } catch { /* storage unavailable */ }
    window.addEventListener('sahayak:consent', onConsent)
    return () => window.removeEventListener('sahayak:consent', onConsent)
  }, [])
  return null
}

declare global {
  interface Window {
    dataLayer?: unknown[]
  }
}
