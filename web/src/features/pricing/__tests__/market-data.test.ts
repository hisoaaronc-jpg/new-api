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
import { describe, expect, test } from 'vitest'

import type { PerfSummaryAllData } from '@/features/performance-metrics/types'
import type { ModelRanking } from '@/features/rankings/types'

import {
  buildGrowthByModel,
  buildPerfByModel,
  computeMarketTotals,
  sortMarketModels,
} from '../lib/market-data'
import type { PricingModel } from '../types'

function pricingModel(modelName: string): PricingModel {
  return {
    id: 1,
    model_name: modelName,
    quota_type: 0,
    model_ratio: 1,
    completion_ratio: 1,
    enable_groups: ['default'],
  }
}

const perfPayload: PerfSummaryAllData['data'] = {
  summary: { avg_latency_ms: 800, success_rate: 97.5, avg_tps: 42 },
  models: [
    {
      model_name: 'alpha',
      avg_latency_ms: 500,
      success_rate: 99,
      avg_tps: 50,
      request_count: 1200,
    },
    {
      model_name: 'beta',
      avg_latency_ms: 1100,
      success_rate: 96,
      avg_tps: 34,
      request_count: 300,
    },
    {
      model_name: 'gamma',
      avg_latency_ms: 0,
      success_rate: 0,
      avg_tps: 0,
      // request_count intentionally absent: backend did not report it.
    },
  ],
  recent_success_series: {
    alpha: [
      { ts: 1, success_rate: 98 },
      { ts: 2, success_rate: 99 },
    ],
  },
}

describe('buildPerfByModel', () => {
  test('keeps reported metrics and merges the recent success series', () => {
    const perfByModel = buildPerfByModel(perfPayload)

    expect(perfByModel.get('alpha')).toMatchObject({
      requestCount: 1200,
      successRate: 99,
      avgLatencyMs: 500,
      successSeries: [
        { ts: 1, success_rate: 98 },
        { ts: 2, success_rate: 99 },
      ],
    })
    expect(perfByModel.get('gamma')?.requestCount).toBeUndefined()
  })

  test('returns an empty map when the endpoint reported nothing', () => {
    expect(buildPerfByModel(undefined).size).toBe(0)
  })
})

describe('computeMarketTotals', () => {
  test('sums reported request counts and reuses the summary aggregates', () => {
    expect(computeMarketTotals(perfPayload)).toEqual({
      requestCount: 1500,
      activeModelCount: 2,
      avgSuccessRate: 97.5,
      avgLatencyMs: 800,
    })
  })

  test('leaves the request total null when no model reported a count', () => {
    const totals = computeMarketTotals({ models: [] })
    expect(totals.requestCount).toBeNull()
    expect(totals.avgSuccessRate).toBeNull()
  })
})

describe('buildGrowthByModel', () => {
  test('maps finite growth values by model name', () => {
    const rankings = [
      { model_name: 'alpha', growth_pct: 12.5 },
      { model_name: 'beta', growth_pct: Number.NaN },
    ] as ModelRanking[]

    const growthByModel = buildGrowthByModel(rankings)
    expect(growthByModel.get('alpha')).toBe(12.5)
    expect(growthByModel.has('beta')).toBe(false)
  })
})

describe('sortMarketModels', () => {
  const models = [
    pricingModel('beta'),
    pricingModel('alpha'),
    pricingModel('gamma'),
  ]
  const perfByModel = buildPerfByModel(perfPayload)
  const growthByModel = new Map<string, number>()

  test('sorts by 24h requests descending with data-less models last', () => {
    const sorted = sortMarketModels(
      models,
      perfByModel,
      growthByModel,
      'requests',
      'desc'
    )
    expect(sorted.map((m) => m.model_name)).toEqual(['alpha', 'beta', 'gamma'])
  })

  test('keeps data-less models last when sorting ascending by latency', () => {
    const sorted = sortMarketModels(
      models,
      perfByModel,
      growthByModel,
      'latency',
      'asc'
    )
    expect(sorted.map((m) => m.model_name)).toEqual(['alpha', 'beta', 'gamma'])
  })
})
