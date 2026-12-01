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
import { useTranslation } from 'react-i18next'

import {
  formatLatency,
  formatUptimePct,
} from '@/features/performance-metrics/lib/format'
import { toIntlLocale } from '@/i18n/languages'
import { formatCompactNumber, formatNumber } from '@/lib/format'

import type { MarketTotals } from '../lib/market-data'

export type MarketOverviewBarProps = {
  modelCount: number
  vendorCount: number
  totals: MarketTotals
}

type MarketStat = {
  label: string
  value: string
}

function MarketStatItem(props: MarketStat) {
  return (
    <div className='px-4 py-3 sm:px-5'>
      <dt className='text-muted-foreground text-[11px] font-medium tracking-wide uppercase'>
        {props.label}
      </dt>
      <dd className='mt-1 font-mono text-lg leading-none font-semibold tabular-nums sm:text-xl'>
        {props.value}
      </dd>
    </div>
  )
}

/**
 * Exchange-style overview strip for the market page. Catalogue counts come
 * from /api/pricing; the 24h aggregates come from /api/perf-metrics/summary
 * and are only rendered when that endpoint actually reported them.
 */
export function MarketOverviewBar(props: MarketOverviewBarProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const { totals } = props

  const stats: MarketStat[] = [
    {
      label: t('Models'),
      value: formatNumber(props.modelCount, locale),
    },
    {
      label: t('Vendors'),
      value: formatNumber(props.vendorCount, locale),
    },
  ]

  if (totals.requestCount != null) {
    stats.push({
      label: t('Requests (24h)'),
      value: formatCompactNumber(totals.requestCount, locale),
    })
  }
  if (totals.avgSuccessRate != null) {
    stats.push({
      label: t('Avg success rate (24h)'),
      value: formatUptimePct(totals.avgSuccessRate),
    })
  }
  if (totals.avgLatencyMs != null) {
    stats.push({
      label: t('Avg latency (24h)'),
      value: formatLatency(totals.avgLatencyMs),
    })
  }

  return (
    <section
      aria-label={t('Market overview')}
      className='bg-card/60 overflow-hidden rounded-xl border'
    >
      <dl className='grid grid-cols-2 divide-x sm:grid-cols-3 lg:grid-cols-5'>
        {stats.map((stat) => (
          <MarketStatItem key={stat.label} {...stat} />
        ))}
      </dl>
    </section>
  )
}
