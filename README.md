# PigiSoit – Tallinna sõiduajad (web)

Web version of the Tallinn bus/tram app: works on iPhone and Android in the browser and can be added to the home screen.

**Open:** https://nobody769.github.io/PigiSoit/

- Live departures, nearest stops, favourites, stop / line / trip screens
- Route search: from/to, leave at / be there by, saved places, recent searches, live delays,
  real footpath walks, change warnings, TLT notices, "Vaata" map preview
- Saved trips: map with road lines, estimated position of your bus, in-app guidance, calendar reminder
- Offline timetables (rebuilt every night by GitHub Actions from Tallinn's open GTFS data)

Data: transport.tallinn.ee (timetable, live departures), OpenStreetMap (map tiles via OpenFreeMap,
walking routes via FOSSGIS OSRM/Valhalla, address search via Photon), tlt.ee (notices).
