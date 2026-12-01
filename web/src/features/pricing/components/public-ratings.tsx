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

import { Badge } from '@/components/ui/badge'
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
} from '@/features/performance-metrics/lib/format'
import { toIntlLocale } from '@/i18n/languages'
import { formatCompactNumber } from '@/lib/format'

import { usePublicRatings } from '../hooks/use-public-ratings'
import type { PublicChannelRating } from '../types'

function gradeVariant(
  grade: string
): 'default' | 'secondary' | 'outline' | 'destructive' {
  switch (grade) {
    case 'S':
    case 'A':
      return 'default'
    case 'B':
      return 'secondary'
    case 'D':
      return 'destructive'
    default:
      return 'outline'
  }
}

function PublicRatingRow(props: {
  rating: PublicChannelRating
  locale: string | undefined
}) {
  const { t } = useTranslation()
  const rating = props.rating

  return (
    <TableRow>
      <TableCell className='font-medium'>{rating.alias}</TableCell>
      <TableCell>
        <Badge variant={gradeVariant(rating.grade)}>{rating.grade}</Badge>
      </TableCell>
      <TableCell className='font-mono tabular-nums'>
        {rating.credit_score.toFixed(1)}
      </TableCell>
      <TableCell className='font-mono tabular-nums'>
        {formatUptimePct(rating.success_rate)}
      </TableCell>
      <TableCell className='font-mono tabular-nums'>
        {formatLatency(rating.avg_latency_ms)}
      </TableCell>
      <TableCell className='font-mono tabular-nums'>
        {formatCompactNumber(rating.request_count, props.locale)}
        <span className='text-muted-foreground ml-1 text-xs'>
          {t('last {{days}} days', {
            days: Math.round(rating.window_hours / 24),
          })}
        </span>
      </TableCell>
    </TableRow>
  )
}

/**
 * Public supplier credit section under the market table. Data comes from
 * the anonymous /api/rating/public endpoint, which only ever exposes a
 * supplier line's public alias and its earned metrics.
 */
export function PublicRatings() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const { ratings, isLoading } = usePublicRatings()

  const renderBody = () => {
    if (isLoading) {
      return (
        <div className='space-y-2 px-4 py-5' aria-hidden>
          <div className='bg-muted h-4 w-2/3 animate-pulse rounded' />
          <div className='bg-muted h-4 w-1/2 animate-pulse rounded' />
        </div>
      )
    }
    if (ratings.length === 0) {
      return (
        <p className='text-muted-foreground px-4 py-5 text-sm'>
          {t(
            'Supplier ratings are published once a line accumulates enough live traffic.'
          )}
        </p>
      )
    }
    return (
      <div className='overflow-x-auto'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('Supplier')}</TableHead>
              <TableHead>{t('Grade')}</TableHead>
              <TableHead>{t('Credit Score')}</TableHead>
              <TableHead>{t('Success Rate')}</TableHead>
              <TableHead>{t('Avg Latency')}</TableHead>
              <TableHead>{t('Requests')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ratings.map((rating) => (
              <PublicRatingRow
                key={rating.alias}
                rating={rating}
                locale={locale}
              />
            ))}
          </TableBody>
        </Table>
      </div>
    )
  }

  return (
    <section aria-label={t('Supplier Ratings')}>
      <h2 className='text-lg font-semibold tracking-tight sm:text-xl'>
        {t('Supplier Ratings')}
      </h2>
      <p className='text-muted-foreground/80 mt-1 text-sm'>
        {t(
          'Credit scores are computed from live traffic: success rate, latency, stability and error mix.'
        )}
      </p>

      <div className='bg-card/60 mt-4 overflow-hidden rounded-xl border'>
        {renderBody()}
      </div>
    </section>
  )
}
