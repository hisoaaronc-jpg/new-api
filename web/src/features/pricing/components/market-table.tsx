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
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  formatLatency,
  formatUptimePct,
  getSuccessRateColor,
  getSuccessRateTextClass,
} from '@/features/performance-metrics/lib/format'
import type { SuccessRatePoint } from '@/features/performance-metrics/types'
import { GrowthText } from '@/features/rankings/components/growth-text'
import { toIntlLocale } from '@/i18n/languages'
import { formatCompactNumber } from '@/lib/format'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

import { DEFAULT_PRICING_PAGE_SIZE, DEFAULT_TOKEN_UNIT } from '../constants'
import {
  sortMarketModels,
  type MarketModelPerf,
  type MarketSortDirection,
  type MarketSortKey,
} from '../lib/market-data'
import type { PricingModel, TokenUnit } from '../types'
import { ModelPriceCell } from './model-price-cell'

// ----------------------------------------------------------------------------
// Success-rate trend sparkline (24h, from /api/perf-metrics/summary)
// ----------------------------------------------------------------------------

function SuccessTrendSparkline(props: { series: SuccessRatePoint[] }) {
  const points = useMemo(
    () =>
      props.series
        .filter(
          (point) =>
            Number.isFinite(point.ts) &&
            Number.isFinite(point.success_rate) &&
            point.success_rate >= 0 &&
            point.success_rate <= 100
        )
        .sort((a, b) => a.ts - b.ts)
        .slice(-24),
    [props.series]
  )

  if (points.length < 2) {
    return <span className='text-muted-foreground'>—</span>
  }

  const width = 96
  const height = 28
  const stepX = width / (points.length - 1)
  const polyline = points
    .map(
      (point, index) =>
        `${(index * stepX).toFixed(1)},${(height - 3 - (point.success_rate / 100) * (height - 6)).toFixed(1)}`
    )
    .join(' ')
  const lastRate = points.at(-1)?.success_rate ?? 0

  return (
    <svg
      role='img'
      aria-hidden='true'
      viewBox={`0 0 ${width} ${height}`}
      className='h-7 w-24'
    >
      <polyline
        points={polyline}
        fill='none'
        strokeWidth='1.5'
        strokeLinejoin='round'
        strokeLinecap='round'
        style={{ stroke: getSuccessRateColor(lastRate) }}
      />
    </svg>
  )
}

// ----------------------------------------------------------------------------
// Sortable header
// ----------------------------------------------------------------------------

type SortableHeadProps = {
  label: string
  sortKey: MarketSortKey
  activeKey: MarketSortKey
  direction: MarketSortDirection
  onSort: (key: MarketSortKey) => void
  className?: string
}

function SortableHead(props: SortableHeadProps) {
  const isActive = props.activeKey === props.sortKey

  let Icon = ChevronsUpDown
  if (isActive && props.direction === 'asc') {
    Icon = ArrowUp
  } else if (isActive) {
    Icon = ArrowDown
  }

  let ariaSort: 'ascending' | 'descending' | undefined
  if (isActive) {
    ariaSort = props.direction === 'asc' ? 'ascending' : 'descending'
  }

  return (
    <TableHead className={props.className}>
      <button
        type='button'
        onClick={() => props.onSort(props.sortKey)}
        aria-sort={ariaSort}
        className={cn(
          'hover:text-foreground inline-flex items-center gap-1 text-xs font-medium',
          isActive ? 'text-foreground' : 'text-muted-foreground'
        )}
      >
        {props.label}
        <Icon className='size-3.5' aria-hidden='true' />
      </button>
    </TableHead>
  )
}

// ----------------------------------------------------------------------------
// Market table
// ----------------------------------------------------------------------------

export type MarketTableProps = {
  models: PricingModel[]
  perfByModel: Map<string, MarketModelPerf>
  growthByModel: Map<string, number>
  priceRate?: number
  usdExchangeRate?: number
  tokenUnit?: TokenUnit
  showRechargePrice?: boolean
  selectedGroup?: string
  onModelClick?: (modelName: string) => void
}

export function MarketTable(props: MarketTableProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const tokenUnit = props.tokenUnit ?? DEFAULT_TOKEN_UNIT
  const [sortKey, setSortKey] = useState<MarketSortKey>('requests')
  const [sortDirection, setSortDirection] =
    useState<MarketSortDirection>('desc')
  const [page, setPage] = useState(1)

  useEffect(() => {
    setPage(1)
  }, [props.models, sortKey, sortDirection])

  const sortedModels = useMemo(
    () =>
      sortMarketModels(
        props.models,
        props.perfByModel,
        props.growthByModel,
        sortKey,
        sortDirection
      ),
    [
      props.models,
      props.perfByModel,
      props.growthByModel,
      sortKey,
      sortDirection,
    ]
  )

  const pageSize = DEFAULT_PRICING_PAGE_SIZE
  const totalPages = Math.max(1, Math.ceil(sortedModels.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const pagedModels = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return sortedModels.slice(start, start + pageSize)
  }, [sortedModels, currentPage, pageSize])

  const handleSort = (key: MarketSortKey) => {
    if (key === sortKey) {
      setSortDirection((current) => (current === 'asc' ? 'desc' : 'asc'))
      return
    }
    setSortKey(key)
    setSortDirection(key === 'name' || key === 'latency' ? 'asc' : 'desc')
  }

  return (
    <div className='space-y-4'>
      <div className='overflow-x-auto rounded-xl border'>
        <Table>
          <TableHeader>
            <TableRow className='hover:bg-transparent'>
              <TableHead className='text-muted-foreground w-10 text-xs font-medium'>
                #
              </TableHead>
              <SortableHead
                label={t('Model')}
                sortKey='name'
                activeKey={sortKey}
                direction={sortDirection}
                onSort={handleSort}
              />
              <TableHead className='text-muted-foreground text-xs font-medium'>
                {t('Vendor')}
              </TableHead>
              <TableHead className='text-muted-foreground text-xs font-medium'>
                {t('Price')}
              </TableHead>
              <SortableHead
                label={t('Requests (24h)')}
                sortKey='requests'
                activeKey={sortKey}
                direction={sortDirection}
                onSort={handleSort}
                className='text-right'
              />
              <SortableHead
                label={t('Success rate (24h)')}
                sortKey='successRate'
                activeKey={sortKey}
                direction={sortDirection}
                onSort={handleSort}
                className='text-right'
              />
              <SortableHead
                label={t('Average latency')}
                sortKey='latency'
                activeKey={sortKey}
                direction={sortDirection}
                onSort={handleSort}
                className='text-right'
              />
              <TableHead className='text-muted-foreground text-xs font-medium'>
                {t('Trend (24h)')}
              </TableHead>
              <SortableHead
                label={t('Volume change (today)')}
                sortKey='growth'
                activeKey={sortKey}
                direction={sortDirection}
                onSort={handleSort}
                className='text-right'
              />
            </TableRow>
          </TableHeader>
          <TableBody>
            {pagedModels.map((model, index) => {
              const perf = props.perfByModel.get(model.model_name)
              const growth = props.growthByModel.get(model.model_name)
              const modelIconKey = model.icon || model.vendor_icon
              const modelIcon = modelIconKey
                ? getLobeIcon(modelIconKey, 14)
                : null
              const vendorIcon = model.vendor_icon
                ? getLobeIcon(model.vendor_icon, 12)
                : null
              const rank = (currentPage - 1) * pageSize + index + 1

              return (
                <TableRow
                  key={model.id ?? model.model_name}
                  className='hover:bg-muted/30 cursor-pointer transition-colors'
                  onClick={() => props.onModelClick?.(model.model_name)}
                >
                  <TableCell className='text-muted-foreground font-mono text-xs tabular-nums'>
                    {rank}
                  </TableCell>
                  <TableCell>
                    <div className='flex max-w-full min-w-0 items-center gap-2'>
                      {modelIcon}
                      <span className='truncate font-mono text-sm font-medium'>
                        {model.model_name}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    {model.vendor_name ? (
                      <span className='inline-flex items-center gap-1.5'>
                        {vendorIcon}
                        <StatusBadge
                          label={model.vendor_name}
                          autoColor={model.vendor_name}
                          size='sm'
                          copyable={false}
                        />
                      </span>
                    ) : (
                      <span className='text-muted-foreground/50 text-xs'>
                        —
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <ModelPriceCell
                      model={model}
                      options={{
                        tokenUnit,
                        priceRate: props.priceRate,
                        usdExchangeRate: props.usdExchangeRate,
                        showRechargePrice: props.showRechargePrice,
                        selectedGroup: props.selectedGroup,
                      }}
                    />
                  </TableCell>
                  <TableCell className='text-right font-mono text-sm tabular-nums'>
                    {perf?.requestCount != null
                      ? formatCompactNumber(perf.requestCount, locale)
                      : '—'}
                  </TableCell>
                  <TableCell className='text-right font-mono text-sm tabular-nums'>
                    {perf?.successRate != null ? (
                      <span
                        className={getSuccessRateTextClass(perf.successRate)}
                      >
                        {formatUptimePct(perf.successRate)}
                      </span>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell className='text-right font-mono text-sm tabular-nums'>
                    {perf?.avgLatencyMs != null
                      ? formatLatency(perf.avgLatencyMs)
                      : '—'}
                  </TableCell>
                  <TableCell>
                    <SuccessTrendSparkline series={perf?.successSeries ?? []} />
                  </TableCell>
                  <TableCell className='text-right'>
                    {growth != null ? (
                      <GrowthText value={growth} />
                    ) : (
                      <span className='text-muted-foreground'>—</span>
                    )}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>

      {totalPages > 1 && (
        <div className='text-muted-foreground flex flex-col items-center justify-between gap-3 px-1 text-sm sm:flex-row'>
          <p>
            {t('Page {{current}} of {{total}}', {
              current: currentPage,
              total: totalPages,
            })}
          </p>
          <div className='flex items-center gap-2'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={currentPage <= 1}
              className='gap-1.5'
            >
              <ChevronLeft className='size-4' />
              {t('Previous page')}
            </Button>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() =>
                setPage((current) => Math.min(totalPages, current + 1))
              }
              disabled={currentPage >= totalPages}
              className='gap-1.5'
            >
              {t('Next page')}
              <ChevronRight className='size-4' />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
