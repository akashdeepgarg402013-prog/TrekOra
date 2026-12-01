# Hiking and walking directory

The Trek mood combines the nine established Trackora trek pins and the named hiking and foot routes in an OpenStreetMap snapshot. The November 30, 2026 snapshot contains 1,250 imported routes. The directory points to their underlying OpenStreetMap relations. A pin is the center of the route’s mapped extent. Routing in a downloaded map uses the pedestrian ways in that map.

Regenerate from the current sources with Node.js 22.13 or later.

```sh
node scripts/build-trek-directory.mjs
```

Alternatively, pass a saved Overpass JSON response and a simplified geoBoundaries India ADM1 GeoJSON file as the first and second arguments. The generator contains the exact Overpass query and source URLs. It selects named hiking, walking and foot relations in the India country area, omits inaccessible or disused relations and placeholder records, checks the center against state polygons, and removes close name matches to existing guides. Each imported record retains its stable OpenStreetMap relation ID.

The source snapshot is dated 2026-11-30T10:24:21Z. State assignment uses the simplified geoBoundaries gbOpen IND ADM1 boundary set with ID IND-ADM1-1811400. A route crossing several states is listed under the state containing its center. GeoNames powers the separate nationwide place directory.

The adapted OpenStreetMap data is available under Open Database License 1.0 as a machine-readable download in public/india-hiking-routes.json.gz. © OpenStreetMap contributors. The state polygons were provided by the DataMeet India community and the Election Commission of India under CC BY 2.5 IN. [OpenStreetMap](https://www.openstreetmap.org/copyright) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) · [geoBoundaries metadata](https://www.geoboundaries.org/api/current/gbOpen/IND/ADM1/) · [CC BY 2.5 IN](https://creativecommons.org/licenses/by/2.5/in/)
