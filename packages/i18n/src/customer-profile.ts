import type { Locale } from "./locale.ts"

export type CustomerProfileError =
  | "customer_name_required"
  | "customer_name_invalid"
  | "customer_phone_invalid"
  | "customer_profile_input_invalid"

export const ACCOUNT_INFO_TEXT = {
  da: {
    edit: "Rediger",
    cancel: "Annuller",
    save: "Gem ændringer",
    updated: "Oplysningerne er opdateret.",
  },
  en: {
    edit: "Edit",
    cancel: "Cancel",
    save: "Save changes",
    updated: "Information updated.",
  },
} satisfies Record<
  Locale,
  Record<"edit" | "cancel" | "save" | "updated", string>
>

type CustomerProfileText = Record<
  | "name"
  | "first_name"
  | "last_name"
  | "phone"
  | "delivery_contact_help"
  | "sms_help"
  | "edit"
  | "cancel"
  | "save"
  | "updated"
  | "name_required"
  | "name_invalid"
  | "phone_invalid"
  | "generic_error"
  | "email_change_title"
  | "email_change_password"
  | "email_change_new_email"
  | "email_change_submit"
  | "email_change_sent"
  | "email_change_password_invalid"
  | "email_change_unavailable"
  | "email_change_error"
  | "email_change_confirmed"
  | "email_change_link_invalid"
  | "email_change_sign_in",
  string
>

export const CUSTOMER_PROFILE_TEXT: Record<Locale, CustomerProfileText> = {
  da: {
    ...ACCOUNT_INFO_TEXT.da,
    name: "Navn",
    first_name: "Fornavn",
    last_name: "Efternavn",
    phone: "Mobilnummer",
    delivery_contact_help: "Vi bruger nummeret som kontakt til din levering.",
    sms_help: "Det kan også bruges til beskeder om din bestilling.",
    updated: "Navn og kontaktoplysninger er opdateret.",
    name_required: "Indtast både fornavn og efternavn.",
    name_invalid: "Skriv navnet med bogstaver, 2 til 100 tegn.",
    phone_invalid:
      "Indtast et mobilnummer med 8 cifre, f.eks. 22 34 56 78, eller et udenlandsk nummer med +landekode.",
    generic_error: "Profilen kunne ikke opdateres. Prøv igen.",
    email_change_title: "Skift e-mail",
    email_change_password: "Nuværende adgangskode",
    email_change_new_email: "Ny e-mail",
    email_change_submit: "Send bekræftelseslink",
    email_change_sent:
      "Tjek din nye indbakke for at bekræfte e-mailændringen. Din nuværende login-e-mail virker stadig indtil da.",
    email_change_password_invalid: "Den nuværende adgangskode er forkert.",
    email_change_unavailable: "Den e-mail kan ikke bruges til en kundekonto.",
    email_change_error: "E-mailændringen kunne ikke startes. Prøv igen.",
    email_change_confirmed:
      "Din login-e-mail er ændret. Log ind med den nye e-mail næste gang.",
    email_change_link_invalid:
      "Dette link til e-mailændring er ugyldigt, udløbet eller allerede brugt.",
    email_change_sign_in: "Gå til login",
  },
  en: {
    ...ACCOUNT_INFO_TEXT.en,
    name: "Name",
    first_name: "First name",
    last_name: "Last name",
    phone: "Mobile number",
    delivery_contact_help: "We use this number to contact you about delivery.",
    sms_help: "It may also be used for messages about your order.",
    updated: "Name and contact details updated.",
    name_required: "Enter both your first and last name.",
    name_invalid: "Write the name in letters, 2 to 100 characters.",
    phone_invalid:
      "Enter an 8-digit mobile number, for example 22 34 56 78, or a foreign number with its +country code.",
    generic_error: "We could not update your profile. Please try again.",
    email_change_title: "Change email",
    email_change_password: "Current password",
    email_change_new_email: "New email",
    email_change_submit: "Send confirmation link",
    email_change_sent:
      "Check your new inbox to confirm the email change. Your current login email keeps working until then.",
    email_change_password_invalid: "The current password is incorrect.",
    email_change_unavailable:
      "That email cannot be used for a Customer account.",
    email_change_error:
      "We could not start the email change. Please try again.",
    email_change_confirmed:
      "Your login email has changed. Sign in with the new email on your next visit.",
    email_change_link_invalid:
      "This email-change link is invalid, expired or has already been used.",
    email_change_sign_in: "Go to sign in",
  },
}

export const isCustomerProfileError = (
  value: unknown,
): value is CustomerProfileError =>
  typeof value === "string" &&
  (value === "customer_name_required" ||
    value === "customer_name_invalid" ||
    value === "customer_phone_invalid" ||
    value === "customer_profile_input_invalid")

/** The longest name, city or other short address text accepted. */
export const ADDRESS_TEXT_MAX_LENGTH = 100

/** The shortest name or town accepted: "Bo", "Ng" and the town "Ry" pass, "m" does not. */
export const NAME_MIN_LENGTH = 2

/**
 * A person's name or a town: letters of any script, with the spaces, hyphens,
 * apostrophes and periods they use ("O'Brien", "Kgs. Lyngby"), 2 to 100
 * characters.
 */
// Built from a string: the storefront compiles for a target without the `u` flag.
const NAME_LIKE = new RegExp("^[\\p{L}\\p{M}][\\p{L}\\p{M} .'’-]*$", "u")

export const isNameLike = (value: string) =>
  value.length >= NAME_MIN_LENGTH &&
  value.length <= ADDRESS_TEXT_MAX_LENGTH &&
  NAME_LIKE.test(value)

export const validateCustomerName = (
  firstName: string,
  lastName: string,
): CustomerProfileError | null => {
  const names = [firstName.trim(), lastName.trim()]
  if (names.some((name) => !name)) return "customer_name_required"
  return names.every(isNameLike) ? null : "customer_name_invalid"
}

/** MTOGO delivers in Denmark, so a phone without a country code is Danish. */
export const DANISH_PHONE_PREFIX = "+45"

/**
 * The phone as it is stored: international form without spaces. Eight Danish
 * digits ("22 94 94 11") and "0045..." become "+4522949411"; a number with
 * its own "+" country code is kept.
 */
export const normalizeCustomerPhone = (phone: string) => {
  const compact = phone.trim().replace(/[\s()-]/g, "")
  if (/^\d{8}$/.test(compact)) return `${DANISH_PHONE_PREFIX}${compact}`
  if (compact.startsWith("00")) return `+${compact.slice(2)}`
  return compact
}

/**
 * A stored phone as the form shows it next to its fixed "+45": a Danish
 * number without the prefix, any other number in full.
 */
export const nationalPhoneOf = (phone?: string | null) => {
  const value = (phone ?? "").trim()
  return value.startsWith(DANISH_PHONE_PREFIX)
    ? value.slice(DANISH_PHONE_PREFIX.length).trim()
    : value
}

/**
 * Accepts eight Danish digits or an
 * international, country-code-prefixed number, in common display formats.
 */
export const validateCustomerPhone = (
  phone: string,
): CustomerProfileError | null => {
  const international = normalizeCustomerPhone(phone)
  if (!/^\+[1-9]\d{7,14}$/.test(international)) return "customer_phone_invalid"
  if (international.startsWith("+999")) return "customer_phone_invalid"
  if (
    international.startsWith(DANISH_PHONE_PREFIX) &&
    !/^\+45\d{8}$/.test(international)
  )
    return "customer_phone_invalid"
  return null
}
