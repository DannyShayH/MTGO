import type { Locale } from "./locale.ts"
import {
  ADDRESS_TEXT_MAX_LENGTH,
  isNameLike,
  NAME_MIN_LENGTH,
  validateCustomerPhone,
} from "./customer-profile.ts"

export type CustomerAddressError =
  | "customer_address_name_required"
  | "customer_address_name_invalid"
  | "customer_address_street_required"
  | "customer_address_postal_code_invalid"
  | "customer_address_city_required"
  | "customer_address_city_invalid"
  | "customer_address_details_invalid"
  | "customer_address_country_invalid"
  | "customer_address_phone_invalid"

export type CustomerAddressText = {
  title: string
  description: string
  newAddress: string
  addAddress: string
  editAddress: string
  firstName: string
  lastName: string
  company: string
  street: string
  apartment: string
  postalCode: string
  city: string
  province: string
  phone: string
  setDefault: string
  defaultAddress: string
  makeDefault: string
  removeDefault: string
  save: string
  cancel: string
  edit: string
  remove: string
  nameRequired: string
  nameInvalid: string
  cityInvalid: string
  detailsInvalid: string
  streetRequired: string
  postalCodeInvalid: string
  cityRequired: string
  countryInvalid: string
  phoneInvalid: string
  genericError: string
}

export const CUSTOMER_ADDRESS_TEXT: Record<Locale, CustomerAddressText> = {
  da: {
    title: "Leveringsadresser",
    description:
      "Gem flere adresser, så du hurtigt kan vælge en ved bestilling.",
    newAddress: "Ny adresse",
    addAddress: "Tilføj adresse",
    editAddress: "Rediger adresse",
    firstName: "Fornavn",
    lastName: "Efternavn",
    company: "Virksomhed",
    street: "Gade og husnummer",
    apartment: "Lejlighed eller etage",
    postalCode: "Postnummer",
    city: "By",
    province: "Region",
    phone: "Telefon",
    setDefault: "Gør denne til min standardadresse",
    defaultAddress: "Standardadresse",
    makeDefault: "Gør til standard",
    removeDefault: "Fjern som standard",
    save: "Gem adresse",
    cancel: "Annuller",
    edit: "Rediger",
    remove: "Slet",
    nameRequired: "Indtast både fornavn og efternavn.",
    nameInvalid: "Skriv navnet med bogstaver, 2 til 100 tegn.",
    cityInvalid: "Skriv byen med bogstaver, 2 til 100 tegn.",
    detailsInvalid: "Brug højst 100 tegn og ingen < eller >.",
    streetRequired: "Indtast gade og husnummer, f.eks. Testvej 12.",
    postalCodeInvalid: "Indtast et dansk postnummer med fire cifre.",
    cityRequired: "Indtast en by.",
    countryInvalid: "Vælg Danmark som land for leveringsadressen.",
    phoneInvalid:
      "Indtast et mobilnummer med 8 cifre, f.eks. 22 34 56 78, eller et udenlandsk nummer med +landekode.",
    genericError: "Adressen kunne ikke gemmes. Prøv igen.",
  },
  en: {
    title: "Delivery addresses",
    description: "Save multiple addresses so you can choose one at checkout.",
    newAddress: "New address",
    addAddress: "Add address",
    editAddress: "Edit address",
    firstName: "First name",
    lastName: "Last name",
    company: "Company",
    street: "Street and house number",
    apartment: "Apartment or floor",
    postalCode: "Postal code",
    city: "City",
    province: "Province / state",
    phone: "Phone",
    setDefault: "Make this my default address",
    defaultAddress: "Default address",
    makeDefault: "Make default",
    removeDefault: "Remove as default",
    save: "Save address",
    cancel: "Cancel",
    edit: "Edit",
    remove: "Delete",
    nameRequired: "Enter both a first and last name.",
    nameInvalid: "Write the name in letters, 2 to 100 characters.",
    cityInvalid: "Write the city in letters, 2 to 100 characters.",
    detailsInvalid: "Use up to 100 characters, without < or >.",
    streetRequired: "Enter a street and house number, for example Testvej 12.",
    postalCodeInvalid: "Enter a four-digit Danish postal code.",
    cityRequired: "Enter a city.",
    countryInvalid: "Choose Denmark as the delivery country.",
    phoneInvalid:
      "Enter an 8-digit mobile number, for example 22 34 56 78, or a foreign number with its +country code.",
    genericError: "We could not save the address. Please try again.",
  },
}

/** A Customer's address as the forms and the cart hold it. */
export type CustomerAddressInput = {
  first_name: string
  last_name: string
  address_1: string
  address_2?: string | null
  company?: string | null
  province?: string | null
  postal_code: string
  city: string
  country_code: string
  phone: string
}

/** The longest street and house number accepted. */
export const ADDRESS_STREET_MAX_LENGTH = 150

/** Control characters and angle brackets have no place in an address. */
// Built from a string: the storefront compiles for a target without the `u` flag.
const UNSAFE_TEXT = new RegExp("[\\p{Cc}<>]", "u")

export type CustomerAddressProblem = {
  code: CustomerAddressError
  /** The address field to mark, such as `last_name`. */
  field: keyof CustomerAddressInput
}

const problem = (
  code: CustomerAddressError,
  field: keyof CustomerAddressInput,
): CustomerAddressProblem => ({ code, field })

const findNameProblem = (
  address: CustomerAddressInput,
): CustomerAddressProblem | null => {
  for (const field of ["first_name", "last_name"] as const) {
    const name = address[field].trim()
    if (!name) return problem("customer_address_name_required", field)
    if (!isNameLike(name))
      return problem("customer_address_name_invalid", field)
  }
  return null
}

/** A street name followed by a house number, such as "Testvej 12A". */
const isStreetWithHouseNumber = (street: string): boolean => {
  const normalizedStreet = street.trim().replace(/\s+/g, " ")
  const houseNumberIndex = normalizedStreet.search(/ \d/)
  if (houseNumberIndex === -1) return false
  const streetName = normalizedStreet.slice(0, houseNumberIndex)
  const houseNumber = normalizedStreet.slice(houseNumberIndex + 1)
  return (
    normalizedStreet.length <= ADDRESS_STREET_MAX_LENGTH &&
    !UNSAFE_TEXT.test(street) &&
    /^[A-Za-zÆØÅæøå]/.test(streetName) &&
    streetName.replace(/[^A-Za-zÆØÅæøå]/g, "").length >= NAME_MIN_LENGTH &&
    /^\d+[A-Za-z]?([-/]\d+[A-Za-z]?)?$/.test(houseNumber)
  )
}

const findDetailsProblem = (
  address: CustomerAddressInput,
): CustomerAddressProblem | null => {
  const field = (["address_2", "company", "province"] as const).find((name) => {
    const value = address[name] ?? ""
    return (
      value.trim().length > ADDRESS_TEXT_MAX_LENGTH || UNSAFE_TEXT.test(value)
    )
  })
  return field ? problem("customer_address_details_invalid", field) : null
}

const findCityProblem = (
  address: CustomerAddressInput,
): CustomerAddressProblem | null => {
  const city = address.city.trim()
  if (!city) return problem("customer_address_city_required", "city")
  return isNameLike(city)
    ? null
    : problem("customer_address_city_invalid", "city")
}

/**
 * The first problem with an address and the field it belongs to, or null.
 * Rendering escapes every value; these rules keep stored addresses plain,
 * bounded text that a courier can read.
 */
export const findCustomerAddressProblem = (
  address: CustomerAddressInput,
): CustomerAddressProblem | null => {
  const nameProblem = findNameProblem(address)
  if (nameProblem) return nameProblem
  if (!isStreetWithHouseNumber(address.address_1))
    return problem("customer_address_street_required", "address_1")
  const detailsProblem = findDetailsProblem(address)
  if (detailsProblem) return detailsProblem
  if (!/^\d{4}$/.test(address.postal_code.trim()))
    return problem("customer_address_postal_code_invalid", "postal_code")
  const cityProblem = findCityProblem(address)
  if (cityProblem) return cityProblem
  if (address.country_code.toLowerCase() !== "dk")
    return problem("customer_address_country_invalid", "country_code")
  if (validateCustomerPhone(address.phone))
    return problem("customer_address_phone_invalid", "phone")
  return null
}

export const validateCustomerAddress = (
  address: CustomerAddressInput,
): CustomerAddressError | null =>
  findCustomerAddressProblem(address)?.code ?? null

export const customerAddressErrorMessage = (
  error: string | null,
  text: CustomerAddressText,
): string => {
  switch (error) {
    case "customer_address_name_required":
      return text.nameRequired
    case "customer_address_name_invalid":
      return text.nameInvalid
    case "customer_address_city_invalid":
      return text.cityInvalid
    case "customer_address_details_invalid":
      return text.detailsInvalid
    case "customer_address_street_required":
      return text.streetRequired
    case "customer_address_postal_code_invalid":
      return text.postalCodeInvalid
    case "customer_address_city_required":
      return text.cityRequired
    case "customer_address_country_invalid":
      return text.countryInvalid
    case "customer_address_phone_invalid":
      return text.phoneInvalid
    default:
      return text.genericError
  }
}
