/**
 * Clinical OS API bridge — JWT auth + patients / queue / prescriptions / medicines.
 * Default base: http://localhost:3001 (Electron injects CLINICAL_OS_API_URL after load).
 */
(function (global) {
  const TOKEN_KEY = "cos.doctor.token";
  const SESSION_KEY = "cos.doctor.session";

  function apiBase() {
    if (global.CLINICAL_OS_API_URL) return String(global.CLINICAL_OS_API_URL).replace(/\/$/, "");
    const meta = document.querySelector('meta[name="clinical-os-api"]');
    if (meta && meta.content) return String(meta.content).replace(/\/$/, "");
    return "http://localhost:3001";
  }

  function getToken() {
    return localStorage.getItem(TOKEN_KEY) || "";
  }

  function setToken(token) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
    // Keep sync engine authenticated with the same doctor JWT
    if (token) localStorage.setItem("cos.sync.token", token);
    else localStorage.removeItem("cos.sync.token");
  }

  function getSession() {
    try {
      return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    } catch {
      return null;
    }
  }

  function setSession(session) {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  }

  /** True only when a doctor JWT is present — avoids demo mode calling ranked API search. */
  function enabled() {
    return isAuthed();
  }

  const PENICILLIN_RE =
    /\b(penicillin|amoxicillin|ampicillin|flucloxacillin|cloxacillin|piperacillin|benzathine|phenoxymethylpenicillin)\b/i;

  function clinicalTags(generic, system, form) {
    const tags = [system, form].filter(Boolean);
    if (PENICILLIN_RE.test(String(generic || ""))) tags.push("penicillin");
    if (/\bibuprofen\b/i.test(String(generic || ""))) tags.push("nsaid");
    if (/\bsulfa|sulfamethoxazole|co-?trimoxazole\b/i.test(String(generic || ""))) {
      tags.push("sulfa");
    }
    return tags;
  }

  function isAuthed() {
    return !!getToken();
  }

  async function request(path, options = {}) {
    const base = apiBase();
    if (!base) throw new Error("API URL not configured");
    const headers = {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${base}${path}`, { ...options, headers });
    if (res.status === 401) {
      clearAuth();
      throw new Error("Session expired — sign in again");
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      const msg = Array.isArray(err.message) ? err.message.join(", ") : err.message;
      throw new Error(msg || res.statusText || "API request failed");
    }
    if (res.status === 204) return null;
    const text = await res.text();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      throw new Error("Server returned a non-JSON response");
    }
  }

  function clearAuth() {
    setToken("");
    setSession(null);
  }

  function mapUserToDoctor(user) {
    return {
      id: user.id,
      name: user.fullName,
      qualification: user.qualification || "MBBS",
      bmdc: user.bmdcNumber || "—",
      phone: user.phone || "",
      email: user.email || "",
      specialty: user.specialty || "",
      role: user.role,
    };
  }

  function mapChambers(user) {
    const links = user.chambers || [];
    return links.map((uc, i) => {
      const c = uc.chamber || uc;
      return {
        id: c.id,
        name: c.name,
        address: c.address || "",
        phone: c.phone || "",
        hours: c.hours || "",
        fee: c.feeBdt ?? 0,
        feeBdt: c.feeBdt ?? 0,
        logoUrl: c.logoUrl || "",
        padAccent: c.padAccent || "#0b5f4b",
        paperDefault: c.paperDefault || "a5",
        active: i === 0 || !!c.isActive,
        isActive: c.isActive !== false,
      };
    });
  }

  function mapPatient(p) {
    if (!p) return null;
    return {
      id: p.id,
      name: p.name,
      nameBn: p.nameBn || "",
      ageYears: p.ageYears,
      sex: p.sex || "",
      phone: p.phone || "",
      allergies: p.allergies || [],
      conditions: p.conditions || [],
      lastVisit: p.updatedAt ? String(p.updatedAt).slice(0, 10) : "",
      weightKg: p.weightKg,
      heightCm: p.heightCm,
      bloodGroup: p.bloodGroup || "",
      address: p.address || "",
      chronicMeds: p.chronicMeds || [],
      _source: "api",
    };
  }

  function mapQueueRow(row) {
    const vitals = row.vitalsJson || row.vitals || null;
    return {
      id: row.id,
      serial: row.serial,
      status: row.status,
      feeBdt: row.feeBdt,
      patientId: row.patientId || row.patient?.id,
      patient: mapPatient(row.patient),
      vitals,
      checkedInAt: row.createdAt
        ? new Date(row.createdAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
        : "—",
      chamberId: row.chamberId,
      _source: "api",
    };
  }

  function mapPrescription(rx) {
    const lines = rx.lines || [];
    return {
      id: rx.id,
      patientId: rx.patientId,
      chamberId: rx.chamberId,
      status: String(rx.status || "").toLowerCase(),
      chiefComplaint: rx.chiefComplaint || "",
      diagnosis: rx.diagnosis || "",
      advice: rx.advice || "",
      adviceBn: rx.adviceBn || "",
      followUpDate: rx.followUpDate
        ? String(rx.followUpDate).slice(0, 10)
        : "",
      authoredOn: rx.signedAt || rx.createdAt || new Date().toISOString(),
      shareToken: rx.shareToken,
      verifyCode: rx.verifyCode,
      medications: lines.map((l, i) => ({
        drugId: l.medicineId || l.externalId || `line-${i}`,
        medicineId: l.medicineId || undefined,
        brand: l.brand,
        generic: l.generic || "",
        strength: l.strength || "",
        form: "",
        dose: l.dose || "",
        frequency: l.frequency || "OD",
        durationDays: parseInt(String(l.duration || "").replace(/\D/g, ""), 10) || 5,
        instruction: l.instructions || "",
        instructionBn: l.instructionsBn || "",
        tags: clinicalTags(l.generic, "", ""),
      })),
      _source: "api",
    };
  }

  async function requestOtp(phone) {
    return request("/auth/otp/request", {
      method: "POST",
      body: JSON.stringify({ phone }),
    });
  }

  async function authStatus() {
    return request("/auth/status");
  }

  async function verifyBmdc(bmdc, phone) {
    return request("/auth/bmdc/verify", {
      method: "POST",
      body: JSON.stringify({ bmdc, phone }),
    });
  }

  async function login(credentials) {
    const body = {};
    if (credentials.email) body.email = credentials.email;
    if (credentials.phone) body.phone = credentials.phone;
    if (credentials.password) body.password = credentials.password;
    if (credentials.otp) body.otp = credentials.otp;
    if (credentials.bmdc) body.bmdc = credentials.bmdc;

    const data = await request("/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    });
    setToken(data.accessToken);
    const me = await request("/auth/me");
    if (me.role !== "DOCTOR" && me.role !== "SUPER_ADMIN" && me.role !== "ADMIN") {
      clearAuth();
      throw new Error("Doctor access required");
    }
    const session = {
      user: me,
      doctor: mapUserToDoctor(me),
      chambers: mapChambers(me),
      activeChamberId: mapChambers(me)[0]?.id || null,
      loggedInAt: new Date().toISOString(),
      auth: data.auth || null,
    };
    setSession(session);
    hydrateLocalDemo(session);
    return session;
  }

  /** Mirror API identity into ClinicalOSDB so existing chrome keeps working. */
  function hydrateLocalDemo(session) {
    if (!global.ClinicalOSDB) return;
    const db = ClinicalOSDB.ensure();
    db.doctor = { ...db.doctor, ...session.doctor };
    if (session.chambers?.length) {
      db.chambers = session.chambers;
      db.session = db.session || {};
      db.session.activeChamberId = session.activeChamberId || session.chambers[0].id;
    }
    ClinicalOSDB.save(db);
  }

  async function refreshSession() {
    if (!getToken()) return null;
    const me = await request("/auth/me");
    const session = {
      user: me,
      doctor: mapUserToDoctor(me),
      chambers: mapChambers(me),
      activeChamberId: getSession()?.activeChamberId || mapChambers(me)[0]?.id || null,
      loggedInAt: getSession()?.loggedInAt || new Date().toISOString(),
    };
    setSession(session);
    hydrateLocalDemo(session);
    return session;
  }

  function logout() {
    clearAuth();
  }

  async function searchMedicines(query, opts) {
    const options = opts || {};
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (options.system) params.set("system", options.system);
    params.set("limit", String(options.limit || 12));
    const rows = await request(`/medicines/search?${params.toString()}`);
    return rows.map((m) => ({
      id: m.externalId || m.id,
      medicineId: m.id,
      brand: m.brand,
      generic: m.generic,
      strength: m.strength || "",
      form: m.form || "",
      company: m.company || "",
      dar: m.dar || "",
      system: m.system || "",
      useFor: m.useFor || "",
      priceBdt: m.priceBdt,
      tags: clinicalTags(m.generic, m.system, m.form),
      boostScore: m.boostScore,
      searchRank: m.searchRank,
      _source: "api",
    }));
  }

  async function searchPatients(q) {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    const rows = await request(`/patients?${params.toString()}`);
    return rows.map(mapPatient);
  }

  async function getPatient(id) {
    return mapPatient(await request(`/patients/${id}`));
  }

  /** PATCH clinical / demographic fields. Assistants cannot send allergies/conditions/chronicMeds. */
  async function updatePatient(id, fields) {
    const body = {};
    const keys = [
      "name",
      "nameBn",
      "phone",
      "ageYears",
      "sex",
      "weightKg",
      "heightCm",
      "bloodGroup",
      "address",
      "chronicMeds",
      "allergies",
      "conditions",
    ];
    for (const k of keys) {
      if (fields[k] !== undefined) body[k] = fields[k];
    }
    return mapPatient(
      await request(`/patients/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      })
    );
  }

  async function listQueue(chamberId) {
    if (!chamberId) return [];
    const rows = await request(`/queue?chamberId=${encodeURIComponent(chamberId)}`);
    return rows.map(mapQueueRow);
  }

  async function updateQueueStatus(id, status) {
    return request(`/queue/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
  }

  async function prescriptionsForPatient(patientId) {
    const rows = await request(
      `/prescriptions?patientId=${encodeURIComponent(patientId)}&take=30`
    );
    return rows.map(mapPrescription);
  }

  async function signPrescription(payload) {
    const rx = await request("/prescriptions/sign", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return mapPrescription(rx);
  }

  /**
   * Deliver Rx share link + pharmacy verify code via SMS / WhatsApp.
   * Works in dry-run (console) until NOTIFY_* credentials are set on the API.
   */
  async function sharePrescription(id, opts = {}) {
    return request(`/prescriptions/${encodeURIComponent(id)}/share`, {
      method: "POST",
      body: JSON.stringify({
        channel: opts.channel || "sms",
        phone: opts.phone || undefined,
      }),
    });
  }

  async function notifyStatus() {
    return request("/notify/status");
  }

  function patientShareUrl(shareToken) {
    const base =
      global.CLINICAL_OS_PATIENT_URL ||
      (apiBase().includes("3001") ? "http://localhost:5175" : `${apiBase()}`);
    return `${String(base).replace(/\/$/, "")}/?token=${encodeURIComponent(shareToken)}`;
  }

  function activeChamberId() {
    const session = getSession();
    if (session?.activeChamberId) return session.activeChamberId;
    if (session?.chambers?.[0]?.id) return session.chambers[0].id;
    if (global.ClinicalOSDB) return ClinicalOSDB.activeChamber()?.id;
    return null;
  }

  function setActiveChamberId(id) {
    if (!id) return null;
    const session = getSession() || {};
    const chambers = session.chambers || [];
    if (chambers.length && !chambers.some((c) => c.id === id)) return null;
    const next = { ...session, activeChamberId: id };
    setSession(next);
    if (global.ClinicalOSDB?.setActiveChamber) {
      ClinicalOSDB.setActiveChamber(id);
    } else {
      hydrateLocalDemo(next);
    }
    return id;
  }

  function requireAuthOrRedirect() {
    if (isAuthed()) return true;
    const here = (location.pathname || "").split("/").pop() || "";
    if (here !== "login.html") {
      location.href = "login.html";
    }
    return false;
  }

  global.ClinicalOSApiClient = {
    TOKEN_KEY,
    SESSION_KEY,
    apiBase,
    enabled,
    isAuthed,
    getToken,
    getSession,
    login,
    requestOtp,
    authStatus,
    verifyBmdc,
    logout,
    refreshSession,
    hydrateLocalDemo,
    requireAuthOrRedirect,
    searchMedicines,
    searchPatients,
    getPatient,
    updatePatient,
    listQueue,
    updateQueueStatus,
    prescriptionsForPatient,
    signPrescription,
    sharePrescription,
    notifyStatus,
    patientShareUrl,
    activeChamberId,
    setActiveChamberId,
    clinicalTags,
    mapPatient,
    mapQueueRow,
    mapPrescription,
    request,
  };
})(window);
