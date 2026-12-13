import { useEffect, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Building2, MapPin } from 'lucide-react'
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import type { LatLngExpression } from 'leaflet'
import { divIcon } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from './common'

type Point = {
  latitude: number
  longitude: number
  label: string
  kind?: string
  details?: { label: string; value: string }[]
}
const center: [number, number] = [3.139, 101.6869]

function fitPoints(map: ReturnType<typeof useMap>, points: Point[]) {
  if (points.length === 1)
    map.setView([points[0].latitude, points[0].longitude], 13)
  if (points.length > 1)
    map.fitBounds(
      points.map((p) => [p.latitude, p.longitude]),
      { padding: [30, 30], maxZoom: 14 },
    )
}
function Fit({ points }: { points: Point[] }) {
  const map = useMap()
  const locations = JSON.stringify(points)
  useEffect(() => {
    fitPoints(map, points)
  }, [map, locations])
  return null
}
function Recenter({ points }: { points: Point[] }) {
  const map = useMap()
  if (!points.length) return null
  return (
    <div className="leaflet-top leaflet-right">
      <div className="leaflet-control">
        <Button
          type="button"
          variant="outline"
          onClick={() => fitPoints(map, points)}
        >
          Show all locations
        </Button>
      </div>
    </div>
  )
}
function Pick({ onPick }: { onPick?: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick?.(e.latlng.lat, e.latlng.lng) })
  return null
}
function MapMarkers({ points }: { points: Point[] }) {
  const map = useMap()
  const [zoom, setZoom] = useState(map.getZoom())
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) })
  const size = Math.max(15, Math.min(38, 15 + (zoom - 6) * 3))
  return points.map((point, index) => (
    <Marker
      key={`${point.latitude}-${point.longitude}-${index}`}
      position={[point.latitude, point.longitude]}
      title={point.label}
      icon={divIcon({
        className: `map-pin ${point.kind === 'branch' ? 'map-branch-marker' : 'map-order-marker'}`,
        html: renderToStaticMarkup(
          point.kind === 'branch' ? (
            <Building2 size={size * 0.55} />
          ) : (
            <MapPin size={size * 0.55} />
          ),
        ),
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      })}
    >
      <Popup className="map-popup" minWidth={240} maxWidth={300}>
        <strong className="map-popup-title">{point.label}</strong>
        {!!point.details?.length && (
          <dl className="map-popup-details">
            {point.details.map((detail) => (
              <div key={detail.label}>
                <dt>{detail.label}</dt>
                <dd>{detail.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </Popup>
    </Marker>
  ))
}
export function LocationMap({
  points,
  onPick,
  route,
}: {
  points: Point[]
  onPick?: (lat: number, lng: number) => void
  route?: boolean
}) {
  const [path, setPath] = useState<LatLngExpression[]>([])
  const [routeError, setRouteError] = useState('')
  const [routeLoading, setRouteLoading] = useState(false)
  const [distance, setDistance] = useState<number | null>(null)
  const locations = JSON.stringify(points)
  useEffect(() => {
    setPath([])
    setDistance(null)
    setRouteError('')
    if (!route || points.length !== 2) {
      setRouteLoading(false)
      return
    }
    setRouteLoading(true)
    const [a, b] = points
    let active = true
    fetch(
      `https://router.project-osrm.org/route/v1/driving/${a.longitude},${a.latitude};${b.longitude},${b.latitude}?overview=full&geometries=geojson`,
    )
      .then((r) => {
        if (!r.ok) throw new Error()
        return r.json()
      })
      .then((data) => {
        if (!active) return
        if (!data.routes?.[0]) throw new Error()
        setDistance(data.routes[0].distance / 1000)
        setPath(
          data.routes[0].geometry.coordinates.map(
            ([lng, lat]: [number, number]) => [lat, lng],
          ),
        )
      })
      .catch(() => {
        if (active)
          setRouteError(
            'Route unavailable. You can still see both locations on the map.',
          )
      })
      .finally(() => {
        if (active) setRouteLoading(false)
      })
    return () => {
      active = false
    }
  }, [route, locations])
  return (
    <>
      <MapContainer
        center={center}
        zoom={6}
        style={{ height: 320, width: '100%', zIndex: 0 }}
        scrollWheelZoom
        touchZoom
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Fit points={points} />
        {!onPick && <Recenter points={points} />}
        <Pick onPick={onPick} />
        <MapMarkers points={points} />
        {path.length > 0 && (
          <Polyline
            positions={path}
            pathOptions={{
              color: '#2563eb',
              opacity: 1,
              dashArray: '10 12',
              className: 'map-route',
            }}
          />
        )}
      </MapContainer>
      {routeLoading && <p role="status">Loading route…</p>}
      {distance != null && <p>Driving distance: {distance.toFixed(1)} km</p>}
      {routeError && <p role="status">{routeError}</p>}
    </>
  )
}
export function LocationPicker({
  latitude,
  longitude,
  addressField,
  required = false,
}: {
  latitude?: number | null
  longitude?: number | null
  addressField?: string
  required?: boolean
}) {
  const [lat, setLat] = useState(latitude == null ? '' : String(latitude))
  const [lng, setLng] = useState(longitude == null ? '' : String(longitude))
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<
    { lat: string; lon: string; display_name: string }[]
  >([])
  const [error, setError] = useState('')
  const valid =
    lat !== '' &&
    lng !== '' &&
    Number.isFinite(Number(lat)) &&
    Number.isFinite(Number(lng)) &&
    Math.abs(Number(lat)) <= 90 &&
    Math.abs(Number(lng)) <= 180
  const points = valid
    ? [
        {
          latitude: Number(lat),
          longitude: Number(lng),
          label: 'Selected location',
        },
      ]
    : []
  async function search(value = query) {
    if (!value.trim()) {
      setError('Enter an address or place to search.')
      return
    }
    setError('')
    setResults([])
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(value)}`,
      )
      if (!response.ok) throw new Error()
      const found = await response.json()
      setResults(found)
      if (!found.length) setError('No locations found.')
    } catch {
      setError('Location search is unavailable.')
    }
  }
  return (
    <div className="wide location-picker">
      <Field label="Search for a location">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Address or place"
        />
      </Field>
      <div className="location-search-actions">
        <Button type="button" variant="outline" onClick={() => void search()}>
          Search map
        </Button>
        {addressField && (
          <Button
            type="button"
            variant="outline"
            onClick={(event) => {
              const field =
                event.currentTarget.form?.elements.namedItem(addressField)
              const address =
                field instanceof HTMLInputElement ||
                field instanceof HTMLTextAreaElement
                  ? field.value
                  : ''
              setQuery(address)
              void search(address)
            }}
          >
            Suggest location from service address
          </Button>
        )}
      </div>
      {error && <p role="status">{error}</p>}
      {results.length > 0 && (
        <div className="location-search-results">
          <p>Search results</p>
          <ul>
            {results.map((result) => (
              <li key={`${result.lat}-${result.lon}`}>
                <button
                  type="button"
                  onClick={() => {
                    setLat(result.lat)
                    setLng(result.lon)
                    setResults([])
                  }}
                >
                  <MapPin size={16} aria-hidden="true" />
                  <span>{result.display_name}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="location-picker-hint">
        Choose a search result or click the map to set the location.
      </p>
      <LocationMap
        points={points}
        onPick={(a, b) => {
          setLat(a.toFixed(6))
          setLng(b.toFixed(6))
        }}
      />
      <Field label="Latitude">
        <Input
          name="latitude"
          required={required}
          type="number"
          min="-90"
          max="90"
          step="any"
          value={lat}
          onChange={(e) => setLat(e.target.value)}
        />
      </Field>
      <Field label="Longitude">
        <Input
          name="longitude"
          required={required}
          type="number"
          min="-180"
          max="180"
          step="any"
          value={lng}
          onChange={(e) => setLng(e.target.value)}
        />
      </Field>
    </div>
  )
}
