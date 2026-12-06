import { formatRoundedAmount } from "../statement-api"

describe("formatRoundedAmount: DKK to the øre for reading (#330)", () => {
  it.each([
    {
      amount: "3188.726",
      expected: "DKK 3,188.73",
      reason: "EP: three decimals",
    },
    { amount: "0.005", expected: "DKK 0.01", reason: "BVA: half an øre" },
    { amount: "0.004", expected: "DKK 0.00", reason: "BVA: under half an øre" },
    { amount: "-0.004", expected: "DKK 0.00", reason: "BVA: zero has no sign" },
    { amount: "-359.62", expected: "−DKK 359.62", reason: "EP: negative" },
    {
      amount: "-10.00",
      expected: "−DKK 10.00",
      reason: "EP: ends in zeros, keeps its sign",
    },
    {
      amount: "9007199254740993.115",
      expected: "DKK 9,007,199,254,740,993.12",
      reason: "EP: beyond a binary float, rounded from the string",
    },
  ])("writes $amount as $expected ($reason)", ({ amount, expected }) => {
    expect(formatRoundedAmount(amount).replace(/ /g, " ")).toBe(expected)
  })
})
