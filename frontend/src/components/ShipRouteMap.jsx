import { useEffect, useMemo } from "react";
import L from "leaflet";
import {
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  useMap
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import "./ShipRouteMap.css";
import { formatPortName } from "../ports.js";

const PORTS = {
  "antwerp": {
    label: "Antwerp",
    coordinates: [51.26, 4.4],
    accessNode: "north_sea",
    approach: [[51.4, 3.8], [51.8, 3.5], [52.4, 3.5]]
  },
  "bangkok": {
    label: "Bangkok",
    coordinates: [13.58, 100.55],
    accessNode: "gulf_thailand",
    approach: [[13.2, 100.6], [12.5, 100.8], [11.5, 101.2]]
  },
  "busan": {
    label: "Busan",
    coordinates: [35.1, 129.04],
    accessNode: "korea_strait",
    approach: [[34.5, 129.5]]
  },
  "chennai": { label: "Chennai", coordinates: [13.1, 80.3], accessNode: "bay_south" },
  "colombo": { label: "Colombo", coordinates: [6.95, 79.84], accessNode: "south_sri_lanka" },
  "dubai": { label: "Dubai Port, UAE", coordinates: [25.27, 55.29], accessNode: "persian_gulf" },
  "durban": {
    label: "Durban",
    coordinates: [-29.87, 31.05],
    accessNode: "cape",
    approach: [[-30.5, 33.2], [-32.2, 29.5], [-34.2, 25.5], [-35, 21]]
  },
  "hamburg": {
    label: "Hamburg",
    coordinates: [53.53, 9.95],
    accessNode: "north_sea",
    approach: [[53.9, 8.5], [54, 6.5]]
  },
  "jakarta": { label: "Jakarta", coordinates: [-6.1, 106.9], accessNode: "java_sea" },
  "jebel ali": { label: "Jebel Ali", coordinates: [24.99, 55.03], accessNode: "persian_gulf" },
  "kandla": {
    label: "Kandla",
    coordinates: [23.03, 70.22],
    accessNode: "west_india_north",
    approach: [[22.8, 69.5], [22, 68.5]]
  },
  "kochi": { label: "Kochi", coordinates: [9.97, 76.27], accessNode: "west_india_south" },
  "kolkata": { label: "Kolkata", coordinates: [22.54, 88.32], accessNode: "bay_north" },
  "los angeles": { label: "Los Angeles", coordinates: [33.75, -118.27], accessNode: "north_america_west" },
  "london": {
    label: "London",
    coordinates: [51.51, 0.12],
    accessNode: "english_channel",
    approach: [[51, 1], [50.5, 0.5], [50, -1]]
  },
  "mangalore": { label: "Mangalore", coordinates: [12.92, 74.86], accessNode: "west_india_mid" },
  "melbourne": { label: "Melbourne", coordinates: [-37.84, 144.92], accessNode: "australia_south" },
  "mundra": {
    label: "Mundra",
    coordinates: [22.74, 69.7],
    accessNode: "west_india_north",
    approach: [[22.5, 69.1], [22, 68.5]]
  },
  "mumbai": { label: "Mumbai Port, India", coordinates: [18.95, 72.84], accessNode: "mumbai_offshore" },
  "new york": { label: "New York", coordinates: [40.68, -74.04], accessNode: "north_america_east" },
  "nhava sheva": { label: "Nhava Sheva", coordinates: [18.95, 72.95], accessNode: "mumbai_offshore" },
  "port klang": {
    label: "Port Klang",
    coordinates: [3, 101.39],
    accessNode: "malacca",
    approach: [[3, 100.8], [3.5, 100.2]]
  },
  "rotterdam": {
    label: "Rotterdam",
    coordinates: [51.95, 4.14],
    accessNode: "north_sea",
    approach: [[52, 3.5], [52.5, 3.5]]
  },
  "shanghai": { label: "Shanghai", coordinates: [31.23, 121.5], accessNode: "east_china" },
  "singapore": { label: "Singapore", coordinates: [1.26, 103.82], accessNode: "singapore" },
  "sydney": { label: "Sydney", coordinates: [-33.86, 151.2], accessNode: "australia_east" },
  "tokyo": { label: "Tokyo", coordinates: [35.65, 139.77], accessNode: "japan_pacific" },
  "tuticorin": { label: "Tuticorin", coordinates: [8.76, 78.13], accessNode: "south_sri_lanka" },
  "vancouver": { label: "Vancouver", coordinates: [49.3, -123.1], accessNode: "north_america_west" },
  "visakhapatnam": { label: "Visakhapatnam", coordinates: [17.69, 83.22], accessNode: "bay_north" }
};

const SEA_WAYPOINTS = {
  west_india_north: [21, 68],
  mumbai_offshore: [18, 70],
  west_india_mid: [12, 72],
  west_india_south: [9, 74],
  south_sri_lanka: [5, 80],
  bay_south: [8, 85],
  bay_mid: [14, 88],
  bay_north: [20, 88.5],
  persian_gulf: [25, 57],
  hormuz: [25, 59],
  arabian_sea: [16, 64],
  gulf_aden: [12, 45],
  red_sea: [20, 38],
  suez: [30, 32.5],
  east_med: [35, 25],
  west_med: [37, 8],
  gibraltar: [36, -5],
  english_channel: [50, -2],
  north_sea: [54, 4],
  north_atlantic: [45, -30],
  mid_atlantic: [30, -45],
  north_america_east: [40, -70],
  caribbean: [15, -70],
  panama_atlantic: [9, -79],
  panama_pacific: [8.5, -80],
  north_america_west: [38, -128],
  north_pacific_east: [40, -150],
  north_pacific_west: [45, 175],
  japan_pacific: [35, 145],
  korea_strait: [34, 130],
  east_china: [28, 125],
  south_china: [12, 114],
  singapore: [1.5, 104],
  malacca: [5, 99],
  gulf_thailand: [10, 102],
  java_sea: [-4, 110],
  makassar_strait: [-2, 118],
  banda_sea: [-5, 127],
  north_australia: [-12, 135],
  australia_east: [-34, 153],
  australia_south: [-42, 145],
  australia_west: [-35, 115],
  south_indian_east: [-25, 85],
  south_indian_west: [-15, 55],
  cape: [-35, 20],
  south_atlantic: [-5, -10]
};

const SEA_LANE_EDGES = [
  ["west_india_north", "mumbai_offshore"],
  ["mumbai_offshore", "west_india_mid"],
  ["west_india_mid", "west_india_south"],
  ["west_india_south", "south_sri_lanka"],
  ["south_sri_lanka", "bay_south"],
  ["bay_south", "bay_mid"],
  ["bay_mid", "bay_north"],
  ["south_sri_lanka", "arabian_sea"],
  ["persian_gulf", "hormuz"],
  ["hormuz", "arabian_sea"],
  ["arabian_sea", "gulf_aden"],
  ["gulf_aden", "red_sea"],
  ["red_sea", "suez"],
  ["suez", "east_med"],
  ["east_med", "west_med"],
  ["west_med", "gibraltar"],
  ["gibraltar", "english_channel"],
  ["english_channel", "north_sea"],
  ["gibraltar", "north_atlantic"],
  ["north_atlantic", "mid_atlantic"],
  ["mid_atlantic", "north_america_east"],
  ["north_america_east", "caribbean"],
  ["caribbean", "panama_atlantic"],
  ["panama_atlantic", "panama_pacific"],
  ["panama_pacific", "north_america_west"],
  ["north_america_west", "north_pacific_east"],
  ["north_pacific_east", "north_pacific_west"],
  ["north_pacific_west", "japan_pacific"],
  ["japan_pacific", "korea_strait"],
  ["korea_strait", "east_china"],
  ["east_china", "south_china"],
  ["south_china", "singapore"],
  ["singapore", "malacca"],
  ["malacca", "bay_south"],
  ["singapore", "gulf_thailand"],
  ["singapore", "java_sea"],
  ["java_sea", "makassar_strait"],
  ["makassar_strait", "banda_sea"],
  ["banda_sea", "north_australia"],
  ["north_australia", "australia_east"],
  ["australia_east", "australia_south"],
  ["australia_south", "australia_west"],
  ["australia_west", "south_indian_east"],
  ["south_indian_east", "south_indian_west"],
  ["south_indian_west", "arabian_sea"],
  ["south_indian_west", "cape"],
  ["cape", "south_atlantic"],
  ["south_atlantic", "north_atlantic"]
];

const SEA_LANE_ADJACENCY = Object.fromEntries(
  Object.keys(SEA_WAYPOINTS).map(name => [name, []])
);

const PORT_ALIASES = {
  vizag: "visakhapatnam"
};

for (const [first, second] of SEA_LANE_EDGES) {
  SEA_LANE_ADJACENCY[first].push(second);
  SEA_LANE_ADJACENCY[second].push(first);
}

function resolvePort(name) {
  const normalizedName = String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s*,.*$/, "")
    .replace(/\b(?:port|harbor|harbour|terminal)\s*$/, "")
    .trim();

  return PORTS[PORT_ALIASES[normalizedName] || normalizedName] || null;
}

function interpolateGreatCircle(start, end, fraction) {
  const toRadians = value => value * Math.PI / 180;
  const toDegrees = value => value * 180 / Math.PI;
  const [latitude1, longitude1] = start.map(toRadians);
  const [latitude2, longitude2] = end.map(toRadians);
  const cosineDistance = Math.max(
    -1,
    Math.min(
      1,
      Math.sin(latitude1) * Math.sin(latitude2)
        + Math.cos(latitude1) * Math.cos(latitude2)
          * Math.cos(longitude2 - longitude1)
    )
  );
  const distance = Math.acos(cosineDistance);

  if (distance < 1e-8) {
    return [...start];
  }

  const sineDistance = Math.sin(distance);
  const startWeight = Math.sin((1 - fraction) * distance) / sineDistance;
  const endWeight = Math.sin(fraction * distance) / sineDistance;
  const x = startWeight * Math.cos(latitude1) * Math.cos(longitude1)
    + endWeight * Math.cos(latitude2) * Math.cos(longitude2);
  const y = startWeight * Math.cos(latitude1) * Math.sin(longitude1)
    + endWeight * Math.cos(latitude2) * Math.sin(longitude2);
  const z = startWeight * Math.sin(latitude1)
    + endWeight * Math.sin(latitude2);

  return [
    toDegrees(Math.atan2(z, Math.sqrt(x * x + y * y))),
    toDegrees(Math.atan2(y, x))
  ];
}

function greatCircleDistance(start, end) {
  const toRadians = value => value * Math.PI / 180;
  const [latitude1, longitude1] = start.map(toRadians);
  const [latitude2, longitude2] = end.map(toRadians);
  const latitudeDelta = latitude2 - latitude1;
  const longitudeDelta = longitude2 - longitude1;
  const haversine = Math.min(1, Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(latitude1) * Math.cos(latitude2)
      * Math.sin(longitudeDelta / 2) ** 2);

  return 6371 * 2 * Math.atan2(
    Math.sqrt(haversine),
    Math.sqrt(1 - haversine)
  );
}

function unwrapLongitude(longitude, referenceLongitude) {
  let unwrappedLongitude = longitude;
  while (unwrappedLongitude - referenceLongitude > 180) {
    unwrappedLongitude -= 360;
  }
  while (unwrappedLongitude - referenceLongitude < -180) {
    unwrappedLongitude += 360;
  }
  return unwrappedLongitude;
}

function unwrapRouteLongitudes(routePath) {
  let previousLongitude = routePath[0]?.[1];
  return routePath.map((point, index) => {
    if (index === 0) {
      return point;
    }

    const longitude = unwrapLongitude(point[1], previousLongitude);
    previousLongitude = longitude;
    return [point[0], longitude];
  });
}

function findSeaLaneRoute(startNode, endNode) {
  if (!SEA_LANE_ADJACENCY[startNode] || !SEA_LANE_ADJACENCY[endNode]) {
    return [];
  }

  const unvisited = new Set(Object.keys(SEA_WAYPOINTS));
  const distances = new Map(
    [...unvisited].map(node => [node, Infinity])
  );
  const previous = new Map();
  distances.set(startNode, 0);

  while (unvisited.size > 0) {
    let currentNode = null;
    let shortestDistance = Infinity;

    for (const node of unvisited) {
      const distance = distances.get(node);
      if (distance < shortestDistance) {
        currentNode = node;
        shortestDistance = distance;
      }
    }

    if (currentNode === null || !Number.isFinite(shortestDistance)) {
      break;
    }
    if (currentNode === endNode) {
      break;
    }

    unvisited.delete(currentNode);
    for (const neighbor of SEA_LANE_ADJACENCY[currentNode]) {
      if (!unvisited.has(neighbor)) {
        continue;
      }

      const distance = shortestDistance + greatCircleDistance(
        SEA_WAYPOINTS[currentNode],
        SEA_WAYPOINTS[neighbor]
      );
      if (distance < distances.get(neighbor)) {
        distances.set(neighbor, distance);
        previous.set(neighbor, currentNode);
      }
    }
  }

  if (startNode !== endNode && !previous.has(endNode)) {
    return [];
  }

  const route = [endNode];
  while (route[0] !== startNode) {
    const predecessor = previous.get(route[0]);
    if (!predecessor) {
      return [];
    }
    route.unshift(predecessor);
  }
  return route;
}

function createMaritimeWaypoints(origin, destination) {
  const seaLane = findSeaLaneRoute(
    origin.accessNode,
    destination.accessNode
  );
  if (seaLane.length === 0) {
    return [origin.coordinates, destination.coordinates];
  }

  const waypoints = [
    origin.coordinates,
    ...(origin.approach || []),
    ...seaLane.map(node => SEA_WAYPOINTS[node]),
    ...(destination.approach || []).slice().reverse(),
    destination.coordinates
  ];

  return waypoints.filter((point, index) => (
    index === 0
    || point[0] !== waypoints[index - 1][0]
    || point[1] !== waypoints[index - 1][1]
  ));
}

function createRoutePath(waypoints) {
  if (waypoints.length < 2) {
    return waypoints;
  }

  const routePath = [];
  for (let index = 0; index < waypoints.length - 1; index += 1) {
    const start = waypoints[index];
    const end = waypoints[index + 1];
    const segmentCount = Math.max(
      2,
      Math.ceil(greatCircleDistance(start, end) / 120)
    );

    for (let step = 0; step < segmentCount; step += 1) {
      routePath.push(
        interpolateGreatCircle(start, end, step / segmentCount)
      );
    }
  }

  routePath.push(waypoints[waypoints.length - 1]);
  return unwrapRouteLongitudes(routePath);
}

function interpolateRoute(routePath, fraction) {
  if (routePath.length === 0) {
    return null;
  }
  if (routePath.length === 1) {
    return [...routePath[0]];
  }

  const segmentLengths = routePath.slice(1).map((point, index) => (
    greatCircleDistance(routePath[index], point)
  ));
  const totalDistance = segmentLengths.reduce(
    (total, distance) => total + distance,
    0
  );
  if (totalDistance === 0) {
    return [...routePath[0]];
  }

  let remainingDistance = totalDistance * Math.max(
    0,
    Math.min(1, fraction)
  );
  for (let index = 0; index < segmentLengths.length; index += 1) {
    const segmentLength = segmentLengths[index];
    if (remainingDistance <= segmentLength || index === segmentLengths.length - 1) {
      const position = interpolateGreatCircle(
        routePath[index],
        routePath[index + 1],
        segmentLength === 0 ? 0 : remainingDistance / segmentLength
      );
      position[1] = unwrapLongitude(position[1], routePath[index][1]);
      return position;
    }
    remainingDistance -= segmentLength;
  }

  return [...routePath[routePath.length - 1]];
}

function FitRouteBounds({ bounds }) {
  const map = useMap();

  useEffect(() => {
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 7 });
  }, [bounds, map]);

  return null;
}

function ResizeMap() {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container);
    map.invalidateSize();

    return () => observer.disconnect();
  }, [map]);

  return null;
}

export default function ShipRouteMap({ shipment, stages, formatDate }) {
  const origin = resolvePort(shipment.origin);
  const destination = resolvePort(shipment.destination);
  const currentStageIndex = stages.indexOf(shipment.current_status);
  const progress = currentStageIndex < 0
    ? 0
    : currentStageIndex / Math.max(1, stages.length - 1);
  const routePath = useMemo(() => (
    origin && destination
      ? createRoutePath(createMaritimeWaypoints(origin, destination))
      : []
  ), [origin, destination]);
  const bounds = useMemo(() => (
    routePath.length > 1
      ? L.latLngBounds(routePath)
      : null
  ), [routePath]);
  const routeCenter = useMemo(() => interpolateRoute(routePath, 0.5), [routePath]);
  const estimatedPosition = useMemo(() => (
    interpolateRoute(routePath, progress)
  ), [routePath, progress]);
  const originIcon = useMemo(() => L.divIcon({
    className: "ship-route-map__port-icon ship-route-map__port-icon--origin",
    html: "<span aria-hidden=\"true\"></span>",
    iconSize: [18, 18],
    iconAnchor: [9, 9]
  }), []);
  const destinationIcon = useMemo(() => L.divIcon({
    className: "ship-route-map__port-icon ship-route-map__port-icon--destination",
    html: "<span aria-hidden=\"true\"></span>",
    iconSize: [18, 18],
    iconAnchor: [9, 9]
  }), []);
  const shipIcon = useMemo(() => L.divIcon({
    className: "ship-route-map__ship-icon",
    html: "<span role=\"img\" aria-label=\"Estimated ship position\">🚢</span>",
    iconSize: [38, 38],
    iconAnchor: [19, 19]
  }), []);
  const eta = formatDate(shipment.estimated_delivery_date);

  return (
    <section className="ship-route-map" aria-label="Estimated ship route map">
      <div className="ship-route-map__header">
        <div>
          <p className="ship-route-map__eyebrow">Estimated route map</p>
          <h4>{formatPortName(shipment.origin)} <span aria-hidden="true">→</span> {formatPortName(shipment.destination)}</h4>
        </div>
        <div className="ship-route-map__summary">
          <span><strong>Shipment</strong> {shipment.shipment_id}</span>
          <span><strong>Status</strong> {shipment.current_status}</span>
          <span><strong>Est. delivery</strong> {eta || "Not available"}</span>
        </div>
      </div>

      <p className="ship-route-map__disclaimer">
        The ship position is estimated from shipment status, not live GPS/AIS.
        The route follows configured sea waypoints and is not navigational guidance.
      </p>

      {!origin || !destination ? (
        <p className="ship-route-map__unavailable" role="status">
          Map unavailable: coordinates are not configured for
          {" "}{formatPortName(!origin ? shipment.origin : shipment.destination)}.
        </p>
      ) : (
        <>
          <div className="ship-route-map__canvas">
            <MapContainer
              key={`${origin.label}-${destination.label}`}
              className="ship-route-map__leaflet"
              center={routeCenter}
              zoom={4}
              scrollWheelZoom
            >
              <ResizeMap />
              <FitRouteBounds bounds={bounds} />
              <TileLayer
                attribution="&copy; OpenStreetMap contributors"
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <Polyline
                positions={routePath}
                pathOptions={{
                  color: "#087cc1",
                  opacity: 0.96,
                  weight: 4,
                  lineCap: "round",
                  lineJoin: "round",
                  smoothFactor: 1
                }}
              />
              <Marker position={routePath[0]} icon={originIcon} title="Origin port">
                <Tooltip direction="top" offset={[0, -8]} permanent>
                  Origin: {formatPortName(origin.label)}
                </Tooltip>
                <Popup>Origin: {formatPortName(origin.label)}</Popup>
              </Marker>
              <Marker
                position={routePath[routePath.length - 1]}
                icon={destinationIcon}
                title="Destination port"
              >
                <Tooltip direction="top" offset={[0, -8]} permanent>
                  Destination: {formatPortName(destination.label)}
                </Tooltip>
                <Popup>Destination: {formatPortName(destination.label)}</Popup>
              </Marker>
              <Marker
                position={estimatedPosition}
                icon={shipIcon}
                title="Estimated ship position (simulated)"
                zIndexOffset={1000}
              >
                <Tooltip direction="top" offset={[0, -18]} permanent>
                  Estimated position · {Math.round(progress * 100)}%
                </Tooltip>
              </Marker>
            </MapContainer>
          </div>
          <div className="ship-route-map__legend" aria-label="Map legend">
            <span><i className="ship-route-map__legend-dot ship-route-map__legend-dot--origin" />Origin</span>
            <span><i className="ship-route-map__legend-ship">🚢</i>Estimated ship</span>
            <span><i className="ship-route-map__legend-dot ship-route-map__legend-dot--destination" />Destination</span>
          </div>
        </>
      )}
    </section>
  );
}
