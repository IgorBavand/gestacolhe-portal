// Keep pdfme's newer TypeScript declarations outside Angular 15's compiler.
export async function renderPdf(template, values) {
  const { generate } = await import('@pdfme/generator');
  return generate({ template, inputs: [values] });
}
