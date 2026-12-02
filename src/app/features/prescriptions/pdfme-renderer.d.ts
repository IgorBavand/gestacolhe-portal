interface PdfField {
  name: string;
  position: { x: number; y: number };
  width: number;
  height: number;
  readOnly?: boolean;
  content?: string;
}

export interface PdfTextField extends PdfField {
  type: 'text';
  fontSize: number;
  fontColor: string;
  lineHeight: number;
  backgroundColor?: string;
  padding?: { top: number; right: number; bottom: number; left: number };
  dynamicFontSize?: { min: number; max: number; fit: 'vertical' };
  overflow?: 'expand';
}

interface PdfImageField extends PdfField {
  type: 'image';
}

export interface PdfTemplate {
  basePdf: {
    width: number;
    height: number;
    padding: [number, number, number, number];
    staticSchema?: (PdfTextField | PdfImageField)[];
  };
  schemas: PdfTextField[][];
}

export function renderPdf(template: PdfTemplate, values: Record<string, string>): Promise<Uint8Array>;
