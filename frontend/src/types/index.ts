export type Role = 'donor' | 'recipient' | 'volunteer' | 'admin'

export type ListingStatus =
  | 'available'
  | 'reserved'
  | 'assigned'
  | 'collected'
  | 'delivered'
  | 'completed'
  | 'expired'
  | 'withdrawn'
  | 'redirected'

export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired' | 'completed'
export type AssignmentStatus = 'assigned' | 'accepted' | 'picked_up' | 'delivered' | 'completed' | 'cancelled'
export type FoodCategory = 'bakery' | 'prepared' | 'produce' | 'dairy' | 'grains' | 'packaged' | 'other'
export type StorageType = 'ambient' | 'refrigerated' | 'frozen'

export interface VolunteerProfile {
  id: number
  vehicle_type: string
  max_capacity_kg: number
  service_areas: string[]
  base_latitude: number
  base_longitude: number
  is_available: boolean
}

export interface OrganizationBrief {
  id: number
  name: string
  org_type: 'business' | 'ngo'
  area: string
  address: string
  city: string
  latitude: number
  longitude: number
  verification_status: 'pending' | 'verified' | 'rejected' | 'suspended'
  is_demo: boolean
}

export interface Organization extends OrganizationBrief {
  description?: string | null
  contact_email: string
  contact_phone?: string | null
  verification_note?: string | null
  created_at: string
  donor_profile?: {
    business_type: string
    food_categories: string[]
    operating_hours?: string | null
    pickup_instructions?: string | null
  } | null
  recipient_profile?: {
    contact_person?: string | null
    accepted_categories: string[]
    storage_capacity_kg: number
    has_refrigeration: boolean
    refrigeration_capacity_kg: number
    operating_hours?: string | null
  } | null
}

export interface User {
  id: number
  email: string
  full_name: string
  phone?: string | null
  role: Role
  organization_id?: number | null
  is_active: boolean
  created_at: string
  organization?: OrganizationBrief | null
  volunteer_profile?: VolunteerProfile | null
}

export interface Profile {
  user: User
  organization: Organization | null
  volunteer_profile: VolunteerProfile | null
}

export interface Listing {
  id: number
  organization_id: number
  title: string
  description?: string | null
  category: FoodCategory
  quantity_kg: number
  servings?: number | null
  allergens?: string | null
  storage_type: StorageType
  requires_refrigeration: boolean
  package_condition: string
  handling_notes?: string | null
  prepared_at: string
  safe_deadline: string
  pickup_address: string
  pickup_area: string
  pickup_instructions?: string | null
  latitude: number
  longitude: number
  status: ListingStatus
  is_demo: boolean
  created_at: string
  updated_at: string
  completed_at?: string | null
  organization: OrganizationBrief
  match_score?: number | null
  match_reasons?: string[] | null
  distance_km?: number | null
  hours_to_deadline?: number | null
  urgency?: 'critical' | 'urgent' | 'normal' | 'closed' | null
  open_reports?: number | null
}

export interface ListingBrief {
  id: number
  title: string
  category: FoodCategory
  quantity_kg: number
  status: ListingStatus
  safe_deadline: string
  pickup_area: string
  pickup_address: string
  latitude: number
  longitude: number
  storage_type: StorageType
  requires_refrigeration: boolean
  organization?: OrganizationBrief | null
}

export interface DonationRequest {
  id: number
  listing_id: number
  recipient_organization_id: number
  quantity_kg: number
  message?: string | null
  status: RequestStatus
  decision_note?: string | null
  created_at: string
  approved_at?: string | null
  rejected_at?: string | null
  completed_at?: string | null
  listing: ListingBrief
  recipient_organization: OrganizationBrief
  requester_name?: string | null
}

export interface DeliveryRecord {
  id: number
  assignment_id: number
  picked_up_at?: string | null
  delivered_at?: string | null
  received_at?: string | null
  received_by_name?: string | null
  quantity_kg: number
  pickup_condition_note?: string | null
  delivery_note?: string | null
  receipt_note?: string | null
}

export interface Assignment {
  id: number
  listing_id: number
  volunteer_id?: number | null
  route_plan_id?: number | null
  status: AssignmentStatus
  distance_km: number
  assigned_at: string
  accepted_at?: string | null
  picked_up_at?: string | null
  delivered_at?: string | null
  completed_at?: string | null
  listing: ListingBrief
  volunteer_name?: string | null
  delivery_record?: DeliveryRecord | null
}

export interface RouteStop {
  order: number
  kind: 'pickup' | 'dropoff'
  assignment_id?: number
  listing_id: number
  label: string
  organization?: string
  address: string
  area: string
  latitude: number
  longitude: number
  deadline?: string | null
  quantity_kg?: number | null
  category?: string
  urgent?: boolean
  estimated_arrival?: string
  estimated_late_minutes?: number
}

export interface RoutePlan {
  id: number
  volunteer_id?: number | null
  volunteer_name?: string | null
  status: string
  stops: RouteStop[]
  geometry: [number, number][]
  distance_km: number
  duration_min: number
  source: 'osrm' | 'fallback' | string
  urgent: boolean
  notes?: string | null
  created_at: string
  updated_at: string
  assignments: Assignment[]
}

export interface Match {
  id?: number | null
  listing_id: number
  recipient_organization_id: number
  recipient_name: string
  recipient_area: string
  score: number
  rank: number
  breakdown: Record<string, any>
  explanation: string
  distance_km: number
  eligible: boolean
  accepted_categories: string[]
  storage_capacity_kg: number
  has_refrigeration: boolean
}

export interface ApproveResult {
  request: DonationRequest
  listing: Listing
  assignment?: Assignment | null
  route?: RoutePlan | null
  message: string
}

export interface ReceiptResult {
  request: DonationRequest
  listing: Listing
  message: string
}

export interface AssignmentResult {
  assignment: Assignment
  listing_status: ListingStatus
  message: string
}

export interface RoutePlanResult {
  route: RoutePlan
  message: string
}

export interface AppNotification {
  id: number
  type: string
  title: string
  message: string
  link?: string | null
  is_read: boolean
  created_at: string
}

export interface NotificationList {
  items: AppNotification[]
  unread_count: number
}

export interface AnalyticsOverview {
  perspective: 'platform' | 'donor' | 'recipient' | 'volunteer'
  range_days: number
  generated_at: string
  includes_demo_data: boolean
  metrics: {
    listed_kg: number
    requested_kg: number
    collected_kg: number
    distributed_kg: number
    redirected_kg: number
    expired_kg: number
    withdrawn_kg: number
    collection_distance_km: number
    successful_deliveries: number
    completed_donations: number
    expired_donations: number
    redirected_donations: number
    active_listings: number
    total_listings: number
    success_rate: number | null
    avg_match_hours: number | null
    requests_total: number
    requests_pending: number
  }
  category_distribution: { category: FoodCategory; listed_kg: number; distributed_kg: number; redirected_kg: number }[]
  trends: { date: string; listed_kg: number; distributed_kg: number; redirected_kg: number }[]
  collection_performance: {
    runs_in_window: number
    deliveries_in_window: number
    avg_pickup_to_delivery_min: number | null
    on_time_rate: number | null
    on_time_deliveries: number
    active_routes: number
    urgent_pending: number
  }
  top_recipients: { name: string; quantity_kg: number; deliveries: number }[]
  status_breakdown: { status: string; count: number; quantity_kg: number }[]
  formulas: Record<string, string>
}

export interface ForecastCategory {
  category: FoodCategory
  category_label: string
  target_date: string
  predicted_kg: number
  confidence: number
  confidence_label: string
  method: string
  sample_size: number
  trend_pct: number
  recommendation: {
    publish_by: string
    publish_now: boolean
    urgency: 'high' | 'normal'
    message: string
    suggested_quantity_kg: number
    time_sensitive: boolean
    lead_hours: number
  }
  history: { date: string; actual_kg: number }[]
}

export interface Forecast {
  organization_id: number
  organization_name: string
  generated_at: string
  target_date: string
  model_version: string
  method: string
  has_sufficient_data: boolean
  confidence: number
  confidence_label: string
  data_points: number
  total_predicted_kg: number
  urgency: 'high' | 'normal'
  categories: ForecastCategory[]
  disclaimer: string
}

export interface WasteDecisionInput {
  listing_id?: number | null
  category: FoodCategory
  condition: 'excellent' | 'good' | 'fair' | 'poor' | 'spoiled'
  storage_history: 'refrigerated' | 'frozen' | 'ambient' | 'unrefrigerated' | 'unknown'
  hours_since_prep: number
  package_integrity: 'sealed' | 'damaged' | 'opened'
  temperature_abuse: boolean
  off_odor: boolean
  visible_mold: boolean
  notes?: string | null
}

export interface WasteDecision {
  decision: 'eligible_for_donation_review' | 'requires_inspection' | 'not_suitable_for_human' | 'waste_processing'
  decision_label: string
  human_consumption_eligible: boolean
  recommended_pathway: 'compost' | 'animal_feed' | 'biogas' | 'rendering' | 'landfill' | null
  pathway_label?: string | null
  reasons: string[]
  required_actions: string[]
  applicable_guidance: string[]
  disclaimer: string
  listing_id?: number | null
}

export interface ProcessingRecord {
  id: number
  listing_id: number
  pathway: 'compost' | 'animal_feed' | 'biogas' | 'rendering' | 'landfill'
  quantity_kg: number
  status: 'recorded' | 'received' | 'processed'
  recommendation_snapshot: Record<string, any>
  notes?: string | null
  recorded_at: string
  processed_at?: string | null
  listing_title?: string | null
}

export interface Report {
  id: number
  listing_id: number
  reason: string
  details?: string | null
  status: 'open' | 'resolved' | 'dismissed'
  resolution_note?: string | null
  created_at: string
  resolved_at?: string | null
  listing?: ListingBrief | null
  reporter_name?: string | null
  resolved_by_name?: string | null
}

export interface AuditEntry {
  id: number
  actor_user_id?: number | null
  action: string
  entity_type: string
  entity_id?: number | null
  details: Record<string, any>
  created_at: string
  actor_name?: string | null
}

export interface AdminOverview {
  users_by_role: Record<string, number>
  organizations_by_status: Record<string, number>
  listings_by_status: Record<string, number>
  open_reports: number
  active_listings: number
  pending_requests: number
  active_routes: number
  completed_kg: number
  completed_donations: number
  pending_verifications: number
  recent_audit: AuditEntry[]
}

export interface PublicImpact {
  generated_at: string
  distributed_kg: number
  meals_equivalent: number
  meal_assumption: string
  redirected_kg: number
  completed_donations: number
  active_listings: number
  verified_ngos: number
  verified_businesses: number
  demo_completed_kg: number
  real_completed_kg: number
  includes_demo_data: boolean
  active_listing_preview: {
    id: number
    title: string
    category: FoodCategory
    quantity_kg: number
    area: string
    safe_deadline: string
    donor_name: string
    is_demo: boolean
  }[]
  note: string
}

export interface MapListing {
  id: number
  title: string
  description?: string | null
  category: FoodCategory
  quantity_kg: number
  storage_type: StorageType
  requires_refrigeration: boolean
  safe_deadline: string
  pickup_area: string
  latitude: number
  longitude: number
  is_demo: boolean
  organization: { id: number; name: string; area: string; is_demo: boolean }
}

export interface MapOrganization {
  id: number
  name: string
  org_type: 'business' | 'ngo'
  area: string
  address: string
  latitude: number
  longitude: number
  is_demo: boolean
}

export interface MapData {
  generated_at: string
  listings: MapListing[]
  organizations: MapOrganization[]
  note: string
}
