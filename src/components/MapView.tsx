import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet.markercluster'
import { CAMPUS_BOUNDS, CAMPUS_CENTER } from '../lib/config'

export interface MapMarker {
  id: string
  lat: number
  lng: number
  label: string
  tone?: 'default' | 'muted' | 'station' | 'landmark' | 'dot' | 'rank' | 'spot'
  level?: 'ok' | 'low' | 'empty' // 站點車況（tone=station）
}

interface Props {
  markers?: MapMarker[]
  selectedId?: string | null
  onSelect?: (id: string) => void
  me?: { lat: number; lng: number } | null
  circle?: { lat: number; lng: number; radius: number } | null
  center?: { lat: number; lng: number }
  zoom?: number
  onMapClick?: (lat: number, lng: number) => void
  fitIds?: string[] // 變更時重新對焦
  className?: string
  interactive?: boolean
  cluster?: boolean // 鄰近標記合併為圓圈，放大後分散
  cells?: { lat: number; lng: number; level: 1 | 2 | 3 | 4 }[] // 需求熱力格（離散五階，無需求的格子不傳）
  cellMeters?: number
  onUserMove?: (view: MapBounds) => void // 使用者拖曳或縮放後（程式對焦不觸發）
}

export interface MapBounds {
  south: number
  west: number
  north: number
  east: number
  lat: number // 畫面中心
  lng: number
  radiusM: number // 中心到畫面邊緣的最短距離
}

// 圖資選型待與同學討論；目前使用 OpenStreetMap 標準圖磚（低流量展示用途），並以 CSS 降低飽和度
const TILE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

export function MapView({ markers = [], selectedId, onSelect, me, circle, center, zoom = 17, onMapClick, className = '', interactive = true, cluster = false, cells, cellMeters = 14, onUserMove }: Props) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const markerLayer = useRef<L.LayerGroup | null>(null) // 一般標記（不聚合）
  const clusterLayer = useRef<L.LayerGroup | null>(null) // 站點標記（cluster 時聚合）
  const extra = useRef<L.LayerGroup | null>(null)
  const cellLayer = useRef<L.LayerGroup | null>(null)
  const clickRef = useRef(onMapClick)
  const selectRef = useRef(onSelect)
  const moveRef = useRef(onUserMove)
  clickRef.current = onMapClick
  moveRef.current = onUserMove
  selectRef.current = onSelect

  useEffect(() => {
    if (!el.current) return
    const b = CAMPUS_BOUNDS
    const m = L.map(el.current, {
      center: center ?? CAMPUS_CENTER,
      zoom,
      minZoom: 15,
      maxZoom: 19,
      zoomControl: false,
      attributionControl: true,
      maxBounds: L.latLngBounds([b.south - 0.01, b.west - 0.01], [b.north + 0.01, b.east + 0.01]),
      dragging: interactive,
      scrollWheelZoom: interactive,
      touchZoom: interactive,
      doubleClickZoom: interactive,
      boxZoom: interactive,
      keyboard: interactive,
    })
    L.tileLayer(TILE, { attribution: '© OpenStreetMap', maxZoom: 19, className: 'tiles-muted' }).addTo(m)
    markerLayer.current = L.layerGroup().addTo(m)
    clusterLayer.current = (cluster
      ? L.markerClusterGroup({
          maxClusterRadius: 56,
          showCoverageOnHover: false,
          spiderfyOnMaxZoom: true,
          zoomToBoundsOnClick: true,
          animate: true,
          iconCreateFunction: (c) => {
            const n = c.getChildCount()
            const size = n < 10 ? 40 : n < 30 ? 46 : 52
            return L.divIcon({ className: 'cluster-wrap', html: `<div class="cluster" style="width:${size}px;height:${size}px">${n}</div>`, iconSize: [size, size] })
          },
        })
      : L.layerGroup()
    ).addTo(m)
    cellLayer.current = L.layerGroup().addTo(m)
    extra.current = L.layerGroup().addTo(m)
    m.on('click', (e: L.LeafletMouseEvent) => clickRef.current?.(e.latlng.lat, e.latlng.lng))
    const report = () => {
      const bb = m.getBounds()
      const c = m.getCenter()
      moveRef.current?.({
        south: bb.getSouth(), west: bb.getWest(), north: bb.getNorth(), east: bb.getEast(), lat: c.lat, lng: c.lng,
        radiusM: Math.round(Math.min(m.distance(c, [c.lat, bb.getWest()]), m.distance(c, [bb.getSouth(), c.lng]))),
      })
    }
    m.on('dragend', report)
    m.on('zoomend', report)
    map.current = m
    const ro = new ResizeObserver(() => m.invalidateSize())
    ro.observe(el.current)
    return () => {
      ro.disconnect()
      m.remove()
      map.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 標記
  useEffect(() => {
    const plain = markerLayer.current
    const clustered = clusterLayer.current
    if (!plain || !clustered) return
    plain.clearLayers()
    clustered.clearLayers()
    markers.forEach((mk) => {
      const layer = mk.tone === 'dot' ? plain : clustered
      const cls = ['pin', mk.tone && mk.tone !== 'default' ? mk.tone : '', mk.tone === 'station' && mk.level ? mk.level : '', mk.id === selectedId ? 'selected' : ''].join(' ').trim()
      const html = mk.tone === 'dot' ? `<div class="${cls}" aria-label="${mk.label}"></div>` : `<div class="${cls}">${mk.label}</div>`
      const icon = L.divIcon({ className: 'pin-wrap', html, iconSize: [0, 0] })
      const marker = L.marker([mk.lat, mk.lng], { icon, zIndexOffset: mk.id === selectedId ? 1000 : 0, keyboard: false })
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e)
        selectRef.current?.(mk.id)
      })
      marker.addTo(layer)
    })
  }, [markers, selectedId])

  // 需求熱力格：canvas 繪製，五階以不同深淺的石墨色表示
  useEffect(() => {
    const layer = cellLayer.current
    if (!layer) return
    layer.clearLayers()
    if (!cells?.length) return
    const canvas = L.canvas({ padding: 0.3 })
    const OPACITY = [0, 0.14, 0.28, 0.46, 0.7]
    const dLat = cellMeters / 111000
    cells.forEach((c) => {
      const dLng = cellMeters / (111000 * Math.cos((c.lat * Math.PI) / 180))
      L.rectangle([[c.lat - dLat / 2 + dLat * 0.02, c.lng - dLng / 2 + dLng * 0.02], [c.lat + dLat / 2 - dLat * 0.02, c.lng + dLng / 2 - dLng * 0.02]], { renderer: canvas, stroke: false, fillColor: '#2b2b2e', fillOpacity: OPACITY[c.level], interactive: false }).addTo(layer)
    })
  }, [cells, cellMeters])

  // 我的位置與還車範圍
  useEffect(() => {
    const layer = extra.current
    if (!layer) return
    layer.clearLayers()
    if (circle) {
      L.circle([circle.lat, circle.lng], { radius: circle.radius, color: '#2b2b2e', weight: 1.5, fillColor: '#2b2b2e', fillOpacity: 0.08, interactive: false }).addTo(layer)
    }
    if (me) L.marker([me.lat, me.lng], { icon: L.divIcon({ className: 'me-dot', html: '<i></i>', iconSize: [0, 0] }), interactive: false, keyboard: false }).addTo(layer)
  }, [me, circle])

  // 對焦到指定中心
  useEffect(() => {
    if (center && map.current) map.current.setView([center.lat, center.lng], map.current.getZoom(), { animate: true })
  }, [center?.lat, center?.lng])

  return <div ref={el} className={`bg-[#eef0ee] ${className}`} role="application" aria-label="地圖" />
}
