# Unser Einkauf

Gemeinsame Einkaufsliste für zwei Handys, mit Firestore als Datenbank.

- `index.html`, `core.js`, `app.js`: Oberfläche und Berechnung von Vorschlägen und Laufwegen
- `web/`: Firestore-Anschluss, Service Worker, Build
- `docs/`: fertige App, wird von GitHub Pages ausgeliefert

Bauen: `cd web && npm install && node build.mjs`

Die Firebase-Werte stehen in `web/config.js`. Der Listencode und die Firestore-Regeln gehören nicht in dieses Repository.
