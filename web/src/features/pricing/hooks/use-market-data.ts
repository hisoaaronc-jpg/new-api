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
import { useMemo } from 'react'

import { getPerfMetricsSummary } from '@/features/performance-metrics/api'
import { useRankings } from '@/features/rankings/hooks/use-rankings'
import { requireServerSuccess } from '@/lib/server-error-message'

import {
  buildGrowthByModel,
  buildPerfByModel,
  computeMarketTotals,
  type MarketModelPerf,
  type MarketTotals,
} from '../lib/market-data'

export type MarketData = {
  perfByModel: Map<string, MarketModelPerf>
  growthByModel: Map<string, number>
  totals: MarketTotals
  isLoading: boolean
}

/**
 * Market metrics for the pricing page, sourced only from existing
 * endpoints: the 24h performance summary and today's rankings snapshot.
 * Failures degrade to empty maps so the catalogue still renders.
 */
export function useMarketData(): MarketData {
  const perfQuery = useQuery({
    queryKey: ['market-perf-summary', 24],
    queryFn: async () => requireServerSuccess(await getPerfMetricsSummary(24)),
    staleTime: 60 * 1000,
    retry: false,
  })
  const rankingsQuery = useRankings('today')

  const perfByModel = useMemo(
    () => buildPerfByModel(perfQuery.data?.data),
    [perfQuery.data]
  )
  const growthByModel = useMemo(
    () => buildGrowthByModel(rankingsQuery.data?.data?.models),
    [rankingsQuery.data]
  )
  const totals = useMemo(
    () => computeMarketTotals(perfQuery.data?.data),
    [perfQuery.data]
  )

  return {
    perfByModel,
    growthByModel,
    totals,
    isLoading: perfQuery.isLoading,
  }
}
