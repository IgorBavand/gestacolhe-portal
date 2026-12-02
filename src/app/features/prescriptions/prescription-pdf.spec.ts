import { createPrescriptionPdf } from './prescription-pdf';

describe('PDF da receita', () => {
  it('renders the Vida Materna logo in the PDF with the stored prescription', async () => {
    const fetchLogo = spyOn(window, 'fetch').and.callThrough();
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
    expect(fetchLogo).toHaveBeenCalledWith(new URL('assets/prescriptions/vida-materna.png', document.baseURI));
    expect(new TextDecoder().decode(bytes)).toContain('/Subtype /Image');
    expect(bytes.length).toBeGreaterThan(1000);
  });
});
