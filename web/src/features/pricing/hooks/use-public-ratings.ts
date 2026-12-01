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
import { useQuery } from '@tanstack/react-query'

import { getPublicRatings } from '../api'
import type { PublicChannelRating } from '../types'

/**
 * Public supplier ratings for the storefront section of the market page.
 * The endpoint is anonymous-safe; failures degrade to an empty list so a
 * signed-out visitor never sees an error toast or a sign-in prompt here.
 */
export function usePublicRatings(): {
  ratings: PublicChannelRating[]
  isLoading: boolean
} {
  const query = useQuery({
    queryKey: ['public-ratings'],
    queryFn: async () => {
      const res = await getPublicRatings()
      return res.success ? (res.data ?? []) : []
    },
    staleTime: 5 * 60 * 1000,
    retry: false,
    meta: { errorToast: false },
  })

  return { ratings: query.data ?? [], isLoading: query.isLoading }
}
