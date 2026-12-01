'use client'

import { useEffect, useState } from 'react'

/** Zeigt einen Fehler aus dem Testformular (`?testfehler=…`) — die Startseite selbst ist statisch. */
export function Testfehler() {
  const [fehler, setFehler] = useState('')
  useEffect(() => setFehler(new URLSearchParams(window.location.search).get('testfehler')?.slice(0, 200) ?? ''), [])
  return fehler ? (
    <p className="warnung" role="alert">
      {fehler}
    </p>
  ) : null
}
