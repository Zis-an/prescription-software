export interface DoctorProfile {
  id: string;
  name: string;
  qualification: string;
  bmdc: string;
  phone: string;
  email: string;
  specialty: string;
  role: string;
}

export interface Chamber {
  id: string;
  name: string;
  address: string;
  phone: string;
  hours: string;
  fee: number;
  feeBdt: number;
  logoUrl: string;
  padAccent: string;
  paperDefault: string;
  active: boolean;
  isActive: boolean;
}

export interface DoctorSession {
  user: Record<string, unknown>;
  doctor: DoctorProfile;
  chambers: Chamber[];
  activeChamberId: string | null;
  loggedInAt: string;
  auth?: Record<string, unknown> | null;
}

export interface Patient {
  id: string;
  name: string;
  nameBn: string;
  ageYears: number | null;
  sex: string;
  phone: string;
  allergies: string[];
  conditions: string[];
  lastVisit: string;
  weightKg?: number | null;
  heightCm?: number | null;
  bloodGroup: string;
  address: string;
  chronicMeds: string[];
}

export interface QueueRow {
  id: string;
  serial: number;
  status: string;
  feeBdt: number | null;
  patientId: string;
  patient: Patient | null;
  vitals: Record<string, unknown> | null;
  checkedInAt: string;
  chamberId: string;
}

export interface MedicineHit {
  id: string;
  medicineId: string;
  brand: string;
  generic: string;
  strength: string;
  form: string;
  company: string;
  dar: string;
  system: string;
  useFor: string;
  priceBdt?: number | null;
  tags: string[];
}

export interface RxLineDraft {
  key: string;
  medicineId?: string;
  brand: string;
  generic: string;
  strength: string;
  dose: string;
  frequency: string;
  durationDays: number;
  instruction: string;
}

export interface Prescription {
  id: string;
  patientId: string;
  chamberId: string;
  status: string;
  chiefComplaint: string;
  diagnosis: string;
  advice: string;
  adviceBn: string;
  followUpDate: string;
  authoredOn: string;
  shareToken?: string;
  verifyCode?: string;
  medications: Array<{
    drugId: string;
    medicineId?: string;
    brand: string;
    generic: string;
    strength: string;
    dose: string;
    frequency: string;
    durationDays: number;
    instruction: string;
  }>;
}
