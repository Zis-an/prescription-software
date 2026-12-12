# Pharma bind + spotlight demo (8 Dec client package)

**Related:** [`CLIENT_DELIVERY_DEC31.md`](./CLIENT_DELIVERY_DEC31.md)

Two separate features on Admin `http://127.0.0.1:5173/client.html` → **Pharma bind**:

| Feature | What it does |
|---|---|
| **Pharma bind** | Catalog brand + generic + company → pin search for selected doctors |
| **Spotlight** | Screen ad (image/title) on doctor desk — does **not** change search |

## Script

1. Open Admin client → Pharma bind.
2. **Product:** search/select brand (e.g. Seclo), generic (Omeprazole), company (Square) from dropdowns only.
3. **Doctors:** Selected → tick Dr Ayesha → **Save bind**.
4. Optional **Spotlight:** enable, image `/sponsor-demo.svg`, tick Ayesha → **Save spotlight**.
5. Doctor web/desktop starter: sign in (seed Ayesha `+8801711000000` / BMDC `A-54321` / OTP `123456`). Header shows **doctor name + BMDC + chamber** (main-branch chrome, no full workbench nav).
6. Doctor Ayesha (bound Amodis/Amlodipine): search `amlod`, `amodis`, or rival brand `Cab 5` → **Amodis first**. Unrelated search (e.g. `seclo`) → no Amodis force-pin.
7. Doctor Imran (unbound): same searches → no forced pin; no spotlight if not selected for the ad.
