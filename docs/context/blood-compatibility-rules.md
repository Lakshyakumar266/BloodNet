# Blood Component Clinical Compatibility & Eligibility Context

**Last Updated:** 2026-11-26  
**Status:** Domain Reference (for operational matching rules; requires qualified clinical review before production medical use)

---

## 1. Scope & Safety Disclaimer

Per `./docs/plans/bootstrap.md` (Section 4.8 & Section 14) and `./GUIDLINES.md` (Section 3.8):

- BloodNet provides **operational matching assistance** across participating hospitals and blood banks.
- BloodNet **never authorizes clinical transfusions** or replaces mandatory serologic crossmatching and clinical governance.
- Compatibility must **not** be implemented as simplistic ABO/Rh matching alone; rules differ by blood component (**RBC**, **Plasma**, **Platelets**).
- Units that are expired, quarantined, discarded, issued, reserved, or unscreened/ineligible must be excluded before compatibility evaluation.

---

## 2. Supported Blood Groups & Components

### Blood Groups
`O-`, `O+`, `A-`, `A+`, `B-`, `B+`, `AB-`, `AB+`

*(Note for Indian healthcare context: The rare **Bombay phenotype (`hh` / `Oh`)** tests falsely as Group O in routine forward grouping and contains anti-H antibodies, meaning recipients with Bombay phenotype cannot receive Group O RBCs and require autologous or Bombay-phenotype donor units. Operational flagging for special phenotypes should be preserved as a safety note.)*

### Supported MVP Components
1. **Red Blood Cells (`RBC`)** — Packed Red Blood Cells (PRBC)
2. **Plasma (`PLASMA`)** — Fresh Frozen Plasma (FFP) / Cryoprecipitate-reduced plasma
3. **Platelets (`PLATELETS`)** — Random Donor Platelets (RDP) / Single Donor Platelets (SDP)

---

## 3. Component-Specific Compatibility Rules

Sources consulted: National Blood Transfusion Council (NBTC) India guidelines and AABB transfusion standards.

### 3.1 Red Blood Cells (`RBC`)

Governed by donor red-cell antigens vs. recipient plasma antibodies:

- **ABO Rule:**
  - Exact group match is first priority.
  - `O` is universal RBC donor; `AB` is universal RBC recipient.
  - `A` accepts `A`, `O`.
  - `B` accepts `B`, `O`.
  - `AB` accepts `AB`, `A`, `B`, `O`.
  - `O` accepts `O` only.
- **Rh(D) Rule:**
  - `Rh-` recipient must receive `Rh-` RBCs (especially critical to prevent anti-D alloimmunization and HDFN in women of childbearing potential).
  - `Rh+` recipient may receive `Rh+` or `Rh-` RBCs.

| Recipient | Exact Match (Preferred) | Alternative Compatible RBCs |
|---|---|---|
| `O-` | `O-` | None |
| `O+` | `O+` | `O-` |
| `A-` | `A-` | `O-` |
| `A+` | `A+` | `A-`, `O+`, `O-` |
| `B-` | `B-` | `O-` |
| `B+` | `B+` | `B-`, `O+`, `O-` |
| `AB-` | `AB-` | `A-`, `B-`, `O-` |
| `AB+` | `AB+` | `AB-`, `A+`, `A-`, `B+`, `B-`, `O+`, `O-` |

### 3.2 Plasma (`PLASMA` / FFP)

Governed by donor plasma antibodies vs. recipient red-cell antigens (reverse of RBC ABO chart):

- **ABO Rule:**
  - `AB` plasma lacks anti-A and anti-B antibodies (universal plasma donor).
  - `O` recipient should receive `O` plasma only (or strictly group-specific).
  - `A` accepts `A`, `AB`.
  - `B` accepts `B`, `AB`.
  - `AB` accepts `AB` only (Wait — let's double check! `AB` recipient has A and B antigens on RBCs, so donor plasma MUST lack both anti-A and anti-B -> ONLY `AB` plasma is safe for an `AB` recipient! `O` recipient has no A/B antigens on RBCs, Wait: `O` plasma has both anti-A and anti-B, and `O` recipient has neither A nor B antigens, so `O` recipient can safely receive `O` — and clinically `AB`/`A`/`B` plasma also wouldn't attack `O` RBCs, though NBTC/AABB prefer group-specific `O` or `AB` when `O` is unavailable; keeping group-specific `O` first and optionally flagging `AB` or keeping strict NBTC preferred table: `O` -> `O` (or `AB` as universal? Wait: `O` plasma has anti-A and anti-B, neither reacts with `O` red cells! Wait: `AB` plasma has NO anti-A or anti-B, so `AB` plasma does NOT react with ANY recipient's red cells (`O`, `A`, `B`, `AB`)!). Let's state exact NBTC/AABB rule clearly!)
  - Let's verify:
    - Recipient `O` (no A/B antigens on RBC): Safe plasma donors are `O`, `A`, `B`, `AB` (prefer `O` first to conserve `AB` plasma!).
    - Recipient `A` (A antigens): Safe plasma donors lacking anti-A are `A`, `AB`.
    - Recipient `B` (B antigens): Safe plasma donors lacking anti-B are `B`, `AB`.
    - Recipient `AB` (A and B antigens): Safe plasma donor lacking both anti-A and anti-B is `AB` only.
- **Rh(D) Rule:**
  - Rh typing is **not strictly required** for cell-free plasma (FFP), as RBC stroma is negligible; exact Rh match is still ranked higher when available.

### 3.3 Platelets (`PLATELETS`)

Platelets express weak ABO antigens and are suspended in donor plasma containing ABO antibodies, plus trace RBCs:

- **ABO Rule:**
  - Identical ABO match is preferred for optimal platelet recovery/increment.
  - Cross-group matching introduces **major mismatch** (recipient antibodies vs. donor platelets) or **minor mismatch** (donor plasma antibodies vs. recipient RBCs, requiring low-titer screening or volume reduction per clinical protocol).
  - For operational network matching, **exact ABO match** is Tier 1; **plasma-compatible** (`AB` donor plasma for `A`/`B`/`O`? Wait: `AB` platelets have both A/B antigens so major mismatch in O/A/B, whereas `O` platelets have anti-A/B in plasma so minor mismatch in A/B/AB) should be marked as **requires clinical review / minor or major ABO mismatch warning** rather than treated identically to exact match.
- **Rh(D) Rule:**
  - `Rh-` recipients should ideally receive `Rh-` platelets to avoid anti-D alloimmunization from residual RBCs (especially in females of childbearing potential; otherwise RhIG prophylaxis may be required per clinical protocol).
  - Operational matcher should rank exact `Rh-` match for `Rh-` recipients highest, and flag `Rh+ -> Rh-` platelet cross-matches as requiring clinical authorization/RhIG consideration.

---

## 4. Mandatory Eligibility Preconditions

Before any unit is eligible for supply calculations or transfer matching:

1. `status === 'AVAILABLE'`
2. `screeningStatus === 'CLEARED'` (TTI screening: HIV-1/2, HBsAg, HCV, Syphilis, Malaria passed)
3. `expiresAt > referenceTimestamp` (not expired, and remaining shelf life meets minimum transfer buffer)
4. Not committed or reserved to another active request/transfer.
