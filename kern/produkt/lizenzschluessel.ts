/**
 * Die öffentlichen Schlüssel, mit denen das Programm Lizenzen prüft.
 *
 * Hier stehen NUR öffentliche Schlüssel — sie dürfen jeder sehen. Der private
 * Schlüssel, mit dem Lizenzen ausgestellt werden, liegt beim Anbieter und
 * gehört nie ins Repository.
 *
 * Eingetragen wird die Zeile von `npm run lizenz -- schluesselpaar`. Mehrere
 * Einträge sind möglich: Wird der Schlüssel gewechselt, bleibt der alte
 * stehen, bis alle Lizenzen damit abgelaufen sind.
 *
 * Solange die Liste leer ist, nimmt das Programm keine Lizenz an und läuft nur
 * im Testzeitraum.
 */
export const LIZENZ_OEFFENTLICH: readonly string[] = [
  '+145bGkYYVvtKm8hTuu/mKzzyS3upmTKAlyfurAq4gA=',
]
