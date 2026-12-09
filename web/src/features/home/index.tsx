/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { PublicLayout } from '@/components/layout'
import { PricingContent } from '@/features/pricing/components/pricing-content'

/**
 * The home page is the public face of the token exchange: it renders the
 * same storefront composition as the pricing route (exchange masthead,
 * market overview and table, supplier ratings, task packages) so anonymous
 * and signed-in visitors land on the exchange, not a separate landing
 * page. Server-configured custom home content is intentionally no longer
 * rendered here; the storefront is the home page.
 *
 * DIAGNOSTIC: Footer temporarily not rendered while bisecting the home
 * page error-boundary crash (it is the only subtree the home route renders
 * that /pricing does not).
 */
export function Home() {
  return (
    <PublicLayout showMainContainer={false}>
      <PricingContent />
    </PublicLayout>
  )
}
