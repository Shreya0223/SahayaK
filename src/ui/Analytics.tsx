import { useEffect } from 'react'

const GA_ID = 'G-XXXXXXXXXX'

export default function Analytics() {
  useEffect(() => {
    const load = () => {
      if (document.getElementById('ga-script')) return
      const s = document.createElement('script')
      s.id = 'ga-script'
      s.async = true
      s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`
      document.head.appendChild(s)
      const inline = document.createElement('script')
      inline.innerHTML = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}',{anonymize_ip:true});`
      document.head.appendChild(inline)
    }
    const onConsent = (e: Event) => {
      if ((e as CustomEvent).detail === 'accepted') load()
    }
    try {
      if (localStorage.getItem('sahayak-cookie-consent') === 'accepted') load()
    } catch {}
    window.addEventListener('sahayak:consent', onConsent)
    return () => window.removeEventListener('sahayak:consent', onConsent)
  }, [])
  return null
}