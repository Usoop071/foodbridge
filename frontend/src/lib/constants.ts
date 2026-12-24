import type { FoodCategory, Role } from '../types'

export const CATEGORY_LABELS: Record<FoodCategory, string> = {
  bakery: 'Bakery',
  prepared: 'Prepared meals',
  produce: 'Fresh produce',
  dairy: 'Dairy',
  grains: 'Grains & staples',
  packaged: 'Packaged goods',
  other: 'Other',
}

export const CATEGORY_OPTIONS = Object.entries(CATEGORY_LABELS) as [FoodCategory, string][]

export const CATEGORY_STYLES: Record<FoodCategory, string> = {
  bakery: 'bg-amber-50 text-amber-600 border-amber-100',
  prepared: 'bg-clay-50 text-clay-600 border-clay-100',
  produce: 'bg-forest-50 text-forest-700 border-forest-100',
  dairy: 'bg-sky-50 text-sky-700 border-sky-100',
  grains: 'bg-yellow-50 text-yellow-800 border-yellow-100',
  packaged: 'bg-stone-100 text-stone-700 border-stone-200',
  other: 'bg-stone-100 text-stone-700 border-stone-200',
}

export const STORAGE_LABELS: Record<string, string> = {
  ambient: 'Ambient storage',
  refrigerated: 'Refrigerated',
  frozen: 'Frozen',
}

export const AREAS: { name: string; latitude: number; longitude: number }[] = [
  { name: 'Thamel', latitude: 27.7154, longitude: 85.3123 },
  { name: 'Lazimpat', latitude: 27.7237, longitude: 85.3227 },
  { name: 'Baluwatar', latitude: 27.727, longitude: 85.329 },
  { name: 'New Baneshwor', latitude: 27.6915, longitude: 85.342 },
  { name: 'Patan', latitude: 27.6766, longitude: 85.318 },
  { name: 'Koteshwor', latitude: 27.6789, longitude: 85.349 },
  { name: 'Boudha', latitude: 27.7215, longitude: 85.362 },
  { name: 'Kalanki', latitude: 27.6939, longitude: 85.2813 },
  { name: 'Chabahil', latitude: 27.7172, longitude: 85.3453 },
]

export const FOOD_CATEGORIES: FoodCategory[] = ['bakery', 'prepared', 'produce', 'dairy', 'grains', 'packaged', 'other']

export const ROLE_LABELS: Record<Role, string> = {
  donor: 'Food donor',
  recipient: 'Recipient NGO',
  volunteer: 'Volunteer',
  admin: 'Administrator',
}

export const STATUS_LABELS: Record<string, string> = {
  available: 'Available',
  reserved: 'Reserved',
  assigned: 'Volunteer assigned',
  collected: 'Collected',
  delivered: 'Delivered — awaiting receipt',
  completed: 'Completed',
  expired: 'Expired',
  withdrawn: 'Withdrawn',
  redirected: 'Redirected to waste',
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  accepted: 'Accepted',
  picked_up: 'Picked up',
  assigned_status: 'Assigned',
  open: 'Open',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
}

export const STATUS_STYLES: Record<string, string> = {
  available: 'bg-forest-100 text-forest-800 border-forest-200',
  reserved: 'bg-amber-100 text-amber-600 border-amber-100',
  assigned: 'bg-sky-50 text-sky-700 border-sky-100',
  collected: 'bg-indigo-50 text-indigo-700 border-indigo-100',
  delivered: 'bg-clay-50 text-clay-600 border-clay-100',
  completed: 'bg-forest-800 text-white border-forest-800',
  expired: 'bg-stone-100 text-stone-500 border-stone-200',
  withdrawn: 'bg-stone-100 text-stone-500 border-stone-200',
  redirected: 'bg-stone-800 text-stone-100 border-stone-800',
  pending: 'bg-amber-50 text-amber-600 border-amber-100',
  approved: 'bg-forest-50 text-forest-700 border-forest-100',
  rejected: 'bg-red-50 text-red-700 border-red-100',
  cancelled: 'bg-stone-100 text-stone-500 border-stone-200',
  accepted: 'bg-sky-50 text-sky-700 border-sky-100',
  picked_up: 'bg-indigo-50 text-indigo-700 border-indigo-100',
  open: 'bg-clay-50 text-clay-600 border-clay-100',
  resolved: 'bg-forest-50 text-forest-700 border-forest-100',
  dismissed: 'bg-stone-100 text-stone-500 border-stone-200',
}

export const PATHWAY_LABELS: Record<string, string> = {
  compost: 'Approved composting',
  animal_feed: 'Licensed animal-feed processor',
  biogas: 'Organic waste / biogas processing',
  rendering: 'Rendering / industrial processing',
  landfill: 'Residual landfill (last resort)',
}

export const DEMO_ACCOUNTS: { role: Role; label: string; email: string; blurb: string }[] = [
  { role: 'donor', label: 'Donor', email: 'owner@demo.foodbridge', blurb: 'Sunrise Bakery, Thamel' },
  { role: 'recipient', label: 'Recipient NGO', email: 'ngo@demo.foodbridge', blurb: 'Hope Kitchen Nepal' },
  { role: 'volunteer', label: 'Volunteer', email: 'volunteer@demo.foodbridge', blurb: 'Nisha Rai, RouteRescue' },
  { role: 'admin', label: 'Administrator', email: 'admin@demo.foodbridge', blurb: 'Platform operations' },
]

export const DEMO_PASSWORD = 'Demo@1234'

export const CHART_COLORS = ['#1B3D2C', '#709D7C', '#C2673F', '#C58A1B', '#5B8FA8', '#8C7A6B', '#9EBEA6']
