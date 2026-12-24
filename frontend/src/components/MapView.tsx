import { useEffect, useMemo } from 'react'
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { CATEGORY_LABELS } from '../lib/constants'
import { deadlineLabel, formatTime, kg } from '../lib/format'
import type { MapListing, MapOrganization, RouteStop } from '../types'

function makeIcon(html: string, className: string, size = 28) {
  return L.divIcon({
    html,
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  })
}

function listingIcon(urgent: boolean) {
  return makeIcon('<span>★</span>', clsx('map-marker map-marker-listing', urgent && 'urgent'), 30)
}

function orgIcon(kind: 'business' | 'ngo') {
  return makeIcon(kind === 'ngo' ? 'N' : 'D', clsx('map-marker', kind === 'ngo' ? 'map-marker-ngo' : 'map-marker-donor'), 26)
}

function stopIcon(kind: string, order: number) {
  const color = kind === 'pickup' ? '#123024' : '#C2673F'
  return L.divIcon({
    html: `<div class="route-marker" style="background:${color}">${order}</div>`,
    className: '',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  })
}

function MapFitter({ points }: { points: [number, number][] }) {
  const map = useMap()
  const key = points.map((p) => p.join(',')).join('|')
  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 120)
    if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points), { padding: [42, 42], maxZoom: 14 })
    } else if (points.length === 1) {
      map.setView(points[0], 14)
    }
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map])
  return null
}

interface MapViewProps {
  listings?: MapListing[]
  organizations?: MapOrganization[]
  showListings?: boolean
  showOrganizations?: boolean
  showDonors?: boolean
  showNgos?: boolean
  routeGeometry?: [number, number][]
  stops?: RouteStop[]
  height?: string
  className?: string
  fitToData?: boolean
  center?: [number, number]
  zoom?: number
  interactive?: boolean
}

export function MapView({
  listings = [],
  organizations = [],
  showListings = true,
  showOrganizations = false,
  showDonors = true,
  showNgos = true,
  routeGeometry,
  stops,
  height = '460px',
  className,
  fitToData = true,
  center = [27.703, 85.332],
  zoom = 12,
  interactive = true,
}: MapViewProps) {
  const visibleOrgs = useMemo(
    () =>
      showOrganizations
        ? organizations.filter((org) => (org.org_type === 'ngo' ? showNgos : showDonors))
        : [],
    [organizations, showOrganizations, showDonors, showNgos],
  )

  const fitPoints = useMemo<[number, number][]>(() => {
    const points: [number, number][] = []
    if (showListings) points.push(...listings.map((item) => [item.latitude, item.longitude] as [number, number]))
    points.push(...visibleOrgs.map((org) => [org.latitude, org.longitude] as [number, number]))
    if (routeGeometry?.length) points.push(...routeGeometry)
    if (!points.length && stops?.length) points.push(...stops.map((stop) => [stop.latitude, stop.longitude] as [number, number]))
    return points
  }, [listings, visibleOrgs, routeGeometry, stops, showListings])

  return (
    <div className={clsx('relative overflow-hidden rounded-2xl border border-forest-900/10 bg-[#e7ebe4]', className)} style={{ height }}>
      <MapContainer
        center={center}
        zoom={zoom}
        scrollWheelZoom={interactive}
        dragging={interactive}
        className="h-full w-full"
        style={{ zIndex: 0 }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {fitToData && <MapFitter points={fitPoints} />}

        {showListings &&
          listings.map((listing) => {
            const urgent = (() => {
              const deadline = new Date(listing.safe_deadline.endsWith('Z') ? listing.safe_deadline : `${listing.safe_deadline}Z`).getTime()
              return deadline - Date.now() <= 3 * 3600000
            })()
            return (
              <Marker
                key={`listing-${listing.id}`}
                position={[listing.latitude, listing.longitude]}
                icon={listingIcon(urgent)}
                zIndexOffset={400}
              >
                <Popup>
                  <div className="p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-forest-600">{CATEGORY_LABELS[listing.category]}</span>
                      {listing.is_demo && <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[9px] font-bold text-stone-500">DEMO</span>}
                    </div>
                    <p className="mt-1.5 font-display text-lg font-semibold leading-tight text-forest-950">{listing.title}</p>
                    <p className="mt-1 text-xs text-stone-500">{listing.organization.name} · {listing.pickup_area}</p>
                    <div className="mt-3 flex items-center justify-between rounded-lg bg-forest-50 px-3 py-2 text-xs">
                      <span className="font-bold text-forest-900">{kg(listing.quantity_kg)}</span>
                      <span className="font-semibold text-clay-600">{deadlineLabel(listing.safe_deadline, 'available')}</span>
                    </div>
                    <Link to={`/listings/${listing.id}`} className="btn-primary btn-sm mt-3 w-full">
                      View listing
                    </Link>
                  </div>
                </Popup>
              </Marker>
            )
          })}

        {visibleOrgs.map((org) => (
          <Marker
            key={`org-${org.id}`}
            position={[org.latitude, org.longitude]}
            icon={orgIcon(org.org_type)}
            zIndexOffset={200}
          >
            <Popup>
              <div className="p-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-forest-600">
                  {org.org_type === 'ngo' ? 'Verified recipient NGO' : 'Verified food donor'}
                </p>
                <p className="mt-1 font-display text-lg font-semibold leading-tight text-forest-950">{org.name}</p>
                <p className="mt-1 text-xs leading-relaxed text-stone-500">{org.address}</p>
                <p className="mt-2 text-[11px] font-semibold text-forest-700">{org.area}</p>
              </div>
            </Popup>
          </Marker>
        ))}

        {routeGeometry && routeGeometry.length > 1 && (
          <>
            <Polyline positions={routeGeometry} pathOptions={{ color: '#123024', weight: 4, opacity: 0.35 }} />
            <Polyline positions={routeGeometry} pathOptions={{ color: '#F6F3EA', weight: 2, opacity: 0.9, dashArray: '1 9' }} />
          </>
        )}

        {stops?.map((stop, index) => (
          <Marker
            key={`stop-${stop.assignment_id ?? index}-${stop.kind}-${index}`}
            position={[stop.latitude, stop.longitude]}
            icon={stopIcon(stop.kind, stop.order ?? index + 1)}
            zIndexOffset={700}
          >
            <Popup>
              <div className="p-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-forest-600">
                  Stop {stop.order} · {stop.kind === 'pickup' ? 'Pickup' : 'Drop-off'}
                </p>
                <p className="mt-1 font-display text-lg font-semibold leading-tight text-forest-950">{stop.kind === 'pickup' ? 'Pick up' : 'Deliver to'} {stop.organization}</p>
                <p className="mt-1 text-xs leading-relaxed text-stone-500">{stop.address}</p>
                {stop.deadline && (
                  <p className="mt-2 text-xs font-semibold text-clay-600">
                    Safe deadline {formatTime(stop.deadline)} NPT · {deadlineLabel(stop.deadline)}
                  </p>
                )}
                {stop.quantity_kg != null && <p className="mt-1 text-xs font-semibold text-forest-800">{kg(stop.quantity_kg)}</p>}
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  )
}
