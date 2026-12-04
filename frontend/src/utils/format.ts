import type { Scalar } from '../types/data'

export const money = (value: Scalar | undefined) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(value ?? 0))
export const heading = (value: string) =>
  value.split('_').map(word => word === 'id' ? 'ID' : word === 'sku' ? 'SKU' : word[0].toUpperCase() + word.slice(1)).join(' ')
export const dateOnly = (value: Scalar | undefined) => String(value ?? '').slice(0, 10)
export const matches = (search: string, ...values: Scalar[]) =>
  values.some(value => String(value ?? '').toLowerCase().includes(search.trim().toLowerCase()))
export const cell = (value: Scalar | undefined) => value ?? '—'
