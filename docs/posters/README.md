# Clinical OS wiring poster

**A2 landscape** wiring & behavior map for wall tracing.

| File | Contents |
|---|---|
| [`clinical-os-data-flow-map.png`](./clinical-os-data-flow-map.png) | App cards (SEND/BACK inside) → Nest API → Postgres/local · behaviors · traces A/B/C |

## How to read

- Left cards = apps (SEND / BACK / NEED text is **inside** each card)
- Green hub = Nest API routes
- Right = Postgres / local disk
- Bottom = expected behaviors + trace recipes

## Print

- **A2 landscape**, color, **100% / actual size** (or scale to A3 if needed)
- Body ≈11–13 pt · headers ≈14–16 pt

```bash
python scripts/generate-architecture-poster.py
```
