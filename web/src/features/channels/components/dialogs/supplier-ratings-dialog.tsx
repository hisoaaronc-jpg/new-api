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
import { Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { getChannelRatings } from '../../api'
import type { ChannelRating } from '../../types'

type SupplierRatingsDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

function gradeVariant(grade: string): 'default' | 'secondary' | 'outline' | 'destructive' {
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

function RatingRow(props: { rating: ChannelRating; locale: string | undefined }) {
  const { t } = useTranslation()
  const rating = props.rating
  const errors =
    rating.client_error_count +
    rating.rate_limit_count +
    rating.server_error_count +
    rating.network_error_count +
    rating.unknown_error_count
  return (
    <TableRow>
      <TableCell>
        <div className='font-medium'>{rating.channel_name}</div>
        <div className='text-muted-foreground text-xs'>#{rating.channel_id}</div>
      </TableCell>
      <TableCell>{rating.public_alias || '—'}</TableCell>
      <TableCell>
        {rating.credit_score === null
          ? '—'
          : formatNumber(rating.credit_score, props.locale)}
      </TableCell>
      <TableCell>
        <Badge variant={gradeVariant(rating.grade)}>
          {rating.grade === 'N/A' ? t('N/A') : rating.grade}
        </Badge>
      </TableCell>
      <TableCell>
        {rating.request_count > 0
          ? `${formatNumber(rating.success_rate, props.locale)}%`
          : '—'}
      </TableCell>
      <TableCell>
        {rating.request_count > 0
          ? `${formatNumber(rating.avg_latency_ms, props.locale)} ms`
          : '—'}
      </TableCell>
      <TableCell>{formatNumber(rating.request_count, props.locale)}</TableCell>
      <TableCell>
        {errors > 0
          ? t('{{client}} client / {{rate}} rate limit / {{server}} server / {{network}} network / {{unknown}} unknown', {
              client: rating.client_error_count,
              rate: rating.rate_limit_count,
              server: rating.server_error_count,
              network: rating.network_error_count,
              unknown: rating.unknown_error_count,
            })
          : '—'}
      </TableCell>
    </TableRow>
  )
}

export function SupplierRatingsDialog(props: SupplierRatingsDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const { data, isLoading, isError } = useQuery({
    queryKey: ['channel-ratings'],
    queryFn: async () => {
      const res = await getChannelRatings()
      if (!res.success) {
        throw new Error(res.message || t('Failed to load supplier ratings'))
      }
      return res.data ?? []
    },
    enabled: props.open,
  })

  let content: React.ReactNode
  if (isLoading) {
    content = (
      <div className='flex items-center justify-center py-10'>
        <Loader2 className='h-6 w-6 animate-spin' />
      </div>
    )
  } else if (isError) {
    content = (
      <p className='text-muted-foreground py-6 text-center text-sm'>
        {t('Failed to load supplier ratings')}
      </p>
    )
  } else if (!data || data.length === 0) {
    content = (
      <p className='text-muted-foreground py-6 text-center text-sm'>
        {t('No channels yet')}
      </p>
    )
  } else {
    content = (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('Channel')}</TableHead>
            <TableHead>{t('Public Alias')}</TableHead>
            <TableHead>{t('Credit Score')}</TableHead>
            <TableHead>{t('Grade')}</TableHead>
            <TableHead>{t('Success Rate')}</TableHead>
            <TableHead>{t('Avg Latency')}</TableHead>
            <TableHead>{t('Requests')}</TableHead>
            <TableHead>{t('Errors')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((rating) => (
            <RatingRow
              key={rating.channel_id}
              rating={rating}
              locale={locale}
            />
          ))}
        </TableBody>
      </Table>
    )
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Supplier Ratings')}
      description={t(
        'Credit scores are computed from the last 7 days of fulfillment data. Only the public alias may be shown to customers.'
      )}
      contentClassName='sm:max-w-5xl'
    >
      {content}
    </Dialog>
  )
}
