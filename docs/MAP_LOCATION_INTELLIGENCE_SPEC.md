# LODBOD — Map & Location Intelligence System Architecture

Cross-platform specification covering **Next.js Web Portal**, **Flutter Driver/Shipper Mobile App**, and **Rust/PostGIS Backend** using **OpenStreetMap** behind swappable provider interfaces.

## 1. Architectural Separation (Modules 1–10)

| Layer | Module | Responsibility | Implementation |
| --- | --- | --- | --- |
| Core Types | `src/core/geo/types.ts` | Canonical DTOs & provider interfaces | `GeocodingProvider`, `RoutingProvider`, `PoiProvider`, `RoadIntelProvider` |
| Providers | `src/core/geo/providers/osmProviders.ts` | Swappable OSM/OSRM/Overpass/Open-Meteo adapters | `getGeoProviders()` with env overrides & LRU caches |
| Matching | `src/core/geo/matchingEngine.ts` | Radius, bounds, eligibility & backhaul corridor scoring | Pure spatial engine (zero UI deps) |
| Geofencing | `src/core/geo/geofenceEngine.ts` | Tracking health, spoofing, arrival/departure, deviation, ETA | Pure telemetry engine |
| Analytics | `src/core/geo/analyticsEngine.ts` | Heatmaps, freight corridors, empty-running & province share | Pure aggregation engine |
| Map Rendering | `src/features/shared/components/MapCanvasInner.tsx` | Leaflet engine with `ResizeObserver` modal fix, layers & 3D SVG truck | Lazy `ssr: false` wrapper |
| BFF API | `src/app/api/bff/geo/*` | Authenticated, Zod-validated server gateway | `search`, `reverse-batch`, `route`, `matrix`, `nearby-pois`, `road-intel` |

## 2. Environment Provider Overrides

All external services are isolated behind `getGeoProviders()` so providers can be replaced with self-hosted or commercial engines without changing UI or domain code:

- `OSM_REVERSE_GEOCODE_URL` (default: `https://nominatim.openstreetmap.org/reverse`)
- `OSM_SEARCH_URL` (default: `https://nominatim.openstreetmap.org/search`)
- `OSRM_ROUTE_URL` (default: `https://router.project-osrm.org/route/v1/driving`)
- `OSRM_TABLE_URL` (default: `https://router.project-osrm.org/table/v1/driving`)
- `OVERPASS_API_URL` (default: `https://overpass-api.de/api/interpreter`)
- `OPEN_METEO_URL` (default: `https://api.open-meteo.com/v1/forecast`)

## 3. Authenticated Next.js BFF Geo Contract

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/bff/geo/search?q=&limit=&lang=en\|ne&adminLevel=` | `GET` | Multilingual EN/NE place, landmark & admin search |
| `/api/bff/geo/reverse-batch` | `POST` | Deduplicated batch reverse geocoding (`zoom=18`, `addressdetails=1`) |
| `/api/bff/geo/route` | `POST` | Multi-stop OSRM driving geometry, alternatives, turn-by-turn steps, fuel & truck advisories |
| `/api/bff/geo/matrix` | `POST` | Multi-origin × multi-destination distance & duration matrix |
| `/api/bff/geo/nearby-pois` | `POST` | OSM Overpass lookup for fuel, parking, workshops, weighbridges, rest, food, lodging, warehouses & loading |
| `/api/bff/geo/road-intel` | `POST` | Open-Meteo highway weather + corridor landslide/bridge/axle-load advisories |

> **Truck Restriction Safety Notice**: Standard OSM/OSRM driving routes MUST NOT be treated as verified clearances for heavy trucks. Bridge weight, height/width, axle-load, and landslide alerts require verified Department of Roads feeds.

## 4. Flutter Mobile Client Contract (Driver & Shipper Apps)

- **Map SDK**: `flutter_map` or `maplibre_gl` backed by OSM raster/vector tiles + offline region tile pack cache (`MAP-012`) for highway dead zones.
- **Background GPS (`TRK-001`–`TRK-014`)**: Foreground notification service with adaptive intervals (moving >10 km/h: 5–10s, idle: 60s, low battery: 30s). Each ping MUST include `{ vehicleId, tripId, lat, lng, speedKmh, heading, accuracyMeters, capturedAt, isMocked }`.
- **Offline Queue & Recovery (`TRK-013`)**: Persist GPS fixes in SQLite/Isar during network drops and batch-flush to backend on reconnect.
- **Turn-by-Turn Navigation (`RTE-006`, `RTE-008`)**: Consume `/geo/route` (`steps: true`, `alternatives: true`); trigger automatic reroute when perpendicular distance exceeds `1,500m`.
- **Geofence & Permissions (`TRK-008`, `GEO-001`–`GEO-009`)**: Prompt runtime location permission with rationale, monitor pickup/delivery circular geofences, and allow authorized manual arrival/delivery confirmation.

## 5. Rust / PostGIS Backend Target Schema

1. **Spatial Indexing**: Store coordinates as `GEOGRAPHY(POINT, 4326)` and routes as `GEOGRAPHY(LINESTRING, 4326)` with `GIST` indexes for sub-10ms radius (`ST_DWithin`), bbox (`&&`), and corridor (`ST_Distance`) queries.
2. **Telemetry Partitioning**: Partition `trk_vehicle_locations` monthly by `captured_at`; emit WebSocket `device.location` updates and server-side geofence events (`ARRIVAL`, `DEPARTURE`, `ROUTE_DEVIATION`, `PROLONGED_STOP`).
3. **Verified Road Restrictions**: Store `geo_road_restrictions` (`type`, `severity`, `max_weight_tons`, `max_height_m`, `geom`, `source`, `verified_at`, `expires_at`) and cross-check every heavy-freight route server-side.
4. **External Service Decoupling**: Proxy Nominatim, OSRM, Overpass, Valhalla (truck routing), and Open-Meteo behind Rust adapters with Redis caching and rate-limit protection.
