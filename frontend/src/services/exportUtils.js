import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function downloadCsv(filename, headers, rows) {
  const escape = (val) => {
    const s = val === null || val === undefined ? '' : String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadBulkImportTemplate() {
  const headers = [
    'name',
    'variant_label',
    'sku',
    'barcode',
    'category',
    'base_unit',
    'bulk_unit',
    'conversion_factor',
    'min_stock_alert',
    'buy_price',
    'sell_price',
    'gst_rate',
    'track_expiry',
    'track_serial',
    'initial_stock',
    'batch_number',
    'expiry_date',
  ];
  const sample = [
    [
      'Organic Whole Wheat Flour',
      '5kg Bag',
      'CSV-FLOUR-05',
      '890123450001',
      'Staples',
      'kg',
      'sacks',
      '50',
      '10',
      '42',
      '55',
      '5',
      'true',
      'false',
      '100',
      'B-CSV-01',
      '2027-06-30',
    ],
  ];
  downloadCsv('ims_product_import_template.csv', headers, sample);
}

export function exportOrderPdf(order, workspace) {
  const doc = new jsPDF();
  const isDispatch = order.order_type === 'DISPATCH';
  const title = isDispatch
    ? 'DELIVERY CHALLAN / DISPATCH NOTE'
    : order.order_type === 'SHOPPING_LIST'
      ? 'HOUSEHOLD GROCERY SHOPPING LIST'
      : order.order_type === 'PURCHASE_ORDER'
        ? 'PURCHASE ORDER'
        : 'TAX INVOICE / POS RECEIPT';

  doc.setFontSize(16);
  doc.text(workspace?.name || 'OmniStock IMS', 14, 18);
  doc.setFontSize(11);
  doc.setTextColor(80);
  doc.text(title, 14, 25);

  doc.setFontSize(9);
  doc.setTextColor(40);
  doc.text(`Document #: ${order.order_number}`, 14, 34);
  doc.text(`Date: ${new Date(order.created_at).toLocaleString()}`, 14, 39);
  if (order.contact_name) doc.text(`Party: ${order.contact_name}`, 14, 44);
  if (order.payment_method && order.payment_method !== 'NONE') {
    doc.text(`Payment: ${order.payment_method}`, 130, 34);
  }
  if (order.eway_bill_number) doc.text(`e-Way Bill: ${order.eway_bill_number}`, 130, 39);
  if (order.vehicle_number) doc.text(`Vehicle: ${order.vehicle_number}`, 130, 44);

  autoTable(doc, {
    startY: 52,
    head: [['Item', 'SKU', 'Batch', 'Qty', 'Unit Price', 'Tax %', 'Line Total']],
    body: (order.items || []).map((it) => [
      it.product_name,
      it.sku,
      it.batch_number || '-',
      `${it.display_quantity || it.quantity} ${it.display_unit || ''}`,
      `${workspace?.currency || 'INR'} ${it.unit_price.toFixed(2)}`,
      `${it.tax_rate}%`,
      `${workspace?.currency || 'INR'} ${it.line_total.toFixed(2)}`,
    ]),
  });

  const finalY = doc.lastAutoTable.finalY + 10;
  doc.setFontSize(10);
  doc.text(`Subtotal: ${workspace?.currency || 'INR'} ${order.subtotal.toFixed(2)}`, 140, finalY);
  if (order.tax_amount > 0) {
    if (order.cgst_amount > 0) {
      doc.text(`CGST: ${order.cgst_amount.toFixed(2)} | SGST: ${order.sgst_amount.toFixed(2)}`, 140, finalY + 6);
    } else if (order.igst_amount > 0) {
      doc.text(`IGST: ${order.igst_amount.toFixed(2)}`, 140, finalY + 6);
    }
  }
  doc.setFontSize(12);
  doc.text(`Grand Total: ${workspace?.currency || 'INR'} ${order.total_amount.toFixed(2)}`, 140, finalY + 14);

  doc.save(`${order.order_number}.pdf`);
}

export function exportValuationReportPdf(workspace, analytics, products) {
  const doc = new jsPDF();
  doc.setFontSize(16);
  doc.text(`${workspace.name} — Stock Valuation & Tax Summary`, 14, 18);
  doc.setFontSize(9);
  doc.text(`Mode: ${workspace.mode} | Valuation Method: ${workspace.valuation_method} | Generated: ${new Date().toLocaleString()}`, 14, 25);

  doc.setFontSize(10);
  doc.text(`Total SKUs: ${analytics.summary.total_skus}   Total Cost Value: ${workspace.currency} ${analytics.summary.total_cost_valuation.toFixed(2)}   Retail Value: ${workspace.currency} ${analytics.summary.total_retail_valuation.toFixed(2)}`, 14, 34);

  autoTable(doc, {
    startY: 42,
    head: [['Product', 'SKU', 'Stock', 'Min Alert', 'Buy Price', 'Stock Value']],
    body: products.map((p) => [
      p.variant_label ? `${p.name} (${p.variant_label})` : p.name,
      p.sku,
      `${p.current_stock} ${p.base_unit}`,
      `${p.min_stock_alert} ${p.base_unit}`,
      `${p.default_buy_price.toFixed(2)}`,
      `${(p.current_stock * p.default_buy_price).toFixed(2)}`,
    ]),
  });

  doc.save(`${workspace.name.replace(/\s+/g, '_')}_valuation_report.pdf`);
}
