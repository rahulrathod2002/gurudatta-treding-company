import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import type {
  DailyStats,
  Party,
  PartyLedgerEntry,
  PurchaseEntry,
  SaleEntry,
} from '@/types/models';
import { formatCurrency, formatDateDisplay, formatWeight, roundMoney } from '@/utils/formatters';

function escapeHtml(value: string | number | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const BASE_CSS = `
  @page { size: A4; margin: 16mm; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 16px; color: #0f172a; font-size: 13px; }
  .header { border-bottom: 3px solid #001e50; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-end; }
  .brand { font-size: 22px; font-weight: 800; color: #001e50; letter-spacing: 0.3px; }
  .sub { font-size: 12px; color: #475569; margin-top: 2px; }
  .badge { background: #ea580c; color: #fff; padding: 4px 10px; border-radius: 4px; font-weight: 700; font-size: 12px; text-transform: uppercase; }
  .grid { display: flex; justify-content: space-between; margin-bottom: 16px; gap: 16px; }
  .box { flex: 1; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; background: #f8fafc; }
  .box-title { font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; margin-bottom: 4px; }
  .val { font-size: 13px; font-weight: 600; color: #0f172a; margin: 2px 0; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; }
  th { background: #001e50; color: #fff; text-align: left; padding: 8px 10px; font-size: 12px; }
  td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; vertical-align: top; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .totals { margin-top: 14px; margin-left: auto; width: 280px; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; }
  .tot-row { display: flex; justify-content: space-between; padding: 7px 12px; border-bottom: 1px solid #e2e8f0; font-variant-numeric: tabular-nums; }
  .tot-row.grand { background: #001e50; color: #fff; font-weight: 700; font-size: 14px; border-bottom: none; }
  .footer { margin-top: 28px; border-top: 1px dashed #cbd5e1; padding-top: 10px; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; }
  .green { color: #059669; font-weight: 700; }
  .red { color: #dc2626; font-weight: 700; }
`;

let isPdfSharingActive = false;

/**
 * Generates a PDF strictly on-demand in local app cache (never uploaded/stored in Firebase)
 * and opens the native Share sheet (with Print/Save-PDF fallback if share sheet fails).
 */
async function printAndShareHtml(html: string, title: string): Promise<void> {
  if (isPdfSharingActive) {
    throw new Error('Another PDF share is already open. Please finish or close it first.');
  }

  isPdfSharingActive = true;
  try {
    if (Platform.OS === 'web') {
      await Print.printAsync({ html });
      return;
    }

    const result = await Print.printToFileAsync({
      html,
      width: 595,
      height: 842,
      base64: false,
    });

    if (!result?.uri) {
      throw new Error('Unable to generate local PDF file.');
    }

    const fileUri = result.uri.startsWith('file://') ? result.uri : `file://${result.uri}`;
    const canShare = await Sharing.isAvailableAsync();

    if (canShare) {
      try {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'application/pdf',
          dialogTitle: title,
          UTI: 'com.adobe.pdf',
        });
        return;
      } catch {
        // Fallback to native Android Print/Save-as-PDF dialog if share intent fails
        await Print.printAsync({ html });
        return;
      }
    }

    await Print.printAsync({ html });
  } finally {
    isPdfSharingActive = false;
  }
}

export async function sharePurchaseBillPdf(purchase: PurchaseEntry): Promise<void> {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>${BASE_CSS}</style></head><body>
    <div class="header">
      <div>
        <div class="brand">GURUDATTA TREDING COMPANY</div>
        <div class="sub">Agricultural Commodities &amp; Trading</div>
      </div>
      <div class="badge">Purchase Bill</div>
    </div>
    <div class="grid">
      <div class="box">
        <div class="box-title">Supplier / Party</div>
        <div class="val">${escapeHtml(purchase.partyName)}</div>
        <div class="sub">Vehicle No: <strong>${escapeHtml(purchase.vehicleNumber)}</strong></div>
      </div>
      <div class="box">
        <div class="box-title">Bill Details</div>
        <div class="val">Bill No: ${escapeHtml(purchase.billNumber)}</div>
        <div class="sub">Date: ${escapeHtml(formatDateDisplay(purchase.date))}</div>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Commodity / Stocking</th>
          <th class="num">Weight</th>
          <th class="num">Rate / ${escapeHtml(purchase.unit)}</th>
          <th class="num">Amount</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${escapeHtml(purchase.stocking)}</td>
          <td class="num">${escapeHtml(formatWeight(purchase.weightOfLoad, purchase.unit))}</td>
          <td class="num">${escapeHtml(formatCurrency(purchase.rate))}</td>
          <td class="num">${escapeHtml(formatCurrency(purchase.amount))}</td>
        </tr>
      </tbody>
    </table>
    <div class="totals">
      <div class="tot-row"><span>Base Amount</span><span>${escapeHtml(formatCurrency(purchase.amount))}</span></div>
      <div class="tot-row"><span>Other Charges</span><span>${escapeHtml(formatCurrency(purchase.otherCharges))}</span></div>
      <div class="tot-row grand"><span>Total Payable</span><span>${escapeHtml(formatCurrency(purchase.totalAmount))}</span></div>
      <div class="tot-row"><span>Paid Now</span><span>${escapeHtml(formatCurrency(purchase.paidAmount))}</span></div>
      <div class="tot-row"><span>Balance Due</span><span>${escapeHtml(formatCurrency(purchase.balanceAmount))}</span></div>
    </div>
    ${purchase.notes ? `<p class="sub"><strong>Notes:</strong> ${escapeHtml(purchase.notes)}</p>` : ''}
    <div class="footer">
      <span>Prepared by: ${escapeHtml(purchase.createdByName)}</span>
      <span>Authorized Signatory — Gurudatta Treding Company</span>
    </div>
  </body></html>`;

  await printAndShareHtml(html, `Purchase Bill ${purchase.billNumber}`);
}

export async function shareSaleBillPdf(sale: SaleEntry): Promise<void> {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>${BASE_CSS}</style></head><body>
    <div class="header">
      <div>
        <div class="brand">GURUDATTA TREDING COMPANY</div>
        <div class="sub">Tax / Trading Sale Invoice</div>
      </div>
      <div class="badge">Sell Bill</div>
    </div>
    <div class="grid">
      <div class="box">
        <div class="box-title">Billed To (Customer)</div>
        <div class="val">${escapeHtml(sale.partyName)}</div>
        <div class="sub">Vehicle No: <strong>${escapeHtml(sale.vehicleNumber)}</strong></div>
      </div>
      <div class="box">
        <div class="box-title">Invoice Details</div>
        <div class="val">Bill No: ${escapeHtml(sale.billNumber)}</div>
        <div class="sub">Date: ${escapeHtml(formatDateDisplay(sale.date))}</div>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Particular</th>
          <th>HSN Code</th>
          <th class="num">Weight</th>
          <th class="num">Rate / ${escapeHtml(sale.unit)}</th>
          <th class="num">Amount</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${escapeHtml(sale.particular)}</td>
          <td>${escapeHtml(sale.hsnCode)}</td>
          <td class="num">${escapeHtml(formatWeight(sale.weightOfLoad, sale.unit))}</td>
          <td class="num">${escapeHtml(formatCurrency(sale.rate))}</td>
          <td class="num">${escapeHtml(formatCurrency(sale.amount))}</td>
        </tr>
      </tbody>
    </table>
    <div class="totals">
      <div class="tot-row"><span>Taxable Amount</span><span>${escapeHtml(formatCurrency(sale.amount))}</span></div>
      <div class="tot-row"><span>GST (${escapeHtml(sale.gstPercent)}%)</span><span>${escapeHtml(formatCurrency(sale.gstAmount))}</span></div>
      <div class="tot-row grand"><span>Grand Total</span><span>${escapeHtml(formatCurrency(sale.totalAmount))}</span></div>
      <div class="tot-row"><span>Received</span><span>${escapeHtml(formatCurrency(sale.receivedAmount))}</span></div>
      <div class="tot-row"><span>Balance Due</span><span>${escapeHtml(formatCurrency(sale.balanceAmount))}</span></div>
    </div>
    ${sale.notes ? `<p class="sub"><strong>Notes:</strong> ${escapeHtml(sale.notes)}</p>` : ''}
    <div class="footer">
      <span>Prepared by: ${escapeHtml(sale.createdByName)}</span>
      <span>Authorized Signatory — Gurudatta Treding Company</span>
    </div>
  </body></html>`;

  await printAndShareHtml(html, `Sell Bill ${sale.billNumber}`);
}

export async function sharePartyLedgerPdf(
  party: Party,
  entries: PartyLedgerEntry[],
  startDate: string,
  endDate: string
): Promise<void> {
  const rowsHtml =
    entries.length === 0
      ? `<tr><td colspan="5" style="text-align:center;color:#64748b;">No transactions in this date range.</td></tr>`
      : entries
          .map(
            (e) => `<tr>
              <td>${escapeHtml(formatDateDisplay(e.date))}</td>
              <td>${escapeHtml(e.billNumber || e.type)}</td>
              <td>${escapeHtml(e.description)}${e.vehicleNumber ? ` (${escapeHtml(e.vehicleNumber)})` : ''}</td>
              <td class="num">${e.debit ? escapeHtml(formatCurrency(e.debit)) : '-'}</td>
              <td class="num">${e.credit ? escapeHtml(formatCurrency(e.credit)) : '-'}</td>
            </tr>`
          )
          .join('');

  const balanceLabel =
    party.balance > 0
      ? `Receivable: ${formatCurrency(party.balance)}`
      : party.balance < 0
        ? `Payable: ${formatCurrency(Math.abs(party.balance))}`
        : 'Settled (₹0.00)';

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>${BASE_CSS}</style></head><body>
    <div class="header">
      <div>
        <div class="brand">GURUDATTA TREDING COMPANY</div>
        <div class="sub">Party Ledger Statement (हिसाब)</div>
      </div>
      <div class="badge">${escapeHtml(party.type)}</div>
    </div>
    <div class="grid">
      <div class="box">
        <div class="box-title">Party Details</div>
        <div class="val">${escapeHtml(party.name)}</div>
        <div class="sub">${escapeHtml(party.villageCity)} • ${escapeHtml(party.phone)}</div>
      </div>
      <div class="box">
        <div class="box-title">Statement Period</div>
        <div class="val">${escapeHtml(formatDateDisplay(startDate))} to ${escapeHtml(formatDateDisplay(endDate))}</div>
        <div class="val ${party.balance >= 0 ? 'green' : 'red'}">${escapeHtml(balanceLabel)}</div>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Date</th>
          <th>Ref / Bill</th>
          <th>Particulars</th>
          <th class="num">Debit (₹)</th>
          <th class="num">Credit (₹)</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="footer">
      <span>Generated by Gurudatta Treding Company App</span>
      <span>Current Closing Balance: ${escapeHtml(balanceLabel)}</span>
    </div>
  </body></html>`;

  await printAndShareHtml(html, `Ledger - ${party.name}`);
}

export async function shareDailyPnlPdf(
  title: string,
  dateLabel: string,
  stats: DailyStats
): Promise<void> {
  const grossMargin = roundMoney(stats.totalSales - stats.totalPurchases);
  const netProfitLoss = roundMoney(grossMargin - stats.totalExpenses);

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>${BASE_CSS}</style></head><body>
    <div class="header">
      <div>
        <div class="brand">GURUDATTA TREDING COMPANY</div>
        <div class="sub">${escapeHtml(title)}</div>
      </div>
      <div class="badge">P&amp;L Report</div>
    </div>
    <div class="box" style="margin-bottom:16px;">
      <div class="box-title">Reporting Period</div>
      <div class="val">${escapeHtml(dateLabel)}</div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Metric</th>
          <th class="num">Count</th>
          <th class="num">Amount (₹)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Total Sales</td>
          <td class="num">${stats.salesCount}</td>
          <td class="num green">${escapeHtml(formatCurrency(stats.totalSales))}</td>
        </tr>
        <tr>
          <td>Total Purchases</td>
          <td class="num">${stats.purchaseCount}</td>
          <td class="num">${escapeHtml(formatCurrency(stats.totalPurchases))}</td>
        </tr>
        <tr>
          <td>Gross Margin (Sales − Purchases)</td>
          <td class="num">-</td>
          <td class="num ${grossMargin >= 0 ? 'green' : 'red'}">${escapeHtml(formatCurrency(grossMargin))}</td>
        </tr>
        <tr>
          <td>Total Daily Expenses</td>
          <td class="num">${stats.expenseCount}</td>
          <td class="num red">${escapeHtml(formatCurrency(stats.totalExpenses))}</td>
        </tr>
        <tr style="background:#f8fafc;font-weight:700;">
          <td>Net Profit / Loss</td>
          <td class="num">-</td>
          <td class="num ${netProfitLoss >= 0 ? 'green' : 'red'}">${escapeHtml(formatCurrency(netProfitLoss))}</td>
        </tr>
      </tbody>
    </table>
    <div class="footer">
      <span>Generated by Gurudatta Treding Company App</span>
      <span>Spark Aggregated Summary</span>
    </div>
  </body></html>`;

  await printAndShareHtml(html, `P&L Report - ${dateLabel}`);
}
