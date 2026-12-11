import { isDishErrorCode, type DishErrorCode } from "@dtc/i18n"
import { bodyField } from "./body-field.ts"

export type CreateDish = {
  request_id: string
  category_id: string
  name: { da: string; en: string }
  price: string
  allergens: AllergenDeclaration | null
  food_labels: FoodLabelDeclaration
}
export type AllergenDeclaration =
  | { status: "unknown" }
  | {
      status: "supplied"
      contains: { allergen_id: string; detail_ids: string[] }[]
      may_contain: { allergen_id: string; detail_ids: string[] }[]
      none_declared: boolean
    }
export type EditDish = {
  request_id: string
  revision: number
  name: { da: string; en: string }
  description: { da: string; en: string } | null
  price: string
  allergens: AllergenDeclaration
  food_labels: FoodLabelDeclaration
}
export type FoodLabelDeclaration = {
  food_label_id: string
  state: "yes" | "no" | "unknown"
}[]
export type StaffDish = {
  id: string
  photo?: { url: string } | null
  revision: number
  is_sold_out: boolean
  name: { da: string; en: string }
  description: { da: string; en: string } | null
  price: { amount: number; currency_code: "dkk" }
  allergens: AllergenDeclaration
  food_labels: FoodLabelDeclaration
}
export type DishAvailability = {
  request_id: string
  revision: number
  is_sold_out: boolean
}
export type StaffMenu = {
  categories: {
    id: string
    name: { da: string; en: string }
    dishes: StaffDish[]
  }[]
}

/** The backend route of a Restaurant's dishes, or of one of them. */
export function dishesPath(restaurantId: string, dishId?: string): string {
  const dishes = `/partner/restaurants/${encodeURIComponent(restaurantId)}/dishes`
  return dishId ? `${dishes}/${encodeURIComponent(dishId)}` : dishes
}

/**
 * What a refused dish request tells the form: a known code, and the dish as
 * it is now when a colleague changed it first.
 */
export function dishRefusalOf(body: unknown): {
  error: DishErrorCode
  dish: StaffDish | undefined
} {
  const code = bodyField(body, "code")
  return {
    error: isDishErrorCode(code) ? code : "unknown_error",
    dish: bodyField(body, "dish") as StaffDish | undefined,
  }
}

export const isStaffMenu = (body: unknown): body is StaffMenu =>
  Array.isArray(bodyField(body, "categories"))
