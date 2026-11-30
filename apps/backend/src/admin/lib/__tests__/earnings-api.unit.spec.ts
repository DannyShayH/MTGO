import { monthBodyView } from "../earnings-api"

describe("monthBodyView: what the Earnings month shows while it loads (#287)", () => {
  it.each([
    {
      isPending: true,
      isNotFound: false,
      isError: true,
      shownMonth: undefined,
      expected: "skeleton",
      reason: "DT R1: nothing read yet; pending wins over an error",
    },
    {
      isPending: false,
      isNotFound: true,
      isError: true,
      shownMonth: "2026-10",
      expected: "not_found",
      reason:
        "DT R2: no earnings that month, even with that month's figures held",
    },
    {
      isPending: false,
      isNotFound: false,
      isError: true,
      shownMonth: "2026-09",
      expected: "failed",
      reason: "DT R3: the read failed; a retry, never another month's figures",
    },
    {
      isPending: false,
      isNotFound: false,
      isError: false,
      shownMonth: "2026-09",
      expected: "skeleton",
      reason: "DT R4: another month's figures are held while this month loads",
    },
    {
      isPending: false,
      isNotFound: false,
      isError: false,
      shownMonth: "2026-10",
      expected: "figures",
      reason:
        "DT R5: this month's figures, kept while another page of its table loads",
    },
  ])("$reason", ({ expected, ...read }) => {
    expect(monthBodyView("2026-10", read)).toBe(expected)
  })
})
