import type { Metadata } from 'next'
import { Abholung } from './abholung'

export const metadata: Metadata = { title: 'Lizenz', robots: { index: false, follow: false } }

export default function Fertig() {
  return (
    <div className="text">
      <h1>Vielen Dank für Ihren Kauf</h1>
      <Abholung />
    </div>
  )
}
