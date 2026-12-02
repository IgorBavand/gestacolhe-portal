import { createPrescriptionPdf } from './prescription-pdf';

describe('PDF da receita', () => {
  it('renders a PDF from the stored clinic, patient, and physician information', async () => {
    const bytes = await createPrescriptionPdf({
      id: 'receita-sintetica',
      issuedAt: '2026-12-02T15:00:00Z',
      clinicName: 'Clínica de teste',
      patientName: 'Paciente sintética',
      physicianName: 'Médico sintético',
      registration: '123',
      registrationRegion: 'CE',
      medication: {
        medicine: 'Medicamento sintético', strength: 'Apresentação de teste', dose: 'Dose de teste',
        route: 'Via de teste', frequency: 'Frequência de teste', duration: 'Duração de teste',
        quantity: 'Quantidade de teste', instructions: 'Orientação sintética'
      }
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(1000);
  });
});
