interface PdfTextField {
  name: string;
  type: 'text';
  position: { x: number; y: number };
  width: number;
  height: number;
  fontSize: number;
  fontColor: string;
  lineHeight: number;
  readOnly?: boolean;
  content?: string;
  overflow?: 'expand';
}

export interface PdfTemplate {
  basePdf: { width: number; height: number; padding: [number, number, number, number]; staticSchema?: PdfTextField[] };
  schemas: PdfTextField[][];
}

export function renderPdf(template: PdfTemplate, values: Record<string, string>): Promise<Uint8Array>;
