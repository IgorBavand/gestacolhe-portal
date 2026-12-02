import { PdfTemplate, renderPdf } from './pdfme-renderer';

export interface PrescribedMedicine {
  medicine: string;
  strength: string;
  dose: string;
  route: string;
  frequency: string;
  duration: string;
  quantity: string;
  instructions: string;
}

export interface Prescription {
  id: string;
  issuedAt: string;
  clinicName: string;
  patientName: string;
  physicianName: string;
  registration: string;
  registrationRegion: string;
  medication: PrescribedMedicine;
}

function field(name: string, y: number, height: number, fontSize = 11, fontColor = '#172a2a', x = 18, width = 174): PdfTemplate['schemas'][number][number] {
  return { name, type: 'text', position: { x, y }, width, height, fontSize, fontColor, lineHeight: 1.25 };
}

const template: PdfTemplate = {
  basePdf: {
    width: 210,
    height: 297,
    padding: [43, 18, 66, 18],
    staticSchema: [
      { ...field('clinic-header', 18, 23, 16, '#155e63'), readOnly: true, content: '{clinic}' },
      { ...field('physician-footer', 234, 36, 11, '#155e63'), readOnly: true, content: '{physician}' },
      {
        ...field('signature-footer', 275, 14, 10, '#852d2d'),
        readOnly: true,
        content: 'Cópia sem assinatura digital. Sem validade para dispensação.'
      }
    ]
  },
  schemas: [[
    field('title', 45, 12, 23),
    field('metadata', 60, 20),
    field('drug', 82, 29, 13),
    field('dose', 112, 24, 10, '#172a2a', 18, 84),
    field('route', 112, 24, 10, '#172a2a', 108, 84),
    field('frequency', 138, 24, 10, '#172a2a', 18, 84),
    field('duration', 138, 24, 10, '#172a2a', 108, 84),
    field('quantity', 164, 17),
    { ...field('instructions', 183, 12, 10), overflow: 'expand' }
  ]]
};

const issueDate = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Fortaleza'
});
const compact = (value: string) => value.replace(/\s+/g, ' ').trim();

export function createPrescriptionPdf(prescription: Prescription): Promise<Uint8Array> {
  const drug = prescription.medication;
  return renderPdf(template, {
    clinic: compact(prescription.clinicName),
    title: 'Receita médica',
    metadata: 'Paciente: ' + compact(prescription.patientName) + '\nEmitida em: ' + issueDate.format(new Date(prescription.issuedAt)) +
      '\nModalidade: Telemedicina',
    drug: 'Medicamento: ' + compact(drug.medicine) + '\nApresentação ou concentração: ' + compact(drug.strength),
    dose: 'Dose\n' + compact(drug.dose),
    route: 'Via de administração\n' + compact(drug.route),
    frequency: 'Frequência\n' + compact(drug.frequency),
    duration: 'Duração\n' + compact(drug.duration),
    quantity: 'Quantidade: ' + compact(drug.quantity),
    instructions: drug.instructions.trim() ? 'Orientações\n' + drug.instructions.replace(/\r\n?/g, '\n').trim() : '',
    physician: 'Médico prescritor\n' + compact(prescription.physicianName) +
      '\nCRM-' + prescription.registrationRegion + ' ' + compact(prescription.registration) +
      '\nReferência da receita: ' + prescription.id
  });
}

export async function downloadPrescription(prescription: Prescription) {
  const pdf = await createPrescriptionPdf(prescription);
  const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'receita-' + prescription.id + '.pdf';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
