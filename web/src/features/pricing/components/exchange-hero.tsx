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
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

/**
 * Exchange masthead for the public storefront: brand, one-line positioning
 * and the sign-in entry points. Rendered for anonymous visitors only;
 * signed-in users keep the plain market header.
 */
export function ExchangeHero() {
  const { t } = useTranslation()

  return (
    <section className='mx-auto mb-8 max-w-3xl text-center sm:mb-10'>
      <p className='text-xl font-bold tracking-tight sm:text-2xl'>
        {t('Nanhai Data Port · Token Exchange')}
      </p>
      <p className='text-muted-foreground/80 mx-auto mt-2 max-w-2xl text-sm leading-relaxed sm:text-base'>
        {t(
          'Live model markets, verified supplier credit, and task-based token packages.'
        )}
      </p>
      <div className='mt-5 flex items-center justify-center gap-3'>
        <Button render={<Link to='/sign-in' />}>{t('Enter Console')}</Button>
        <Button variant='outline' render={<Link to='/sign-in' />}>
          {t('Sign in')}
        </Button>
      </div>
    </section>
  )
}
