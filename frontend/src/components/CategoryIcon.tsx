import { Beef, Croissant, Leaf, Milk, Package, Soup, Wheat } from 'lucide-react'
import type { FoodCategory } from '../types'

const ICONS = {
  bakery: Croissant,
  prepared: Soup,
  produce: Leaf,
  dairy: Milk,
  grains: Wheat,
  packaged: Package,
  other: Beef,
} as const

export function CategoryIcon({ category, className = 'h-4 w-4' }: { category: FoodCategory; className?: string }) {
  const Icon = ICONS[category] ?? Package
  return <Icon className={className} aria-hidden="true" />
}
