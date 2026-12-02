import { PdfTemplate, PdfTextField, renderPdf } from './pdfme-renderer';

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

const teal = '#155e63';
const ink = '#172a2a';

function field(name: string, y: number, height: number, fontSize = 11, fontColor = ink, x = 18, width = 174): PdfTextField {
  return { name, type: 'text', position: { x, y }, width, height, fontSize, fontColor, lineHeight: 1.25 };
}

function section(name: string, content: string, y: number): PdfTextField {
  return {
    ...field(name, y, 9, 11, '#ffffff'), readOnly: true, content, backgroundColor: teal,
    padding: { top: 1.6, right: 3, bottom: 0, left: 3 }
  };
}

function detail(name: string, y: number, x = 18, width = 85): PdfTextField {
  return {
    ...field(name, y, 21, 10, ink, x, width), backgroundColor: '#eff7f6',
    dynamicFontSize: { min: 9, max: 10, fit: 'vertical' },
    padding: { top: 1.5, right: 2, bottom: 0, left: 2 }
  };
}

const template: PdfTemplate = {
  basePdf: {
    width: 210,
    height: 297,
    padding: [55, 18, 63, 18],
    staticSchema: [
      {
        name: 'brand-logo', type: 'image', position: { x: 18, y: 12 }, width: 69, height: 37.64,
        readOnly: true, content: '{logo}'
      },
      { ...field('document-title', 13, 12, 23, teal, 93, 99), readOnly: true, content: 'Receita médica' },
      {
        ...field('clinic-header', 28, 24, 12, ink, 93, 99), readOnly: true, content: '{clinic}',
        dynamicFontSize: { min: 9, max: 12, fit: 'vertical' }
      },
      section('physician-section', 'Médico prescritor', 238),
      { ...field('physician-footer', 249, 27, 10), readOnly: true, content: '{physician}' },
      {
        ...field('signature-footer', 280, 10, 9, '#852d2d'),
        readOnly: true,
        backgroundColor: '#fff1eb',
        padding: { top: 1.7, right: 3, bottom: 0, left: 3 },
        content: 'Cópia sem assinatura digital. Sem validade para dispensação.'
      }
    ]
  },
  schemas: [[
    section('patient-section', 'Dados da paciente', 56),
    field('metadata', 68, 21),
    section('medicine-section', 'Medicamento prescrito', 91),
    { ...field('drug', 103, 14, 14, teal), dynamicFontSize: { min: 9, max: 14, fit: 'vertical' } },
    { ...field('strength', 118, 13), dynamicFontSize: { min: 9, max: 11, fit: 'vertical' } },
    detail('dose', 134),
    detail('route', 134, 107),
    detail('frequency', 157),
    detail('duration', 157, 107),
    detail('quantity', 180, 18, 174),
    { ...field('instructions', 205, 13, 11), overflow: 'expand' }
  ]]
};

const issueDate = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Fortaleza'
});
const compact = (value: string) => value.replace(/\s+/g, ' ').trim();

async function loadLogo(): Promise<string> {
  const response = await fetch(new URL('assets/prescriptions/vida-materna.png', document.baseURI));
  if (!response.ok) throw new Error('Não foi possível carregar a logo da receita.');
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function createPrescriptionPdf(prescription: Prescription): Promise<Uint8Array> {
  const drug = prescription.medication;
  return renderPdf(template, {
    logo: await loadLogo(),
    clinic: compact(prescription.clinicName),
    metadata: compact(prescription.patientName) + '\nEmitida em ' + issueDate.format(new Date(prescription.issuedAt)) +
      ' · Telemedicina',
    drug: compact(drug.medicine),
    strength: 'Apresentação ou concentração: ' + compact(drug.strength),
    dose: 'Dose\n' + compact(drug.dose),
    route: 'Via de administração\n' + compact(drug.route),
    frequency: 'Frequência\n' + compact(drug.frequency),
    duration: 'Duração\n' + compact(drug.duration),
    quantity: 'Quantidade\n' + compact(drug.quantity),
    instructions: drug.instructions.trim() ? 'Orientações adicionais\n' + drug.instructions.replace(/\r\n?/g, '\n').trim() : '',
    physician: compact(prescription.physicianName) +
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
