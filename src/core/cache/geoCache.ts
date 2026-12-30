import type {
  GeoCoordinate,
  ReverseGeocodeRequestItem,
  ReverseGeocodeResultItem,
} from "@/core/contracts/domain";
import {
  geoCache,
  geoIntelCache,
  geoPoiCache,
  geoRouteCache,
  geoSearchCache,
  getGeoProviders,
  makeGeoKey,
} from "@/core/geo/providers/osmProviders";
import type {
  OsmSearchPlace,
  RoadRouteResult,
  RouteRequestOptions,
  SearchPlaceOptions,
} from "@/core/geo/types";

export type { OsmSearchPlace, RoadRouteResult };
export { geoCache, geoIntelCache, geoPoiCache, geoRouteCache, geoSearchCache, makeGeoKey };

export async function reverseGeocodeBatch(
  coords: ReverseGeocodeRequestItem[]
): Promise<ReverseGeocodeResultItem[]> {
  return getGeoProviders().geocoding.reverseBatch(coords);
}

export async function searchOsmPlaces(
  query: string,
  limitOrOptions?: number | SearchPlaceOptions
): Promise<OsmSearchPlace[]> {
  const options: SearchPlaceOptions =
    typeof limitOrOptions === "number"
      ? { limit: limitOrOptions }
      : limitOrOptions ?? {};
  return getGeoProviders().geocoding.search(query, options);
}

export async function fetchRoadRoute(
  waypoints: GeoCoordinate[],
  options?: RouteRequestOptions
): Promise<RoadRouteResult> {
  return getGeoProviders().routing.route(waypoints, options);
}
