# Pharma bind demo (Dec 31 package)

**Related:** [`CLIENT_DELIVERY_DEC31.md`](./CLIENT_DELIVERY_DEC31.md), [`DEMO_CLINIC_DAY.md`](./DEMO_CLINIC_DAY.md)

Prove: bound doctor gets **spotlight** (left/bottom under queue) + **company search boost**; unbound doctor does not.

## Seed (after `npx prisma db seed`)

| Role | Login | Bind |
|---|---|---|
| Doctor A (bound) | phone `+8801711000000` · OTP `123456` · Dr Ayesha | `sponsorCompany=Square`, selected |
| Doctor B (unbound) | phone `+8801711000010` · OTP `123456` · Dr Imran | none |
| Super Admin | `superadmin@clinicalos.local` / `SuperAdmin123!` | Pharma bind UI |
| Assistant | `assistant@clinicalos.local` / `Assistant123!` | queue |

Spotlight product seed: **Seclo 20 mg** · image `/sponsor-demo.svg`.

## Script (~5 minutes)

1. Open Admin → **http://127.0.0.1:5173/client.html** → Pharma bind. Confirm company **Square**, Ayesha ticked, Imran not.
2. Assistant checks in Karim (serial/vitals/fee) on **http://127.0.0.1:5174/client.html**.
3. Doctor Ayesha on desktop/workbench: confirm spotlight under queue; search `amod` — **Square** Amodis rows fill the top.
4. Sign out; Doctor Imran: same search — mixed companies (no Square-only stack); **no** spotlight.
5. Ayesha: add line → Sign & print (no mic / Super Controls / subscriptions in the story).

## Unlock

```powershell
powershell -File scripts/client-demo-unlock.ps1 -Parts B,D,C
```
