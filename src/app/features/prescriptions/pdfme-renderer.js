// Keep pdfme's newer TypeScript declarations outside Angular 15's compiler.
export async function renderPdf(template, values) {
  const [{ generate }, { image, text }] = await Promise.all([
    import('@pdfme/generator'),
    import('@pdfme/schemas')
  ]);
  return generate({ template, inputs: [values], plugins: { image, text } });
}
