"use client"

import { townOfPostalCode } from "@lib/data/postal-codes"
import { useEffect, useRef } from "react"

/**
 * Fills the city from a complete Danish postcode ("1362" gives "København K"),
 * but only while the city is empty or still holds a town this hook filled in,
 * so it never overwrites what the Customer typed. A slower answer for an
 * earlier postcode is ignored.
 */
export function useTownFromPostalCode(
  postalCode: string,
  city: string,
  setCity: (town: string) => void,
) {
  const filledTown = useRef<string | null>(null)
  const latest = useRef({ city, setCity })
  useEffect(() => {
    latest.current = { city, setCity }
  })

  useEffect(() => {
    if (!/^\d{4}$/.test(postalCode.trim())) return
    let current = true
    void townOfPostalCode(postalCode).then((town) => {
      if (!current || !town) return
      const typed = latest.current.city.trim()
      if (typed && typed !== filledTown.current) return
      filledTown.current = town
      latest.current.setCity(town)
    })
    return () => {
      current = false
    }
  }, [postalCode])
}
