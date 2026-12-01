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
import type {
  PerfModelSummary,
  PerfSummaryAllData,
  SuccessRatePoint,
} from '@/features/performance-metrics/types'
import type { ModelRanking } from '@/features/rankings/types'

import type { PricingModel } from '../types'

// ----------------------------------------------------------------------------
// Market data shaping
// ----------------------------------------------------------------------------
// Pure helpers that merge the existing pricing catalogue with the two
// existing market data sources:
//   - GET /api/perf-metrics/summary (per-model 24h requests, success rate,
//     latency and the recent success-rate series)
//   - GET /api/rankings?period=today (per-model token volume growth)
// Nothing here invents numbers: a metric that the backend did not report
// stays undefined and the UI renders a dash for it.

export type MarketModelPerf = {
  requestCount?: number
  successRate?: number
  avgLatencyMs?: number
  avgTps?: number
  successSeries: SuccessRatePoint[]
}

export type MarketTotals = {
  /** Sum of per-model request counts; null when no model reported one. */
  requestCount: number | null
  /** Models with at least one request in the window. */
  activeModelCount: number
  avgSuccessRate: number | null
  avgLatencyMs: number | null
}

type PerfSummaryPayload = PerfSummaryAllData['data'] | undefined

function finiteOrUndefined(value: number | undefined): number | undefined {
  return value != null && Number.isFinite(value) ? value : undefined
}

export function buildPerfByModel(
  data: PerfSummaryPayload
): Map<string, MarketModelPerf> {
  const map = new Map<string, MarketModelPerf>()
  if (!data) return map

  const seriesByModel = data.recent_success_series ?? {}
  const summaries: PerfModelSummary[] = data.models ?? []

  for (const summary of summaries) {
    const avgLatencyMs = finiteOrUndefined(summary.avg_latency_ms)
    map.set(summary.model_name, {
      requestCount: finiteOrUndefined(summary.request_count),
      successRate: finiteOrUndefined(summary.success_rate),
      // A zero latency means no request was measured in the window; keep it
      // undefined so the UI shows a dash instead of a fake 0ms.
      avgLatencyMs:
        avgLatencyMs != null && avgLatencyMs > 0 ? avgLatencyMs : undefined,
      avgTps: finiteOrUndefined(summary.avg_tps),
      successSeries:
        seriesByModel[summary.model_name] ??
        summary.recent_success_series ??
        [],
    })
  }

  // The summary payload may carry recent series for models that have no
  // aggregate row; keep the series so the trend column can still render.
  for (const [modelName, series] of Object.entries(seriesByModel)) {
    if (!map.has(modelName)) {
      map.set(modelName, { successSeries: series })
    }
  }

  return map
}

export function buildGrowthByModel(
  rankings: ModelRanking[] | undefined
): Map<string, number> {
  const map = new Map<string, number>()
  for (const ranking of rankings ?? []) {
    const growth = finiteOrUndefined(ranking.growth_pct)
    if (growth != null) {
      map.set(ranking.model_name, growth)
    }
  }
  return map
}

export function computeMarketTotals(data: PerfSummaryPayload): MarketTotals {
  const summaries = data?.models ?? []
  let requestCount: number | null = null
  let activeModelCount = 0

  for (const summary of summaries) {
    const count = finiteOrUndefined(summary.request_count)
    if (count != null) {
      requestCount = (requestCount ?? 0) + count
      if (count > 0) activeModelCount += 1
    }
  }

  return {
    requestCount,
    activeModelCount,
    avgSuccessRate: finiteOrUndefined(data?.summary?.success_rate) ?? null,
    avgLatencyMs: finiteOrUndefined(data?.summary?.avg_latency_ms) ?? null,
  }
}

// ----------------------------------------------------------------------------
// Market sorting
// ----------------------------------------------------------------------------

export type MarketSortKey =
  | 'requests'
  | 'successRate'
  | 'latency'
  | 'growth'
  | 'name'
export type MarketSortDirection = 'asc' | 'desc'

function marketSortValue(
  model: PricingModel,
  key: MarketSortKey,
  perfByModel: Map<string, MarketModelPerf>,
  growthByModel: Map<string, number>
): number | undefined {
  const perf = perfByModel.get(model.model_name)
  switch (key) {
    case 'requests':
      return perf?.requestCount
    case 'successRate':
      return perf?.successRate
    case 'latency':
      return perf?.avgLatencyMs
    case 'growth':
      return growthByModel.get(model.model_name)
    case 'name':
      return undefined
  }
}

export function sortMarketModels(
  models: PricingModel[],
  perfByModel: Map<string, MarketModelPerf>,
  growthByModel: Map<string, number>,
  key: MarketSortKey,
  direction: MarketSortDirection
): PricingModel[] {
  const factor = direction === 'asc' ? 1 : -1
  return [...models].sort((a, b) => {
    if (key === 'name') {
      return factor * a.model_name.localeCompare(b.model_name)
    }
    const aValue = marketSortValue(a, key, perfByModel, growthByModel)
    const bValue = marketSortValue(b, key, perfByModel, growthByModel)
    // Models without data always sink to the bottom, in both directions.
    if (aValue == null && bValue == null) {
      return a.model_name.localeCompare(b.model_name)
    }
    if (aValue == null) return 1
    if (bValue == null) return -1
    if (aValue !== bValue) return factor * (aValue - bValue)
    return a.model_name.localeCompare(b.model_name)
  })
}
