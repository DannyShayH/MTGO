/** Public account outcomes. Raw SDK/backend errors never reach the form. */
export const CUSTOMER_AUTH = {
  da: {
    signIn: "Log ind",
    register: "Opret konto",
    welcome: "Velkommen tilbage",
    introduction: "Log ind på din personlige MTOGO-konto.",
    join: "Opret din MTOGO-konto",
    description:
      "Du behøver kun e-mail og adgangskode. Du kan stadig se menuen og bygge din kurv uden en konto.",
    email: "E-mail",
    password: "Adgangskode",
    passwordHint: "Brug mindst 8 tegn. Du kan bruge mellemrum og alle tegn.",
    existing: "Har du allerede en konto?",
    newCustomer: "Har du ikke en konto?",
    verification:
      "Tjek din indbakke for at bekræfte din e-mail, og log derefter ind.",
    verificationDeliveryFailed:
      "Vi kunne ikke levere bekræftelsesmailen. Prøv at logge ind igen for at sende den på ny.",
    language: "Sprog",
    saveLanguage: "Gem sprog",
    savingLanguage: "Gemmer sprog…",
    languageSaved: "Dit sprog er gemt.",
    languageError: "Dit sprog kunne ikke gemmes. Prøv igen.",
    showPassword: "Vis eller skjul adgangskode",
    forgotPassword: "Glemt adgangskode?",
    resetTitle: "Nulstil adgangskode",
    resetRequest: "Send nulstillingslink",
    resetSent:
      "Hvis der findes en konto med denne e-mail, sender vi et link. Tjek din indbakke, og prøv igen, hvis det ikke kommer frem.",
    resetPassword: "Ny adgangskode",
    resetSubmit: "Gem ny adgangskode",
    resetSuccess: "Din adgangskode er ændret. Log ind igen for at fortsætte.",
    resetError:
      "Linket er ugyldigt eller udløbet, eller adgangskoden kunne ikke gemmes. Anmod om et nyt link.",
    backToLogin: "Tilbage til login",
    errors: {
      password_too_short: "Adgangskoden skal have mindst 8 tegn.",
      password_too_long: "Adgangskoden må højst have 128 tegn.",
      password_breached: "Adgangskoden er fundet i et datalæk. Vælg en anden.",
      customer_identity_exists:
        "Der findes allerede en kundekonto med denne e-mail. Log ind på din konto.",
      customer_credentials_invalid: "E-mail eller adgangskode er forkert.",
      customer_auth_unavailable: "Vi kunne ikke logge dig ind. Prøv igen.",
      customer_cart_transfer_failed:
        "Du er logget ind, men kurven kunne ikke overføres. Prøv at logge ind igen. Din kurv er bevaret.",
      customer_email_verification_required:
        "Bekræft din e-mail for at fortsætte til betaling.",
    },
  },
  en: {
    signIn: "Sign in",
    register: "Create account",
    welcome: "Welcome back",
    introduction: "Sign in to your personal MTOGO account.",
    join: "Create your MTOGO account",
    description:
      "You only need email and password. You can still browse the menu and build your basket without an account.",
    email: "Email",
    password: "Password",
    passwordHint:
      "Use at least 8 characters. Spaces and all characters are welcome.",
    existing: "Already have an account?",
    newCustomer: "New to MTOGO?",
    verification: "Check your inbox to verify your email, then sign in.",
    verificationDeliveryFailed:
      "We could not deliver the verification email. Sign in again to retry sending it.",
    language: "Language",
    saveLanguage: "Save language",
    savingLanguage: "Saving language…",
    languageSaved: "Your language has been saved.",
    languageError: "Your language could not be saved. Please try again.",
    showPassword: "Show or hide password",
    forgotPassword: "Forgot your password?",
    resetTitle: "Reset password",
    resetRequest: "Send reset link",
    resetSent:
      "If an account exists for this email, we will send a link. Check your inbox and try again if it does not arrive.",
    resetPassword: "New password",
    resetSubmit: "Save new password",
    resetSuccess: "Your password has been changed. Sign in again to continue.",
    resetError:
      "The link is invalid or expired, or the password could not be saved. Request a new link.",
    backToLogin: "Back to sign in",
    errors: {
      password_too_short: "The password must have at least 8 characters.",
      password_too_long: "The password must have at most 128 characters.",
      password_breached:
        "This password has appeared in a data breach. Choose another one.",
      customer_identity_exists:
        "A Customer account with this email already exists. Sign in to your account.",
      customer_credentials_invalid: "The email or password is incorrect.",
      customer_auth_unavailable: "We could not sign you in. Please try again.",
      customer_cart_transfer_failed:
        "You are signed in, but your basket could not be transferred. Try signing in again. Your basket has been kept.",
      customer_email_verification_required:
        "Verify your email before continuing to checkout.",
    },
  },
} as const
export type CustomerAuthCode = keyof typeof CUSTOMER_AUTH.en.errors

export const CUSTOMER_VERIFICATION = {
  da: {
    title: "Bekræft e-mail",
    verifying: "Bekræfter din e-mail…",
    success:
      "Din e-mail er bekræftet. Log ind for at vende tilbage til din kurv og fortsætte til betaling.",
    error:
      "Dette bekræftelseslink er ugyldigt eller udløbet. Log ind for at få en ny bekræftelsesmail.",
    signIn: "Gå til login",
  },
  en: {
    title: "Email verification",
    verifying: "Verifying your email...",
    success:
      "Your email is verified. Sign in to return to your basket and continue checkout.",
    error:
      "This verification link is invalid or has expired. Sign in to receive a new verification email.",
    signIn: "Go to sign in",
  },
} as const
