import { httpStatus } from "@dtc/logging"
import { getOrSetCart } from "@lib/data/cart"
import { getCartId } from "@lib/data/cookies"
import { logUpstreamFailure } from "@lib/logger"
import { NextResponse } from "next/server"

/**
 * Opens the Customer's basket before the first dish is added (#266). Setting
 * the cart cookie in a server action makes Next.js render the whole menu again
 * in the action's answer; a Route Handler sets it without a render, so the
 * add that follows changes no cookie. A basket that already has a cookie is
 * left as it is: the add itself replaces a cart the backend no longer has.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ countryCode: string }> },
) {
  if (await getCartId()) return new NextResponse(null, { status: 204 })
  const { countryCode } = await params
  try {
    await getOrSetCart(countryCode)
  } catch (error) {
    logUpstreamFailure({ status: httpStatus(error) })
    return new NextResponse(null, { status: 503 })
  }
  return new NextResponse(null, { status: 204 })
}
