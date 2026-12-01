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

type TaskPackage = {
  titleKey: string
  descriptionKey: string
}

// Launch line-up of the task-based token packages. Prices are not public
// yet, so the cards carry a "Coming soon" marker instead of any number.
const TASK_PACKAGES: TaskPackage[] = [
  {
    titleKey: 'Short Video Creation Package',
    descriptionKey:
      'Short-video production end to end: video generation, cover images, voice-over and storyboarding.',
  },
  {
    titleKey: 'Coding Development Package',
    descriptionKey:
      'Code generation, completion and review, long-context repository understanding and multi-model cross-checking.',
  },
  {
    titleKey: 'Office Essentials Package',
    descriptionKey:
      'Copywriting, translation, summarization, customer-service Q&A and knowledge-base embeddings.',
  },
]

function TaskPackageCard(props: { taskPackage: TaskPackage }) {
  const { t } = useTranslation()

  return (
    <article className='bg-card/60 flex flex-col rounded-xl border px-5 py-5'>
      <h3 className='font-semibold tracking-tight'>
        {t(props.taskPackage.titleKey)}
      </h3>
      <p className='text-muted-foreground/80 mt-2 flex-1 text-sm leading-relaxed'>
        {t(props.taskPackage.descriptionKey)}
      </p>
      <div className='mt-4'>
        <Badge variant='outline'>{t('Coming soon')}</Badge>
      </div>
    </article>
  )
}

/**
 * Task package teaser under the market table: packages are sold by the job
 * to be done, not by raw tokens. Pricing lands with the packages themselves.
 */
export function TaskPackages() {
  const { t } = useTranslation()

  return (
    <section aria-label={t('Task Packages')}>
      <h2 className='text-lg font-semibold tracking-tight sm:text-xl'>
        {t('Task Packages')}
      </h2>
      <p className='text-muted-foreground/80 mt-1 text-sm'>
        {t('Token packages built around the job to be done, not raw usage.')}
      </p>
      <div className='mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
        {TASK_PACKAGES.map((taskPackage) => (
          <TaskPackageCard
            key={taskPackage.titleKey}
            taskPackage={taskPackage}
          />
        ))}
      </div>
    </section>
  )
}
