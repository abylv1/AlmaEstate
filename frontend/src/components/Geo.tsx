import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Point } from '../types';
import { draw, streets, labelTile } from '../services/streets';

export const center: Point = [43.245, 76.906];
const credit =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';
class CityLayer extends L.GridLayer {
  createTile(coords: L.Coords) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 512;
    const factor = 2 ** coords.z;
    const c = L.CRS.EPSG3857.pointToLatLng(
      L.point((coords.x + 0.5) * 256, (coords.y + 0.5) * 256),
      coords.z,
    );
    streets()
      .then((index) => {
        draw(tile, index, c.lat, c.lng, 36000000 / factor);
        return labelTile(tile, c.lat, c.lng, coords.z);
      })
      .catch(() => {});
    return tile;
  }
}
export function useMap(point: Point = center, zoom = 12) {
  const node = useRef<HTMLDivElement>(null);
  const [map, ready] = useState<L.Map | null>(null);
  useEffect(() => {
    const element = node.current!;
    const m = L.map(element, {
      minZoom: 5,
      maxZoom: 19,
      zoomControl: false,
      scrollWheelZoom: zoom < 14,
      preferCanvas: true,
    }).setView(point, zoom);
    m.attributionControl.setPrefix(false);
    L.control.zoom({ position: 'topright', zoomInTitle: 'Приблизить', zoomOutTitle: 'Отдалить' }).addTo(m);
    const local = new CityLayer({
      zIndex: 1,
      attribution: credit,
      noWrap: true,
      bounds: [
        [43.09, 76.65],
        [43.42, 77.16],
      ],
    });
    const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: credit,
      maxZoom: 19,
      zIndex: 4,
      noWrap: true,
    });
    // Keep local vector geometry visible while the remote street tiles load.
    local.addTo(m);
    const layers = L.control.layers({}, { 'Улицы и подписи OSM': osm }, { position: 'topright' });
    let loaded = false,
      errors = 0;
    osm.on('tileload', () => {
      loaded = true;
    });
    osm.on('tileerror', () => {
      if (!loaded && ++errors === 4 && m.hasLayer(osm)) {
        m.removeLayer(osm);
      }
    });
    osm.addTo(m);
    layers.addTo(m);
    layers.getContainer()?.querySelector('a')?.setAttribute('title', 'Слои карты');
    const resize = new ResizeObserver(() => m.invalidateSize({ pan: false }));
    resize.observe(element);
    ready(m);
    return () => {
      resize.disconnect();
      osm.off('tileerror');
      m.remove();
    };
    // Initial view is set once. Marker effects below handle changes without destroying the map.
  }, []);
  return { node, map };
}
export const locationIcon = L.divIcon({
  className: 'focus-pin',
  html: '<i></i>',
  iconSize: [28, 28],
  iconAnchor: [14, 27],
});
export function MiniMap({
  value,
  pick,
  ident,
}: {
  value: Point | null;
  pick?: (p: Point) => void;
  ident?: number;
}) {
  const { node, map } = useMap(value || center, value ? 16 : 12);
  const point = useRef<L.Marker | null>(null);
  const callback = useRef(pick);
  callback.current = pick;
  useEffect(() => {
    if (!map) return;
    function click(e: L.LeafletMouseEvent) {
      if (callback.current) callback.current([+e.latlng.lat.toFixed(7), +e.latlng.lng.toFixed(7)]);
      else if (ident) document.getElementById('full-map-link')?.click();
    }
    map.on('click', click);
    return () => {
      map.off('click', click);
    };
  }, [map, ident]);
  useEffect(() => {
    if (!map || !value) return;
    if (!point.current) {
      point.current = L.marker(value, { icon: locationIcon, draggable: !!pick, interactive: !!pick }).addTo(
        map,
      );
      point.current.on('dragend', () => {
        const p = point.current!.getLatLng();
        callback.current?.([+p.lat.toFixed(7), +p.lng.toFixed(7)]);
      });
    } else point.current.setLatLng(value);
    if (!map.getBounds().contains(value)) map.panTo(value);
  }, [map, value, pick]);
  return (
    <div className="mini-wrap">
      <div ref={node} className={'mini ' + (pick ? 'picker' : '')} aria-label="Местоположение квартиры" />
      {ident && (
        <Link id="full-map-link" to={'/map?focus=' + ident} className="btn outline expand-map">
          На большую карту
          <ArrowUpRight size={17} />
        </Link>
      )}
    </div>
  );
}
