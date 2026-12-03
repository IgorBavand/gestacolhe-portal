import { firstValueFrom } from 'rxjs';
import { Portal } from '../../core/session';

export interface PrescribedMedicine {
  medicine: string;
  strength: string;
  dose: string;
  route: string;
  frequency: string;
  duration: string;
  quantity: string;
  instructions: string;
  catalogId?: number | null;
  doseValue?: number | null;
  doseUnit?: string | null;
  durationValue?: number | null;
  durationUnit?: 'HOURS' | 'DAYS' | 'WEEKS' | 'MONTHS' | null;
  quantityValue?: number | null;
  quantityUnit?: string | null;
}

export interface Prescription {
  id: string;
  issuedAt: string;
  clinicName: string;
  patientName: string;
  physicianName: string;
  registration: string;
  registrationRegion: string;
  medications: PrescribedMedicine[];
}

export async function downloadPrescription(portal: Portal, path: string, id: string) {
  const pdf = await firstValueFrom(portal.download(path + '/' + encodeURIComponent(id) + '/pdf'));
  const url = URL.createObjectURL(pdf);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'receita-' + id + '.pdf';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
