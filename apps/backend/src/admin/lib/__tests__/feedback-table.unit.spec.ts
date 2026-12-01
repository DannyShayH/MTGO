import { viewSubjects, type FeedbackSubject } from "../feedback-table"

const subject = (
  name: string,
  {
    average = null,
    count = 0,
    delivered_orders = count,
    is_active = true,
  }: Partial<FeedbackSubject>,
): FeedbackSubject => ({
  id: `rest_${name}`,
  name,
  is_active,
  average,
  count,
  distribution: {},
  delivered_orders,
})

/** A–Z by name, as `GET /admin/feedback/statistics` returns them. */
const ROWS = [
  subject("Burger Bar", { average: 4.5, count: 2, delivered_orders: 10 }),
  subject("Curry House", { delivered_orders: 3 }),
  subject("Pizzeria", { average: 2.1, count: 30, delivered_orders: 40 }),
  subject("Sushi", { average: 4.8, count: 12, delivered_orders: 15 }),
  subject("Taco Shop", {
    average: 3,
    count: 6,
    delivered_orders: 8,
    is_active: false,
  }),
]
const VIEW = {
  sorting: { id: "average", desc: true },
  search: "",
  filtering: {},
  pagination: { pageIndex: 0, pageSize: 20 },
}
const names = (result: ReturnType<typeof viewSubjects>) =>
  result.rows.map((row) => row.name)

/** Equal Averages, listed in neither tie-break order. */
const TIED = [
  subject("Fewer B", { average: 4, count: 3 }),
  subject("More", { average: 4, count: 9 }),
  subject("Fewer A", { average: 4, count: 3 }),
]

describe("viewSubjects: the Feedback tables sorted, searched, filtered and paged in the browser (#290)", () => {
  it.each([
    {
      rows: ROWS,
      sorting: { id: "average", desc: true },
      expected: ["Sushi", "Burger Bar", "Taco Shop", "Pizzeria", "Curry House"],
      reason: "default: highest Average first, No ratings last",
    },
    {
      rows: ROWS,
      sorting: { id: "average", desc: false },
      expected: ["Pizzeria", "Taco Shop", "Burger Bar", "Sushi", "Curry House"],
      reason: "Lowest first: lowest real Average first, No ratings still last",
    },
    {
      rows: TIED,
      sorting: { id: "average", desc: true },
      expected: ["More", "Fewer A", "Fewer B"],
      reason: "tie on Average: more Ratings, then name (highest first)",
    },
    {
      rows: TIED,
      sorting: { id: "average", desc: false },
      expected: ["More", "Fewer A", "Fewer B"],
      reason: "tie on Average: same tie-break when lowest first",
    },
    {
      rows: ROWS,
      sorting: { id: "count", desc: true },
      expected: ["Pizzeria", "Sushi", "Taco Shop", "Burger Bar", "Curry House"],
      reason: "Ratings, highest first",
    },
    {
      rows: ROWS,
      sorting: { id: "count", desc: false },
      expected: ["Curry House", "Burger Bar", "Taco Shop", "Sushi", "Pizzeria"],
      reason: "Ratings, lowest first: 0 ratings is a real count",
    },
    {
      rows: ROWS,
      sorting: { id: "delivered_orders", desc: true },
      expected: ["Pizzeria", "Sushi", "Burger Bar", "Taco Shop", "Curry House"],
      reason: "Delivered Orders, highest first",
    },
    {
      rows: ROWS,
      sorting: { id: "name", desc: false },
      expected: ["Burger Bar", "Curry House", "Pizzeria", "Sushi", "Taco Shop"],
      reason: "Name A–Z",
    },
    {
      rows: ROWS,
      sorting: { id: "name", desc: true },
      expected: ["Taco Shop", "Sushi", "Pizzeria", "Curry House", "Burger Bar"],
      reason: "Name Z–A",
    },
  ])("sorts: $reason", ({ rows, sorting, expected }) => {
    expect(names(viewSubjects(rows, { ...VIEW, sorting }))).toEqual(expected)
  })

  it.each([
    {
      search: "  sHo ",
      expected: ["Taco Shop"],
      reason: "EP: part of a name, any case, spaces trimmed",
    },
    {
      search: "   ",
      expected: ["Sushi", "Burger Bar", "Taco Shop", "Pizzeria", "Curry House"],
      reason: "EP: only spaces searches nothing",
    },
    { search: "kebab", expected: [], reason: "EP: no match" },
  ])("searches by name ($reason)", ({ search, expected }) => {
    const result = viewSubjects(ROWS, { ...VIEW, search })
    expect(names(result)).toEqual(expected)
    expect(result.count).toBe(expected.length)
  })

  it.each([
    { filtering: { average: "rated" }, expected: 4, reason: "Has ratings" },
    { filtering: { average: "unrated" }, expected: 1, reason: "No ratings" },
    { filtering: { is_active: "active" }, expected: 4, reason: "Active" },
    { filtering: { is_active: "inactive" }, expected: 1, reason: "Inactive" },
    {
      filtering: { count: "1" },
      expected: 4,
      reason: "BVA: 1+ hides only 0 ratings",
    },
    {
      filtering: { count: "5" },
      expected: 3,
      reason: "BVA: 5+ hides 2 ratings, keeps 6",
    },
    {
      filtering: { count: "6" },
      expected: 3,
      reason: "BVA: exactly the minimum is kept",
    },
    {
      filtering: { count: "7" },
      expected: 2,
      reason: "BVA: one below the minimum is hidden",
    },
    { filtering: { count: "20" }, expected: 1, reason: "EP: 20+" },
    {
      filtering: { count: "5", is_active: "active" },
      expected: 2,
      reason: "EP: filters combine",
    },
  ])("filters: $reason", ({ filtering, expected }) => {
    expect(viewSubjects(ROWS, { ...VIEW, filtering }).count).toBe(expected)
  })

  it("shows one page of 20 and counts every match", () => {
    const many = Array.from({ length: 45 }, (_, i) =>
      subject(`Restaurant ${String(i).padStart(2, "0")}`, {
        average: 5 - i / 10,
        count: 3,
      }),
    )
    const result = viewSubjects(many, {
      ...VIEW,
      pagination: { pageIndex: 2, pageSize: 20 },
    })
    expect(names(result)).toEqual([
      "Restaurant 40",
      "Restaurant 41",
      "Restaurant 42",
      "Restaurant 43",
      "Restaurant 44",
    ])
    expect(result.count).toBe(45)
  })
})
