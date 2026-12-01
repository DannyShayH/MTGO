import { Button } from "@medusajs/ui"
import { Link } from "react-router-dom"

export function StatementLink({
  restaurantId,
}: Readonly<{ restaurantId: string }>) {
  return (
    <Button asChild variant="secondary" size="small">
      <Link to={`/restaurants/${restaurantId}/statements`}>Statements</Link>
    </Button>
  )
}
