export interface EyeMeasurement {
  sph?: string | null;
  cyl?: string | null;
  axis?: number | null;
  va?: string | null;
}

export type TestType = 'OLD_LENS' | 'AR_READING' | 'MANUAL_TESTING' | 'SPECTACLE';

export interface PrescriptionTest {
  id?: string;
  prescriptionId?: string;
  testType: TestType;
  rightEyeDv?: EyeMeasurement;
  rightEyeNv?: EyeMeasurement;
  rightEyeAdd?: string | null;
  rightEyePd?: string | null;
  leftEyeDv?: EyeMeasurement;
  leftEyeNv?: EyeMeasurement;
  leftEyeAdd?: string | null;
  leftEyePd?: string | null;
  /** Inter-pupillary distance for both eyes together. */
  totalPd?: string | null;
}

export interface Prescription {
  id: string;
  customerId: string;
  prescriptionNumber?: string;
  /** Snapshot of the customer at save time, so lists need no join. */
  customerName?: string;
  customerPhone?: string;
  patientName?: string;
  patientMobile?: string;
  patientEmail?: string;
  patientDob?: string | null;
  patientAge?: string | null;
  patientGender?: string | null;
  isForFamilyMember?: boolean;
  doctorName?: string;
  doctorRegistrationNumber?: string;
  prescriptionDate?: string;
  patientId?: string;
  doctorId?: string | null;
  prescriptionType: 'EYEWEAR' | 'CONTACT_LENS';
  cardDescription?: string | null;
  countInRecords: boolean;
  lensTypes: string[];
  notes?: string | null;
  tests: PrescriptionTest[];
  createdAt: string;
  updatedAt: string;
}
