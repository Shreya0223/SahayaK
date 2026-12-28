import { Link } from 'react-router-dom'
import { Compass, Home, Search } from 'lucide-react'
import { useSeo } from '@/ui/useSeo'
import Breadcrumbs from '@/ui/Breadcrumbs'

export default function NotFound() {
  useSeo({ title: 'Page not found', description: 'The page you requested could not be found on SahayaK.', path: '/404' })
  return (
    <div className="container-p flex min-h-[70vh] flex-col items-center justify-center py-16 text-center">
      <Breadcrumbs items={[{ label: '404' }]} className="mb-6" />
      <div className="font-display text-[120px] font-extrabold leading-none text-pine-800/15">404</div>
      <h1 className="mt-2 font-display text-2xl font-extrabold leading-tight tracking-tight text-pine-900 sm:text-3xl">This page took a wrong turn</h1>
      <p className="mt-2 max-w-md text-sm text-pine-900/60">
        The link may be broken or the page may have moved. Let's get you back to solving real problems.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link to="/" className="btn-primary px-5 py-3"><Home size={16} /> Go home</Link>
        <Link to="/discover" className="btn-secondary px-5 py-3"><Compass size={16} /> Explore challenges</Link>
        <Link to="/report" className="btn-secondary px-5 py-3"><Search size={16} /> Report a challenge</Link>
      </div>
    </div>
  )
}