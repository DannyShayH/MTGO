/** An amount as Medusa stores it (not in minor units), in the Admin's en-GB format. */
export const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amount)
