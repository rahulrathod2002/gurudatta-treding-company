import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import type {
  Company,
  DetailedPnlReport,
  Party,
  PartyBillRecordRow,
  PartyBillRecordsTotals,
  PartyLedgerEntry,
  PurchaseEntry,
  SaleEntry,
  StockStatementReport,
} from '@/types/models';
import { formatCurrency, formatDateDisplay, formatWeight, roundMoney } from '@/utils/formatters';

function escapeHtml(value: string | number | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getCompanyHeaderMeta(company?: Company): {
  name: string;
  subline: string;
} {
  const name = (company?.name || 'Gurudatta Treding Company').toUpperCase();
  const parts = [
    company?.subtitle || 'Agricultural Commodities & Trading',
    company?.phone ? `Ph: ${company.phone}` : '',
    company?.gstNumber ? `GSTIN: ${company.gstNumber}` : '',
    company?.address || '',
  ].filter(Boolean);
  return {
    name,
    subline: parts.join(' • '),
  };
}

const BASE_CSS = `
  @page { size: A4; margin: 16mm; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 16px; color: #0f172a; font-size: 13px; }
  .header { border-bottom: 3px solid #001e50; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; }
  .brand { font-size: 20px; font-weight: 800; color: #001e50; letter-spacing: 0.3px; }
  .sub { font-size: 11px; color: #475569; margin-top: 2px; }
  .badge { background: #ea580c; color: #fff; padding: 4px 10px; border-radius: 4px; font-weight: 700; font-size: 11px; text-transform: uppercase; white-space: nowrap; }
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
  .footer { margin-top: 24px; border-top: 1px dashed #cbd5e1; padding-top: 10px; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; }
  .green { color: #059669; font-weight: 700; }
  .red { color: #dc2626; font-weight: 700; }
  h2 { font-size: 13px; color: #001e50; margin: 16px 0 6px; border-left: 4px solid #ea580c; padding-left: 8px; text-transform: uppercase; letter-spacing: 0.4px; }
  .small-table th, .small-table td { padding: 6px 8px; font-size: 11px; }
  .kpi-row { display: flex; gap: 10px; margin-bottom: 12px; }
  .kpi { flex: 1; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
  .kpi-lbl { font-size: 10px; color: #64748b; text-transform: uppercase; font-weight: 700; }
  .kpi-val { font-size: 15px; font-weight: 800; margin-top: 2px; font-variant-numeric: tabular-nums; }
`;

let isPdfSharingActive = false;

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
        await Print.printAsync({ html });
        return;
      }
    }

    await Print.printAsync({ html });
  } finally {
    isPdfSharingActive = false;
  }
}

export async function sharePurchaseBillPdf(
  purchase: PurchaseEntry,
  company?: Company
): Promise<void> {
  const co = getCompanyHeaderMeta(company);
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>${BASE_CSS}</style></head><body>
    <div class="header">
      <div>
        <div class="brand">${escapeHtml(co.name)}</div>
        <div class="sub">${escapeHtml(co.subline)}</div>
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
      <span>Authorized Signatory — ${escapeHtml(company?.name || 'Gurudatta Treding Company')}</span>
    </div>
  </body></html>`;

  await printAndShareHtml(html, `Purchase Bill ${purchase.billNumber}`);
}

export async function shareSaleBillPdf(sale: SaleEntry, company?: Company): Promise<void> {
  const co = getCompanyHeaderMeta(company);
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>${BASE_CSS}</style></head><body>
    <div class="header">
      <div>
        <div class="brand">${escapeHtml(co.name)}</div>
        <div class="sub">${escapeHtml(co.subline)}</div>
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
      <span>Authorized Signatory — ${escapeHtml(company?.name || 'Gurudatta Treding Company')}</span>
    </div>
  </body></html>`;

  await printAndShareHtml(html, `Sell Bill ${sale.billNumber}`);
}

export async function sharePartyLedgerPdf(
  party: Party,
  entries: PartyLedgerEntry[],
  startDate: string,
  endDate: string,
  company?: Company
): Promise<void> {
  const co = getCompanyHeaderMeta(company);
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
        <div class="brand">${escapeHtml(co.name)}</div>
        <div class="sub">Party Ledger Statement (हिसाब) • ${escapeHtml(co.subline)}</div>
      </div>
      <div class="badge">${escapeHtml(party.type)}</div>
    </div>
    <div class="grid">
      <div class="box">
        <div class="box-title">Party Details</div>
        <div class="val">${escapeHtml(party.name)}</div>
        <div class="sub">${escapeHtml(party.villageCity)} • ${escapeHtml(party.phone)}${party.vehicleNumber ? ` • ${escapeHtml(party.vehicleNumber)}` : ''}</div>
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
      <span>Generated by ${escapeHtml(company?.name || 'Gurudatta Treding Company')}</span>
      <span>Current Closing Balance: ${escapeHtml(balanceLabel)}</span>
    </div>
  </body></html>`;

  await printAndShareHtml(html, `Ledger - ${party.name}`);
}

export async function shareDailyPnlPdf(
  title: string,
  dateLabel: string,
  report: DetailedPnlReport,
  company?: Company
): Promise<void> {
  const co = getCompanyHeaderMeta(company);
  const { stats } = report;
  const grossMargin = roundMoney(stats.totalSales - stats.totalPurchases);
  const netProfitLoss = roundMoney(grossMargin - stats.totalExpenses);

  const unitLabels = (['Ton', 'Quintal', 'Kg'] as const)
    .map((u) => ({
      unit: u,
      sold: report.soldByUnit[u] || 0,
      purchased: report.purchasedByUnit[u] || 0,
    }))
    .filter((x) => x.sold > 0 || x.purchased > 0);

  const unitSummaryRows =
    unitLabels.length === 0
      ? `<tr><td colspan="3" style="text-align:center;color:#64748b;">No quantity movement recorded in this period.</td></tr>`
      : unitLabels
          .map(
            (u) => `<tr>
              <td><strong>${escapeHtml(u.unit)}</strong></td>
              <td class="num">${escapeHtml(formatWeight(u.purchased, u.unit))}</td>
              <td class="num">${escapeHtml(formatWeight(u.sold, u.unit))}</td>
            </tr>`
          )
          .join('');

  const stockRows =
    report.stockSummary.length === 0
      ? `<tr><td colspan="6" style="text-align:center;color:#64748b;">No stock items found.</td></tr>`
      : report.stockSummary
          .map((row) => {
            const statusText =
              row.shortageQty > 0
                ? `Shortage ${formatWeight(row.shortageQty, row.unit)}`
                : row.remainingStock <= 0
                  ? 'Out of Stock'
                  : row.isLowOrOutOfStock
                    ? 'Low Stock'
                    : 'In Stock';
            const statusClass =
              row.shortageQty > 0 || row.remainingStock <= 0 ? 'red' : 'green';
            return `<tr>
              <td><strong>${escapeHtml(row.itemName)}</strong> (${escapeHtml(row.unit)})</td>
              <td class="num">${escapeHtml(formatWeight(row.purchasedQty, row.unit))} <span class="sub">(${row.purchaseBillsCount})</span></td>
              <td class="num">${escapeHtml(formatWeight(row.soldQty, row.unit))} <span class="sub">(${row.salesBillsCount})</span></td>
              <td class="num ${row.periodNetQty >= 0 ? 'green' : 'red'}">${row.periodNetQty > 0 ? '+' : ''}${escapeHtml(formatWeight(row.periodNetQty, row.unit))}</td>
              <td class="num"><strong>${escapeHtml(formatWeight(row.remainingStock, row.unit))}</strong></td>
              <td class="${statusClass}">${escapeHtml(statusText)}</td>
            </tr>`;
          })
          .join('');

  const expCategoryRows =
    report.expensesByCategory.length === 0
      ? `<tr><td colspan="3" style="text-align:center;color:#64748b;">No expenses in this period.</td></tr>`
      : report.expensesByCategory
          .map(
            (c) => `<tr>
              <td><strong>${escapeHtml(c.category)}</strong></td>
              <td class="num">${c.count}</td>
              <td class="num red">${escapeHtml(formatCurrency(c.totalAmount))}</td>
            </tr>`
          )
          .join('');

  const expDetailRows =
    report.expenses.length === 0
      ? `<tr><td colspan="5" style="text-align:center;color:#64748b;">No expense entries.</td></tr>`
      : report.expenses
          .map(
            (e) => `<tr>
              <td>${escapeHtml(formatDateDisplay(e.date))}</td>
              <td>${escapeHtml(e.category)}</td>
              <td>${escapeHtml(e.description)}${e.partyName || e.vehicleNumber ? ` <span class="sub">(${escapeHtml([e.partyName, e.vehicleNumber].filter(Boolean).join(' • '))})</span>` : ''}</td>
              <td>${escapeHtml(e.paymentMode)}</td>
              <td class="num red">${escapeHtml(formatCurrency(e.amount))}</td>
            </tr>`
          )
          .join('');

  const purchaseDetailRows =
    report.purchases.length === 0
      ? `<tr><td colspan="8" style="text-align:center;color:#64748b;">No purchase entries in this period.</td></tr>`
      : report.purchases
          .map(
            (p) => `<tr>
              <td><strong>${escapeHtml(p.billNumber)}</strong><br/><span class="sub">${escapeHtml(formatDateDisplay(p.date))}</span></td>
              <td>${escapeHtml(p.partyName)}</td>
              <td>${escapeHtml(p.stocking)}</td>
              <td>${escapeHtml(p.vehicleNumber)}</td>
              <td class="num">${escapeHtml(formatWeight(p.weightOfLoad, p.unit))}</td>
              <td class="num">${escapeHtml(formatCurrency(p.rate))}</td>
              <td class="num"><strong>${escapeHtml(formatCurrency(p.totalAmount))}</strong></td>
              <td class="num">${escapeHtml(formatCurrency(p.balanceAmount))}</td>
            </tr>`
          )
          .join('');

  const saleDetailRows =
    report.sales.length === 0
      ? `<tr><td colspan="8" style="text-align:center;color:#64748b;">No sell entries in this period.</td></tr>`
      : report.sales
          .map(
            (s) => `<tr>
              <td><strong>${escapeHtml(s.billNumber)}</strong><br/><span class="sub">${escapeHtml(formatDateDisplay(s.date))}</span></td>
              <td>${escapeHtml(s.partyName)}</td>
              <td>${escapeHtml(s.particular)} <span class="sub">(HSN ${escapeHtml(s.hsnCode)})</span></td>
              <td>${escapeHtml(s.vehicleNumber)}</td>
              <td class="num">${escapeHtml(formatWeight(s.weightOfLoad, s.unit))}</td>
              <td class="num">${escapeHtml(formatCurrency(s.rate))}</td>
              <td class="num green"><strong>${escapeHtml(formatCurrency(s.totalAmount))}</strong></td>
              <td class="num">${escapeHtml(formatCurrency(s.balanceAmount))}</td>
            </tr>`
          )
          .join('');

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>${BASE_CSS}</style></head><body>
    <div class="header">
      <div>
        <div class="brand">${escapeHtml(co.name)}</div>
        <div class="sub">${escapeHtml(title)} • ${escapeHtml(co.subline)}</div>
      </div>
      <div class="badge">In-Depth P&amp;L</div>
    </div>

    <div class="box" style="margin-bottom:12px;">
      <div class="box-title">Reporting Period</div>
      <div class="val">${escapeHtml(dateLabel)}</div>
    </div>

    <div class="kpi-row">
      <div class="kpi">
        <div class="kpi-lbl">Total Sales (${stats.salesCount})</div>
        <div class="kpi-val green">${escapeHtml(formatCurrency(stats.totalSales))}</div>
        <div class="sub">Recvd: ${escapeHtml(formatCurrency(stats.totalSalesReceived))} • Due: ${escapeHtml(formatCurrency(report.totalSaleBalanceDue))}</div>
      </div>
      <div class="kpi">
        <div class="kpi-lbl">Total Purchases (${stats.purchaseCount})</div>
        <div class="kpi-val">${escapeHtml(formatCurrency(stats.totalPurchases))}</div>
        <div class="sub">Paid: ${escapeHtml(formatCurrency(stats.totalPurchasePaid))} • Due: ${escapeHtml(formatCurrency(report.totalPurchaseBalanceDue))}</div>
      </div>
      <div class="kpi">
        <div class="kpi-lbl">Expenses (${stats.expenseCount})</div>
        <div class="kpi-val red">${escapeHtml(formatCurrency(stats.totalExpenses))}</div>
        <div class="sub">GST Collected: ${escapeHtml(formatCurrency(report.totalSaleGstAmount))}</div>
      </div>
      <div class="kpi">
        <div class="kpi-lbl">Net Profit / Loss</div>
        <div class="kpi-val ${netProfitLoss >= 0 ? 'green' : 'red'}">${escapeHtml(formatCurrency(netProfitLoss))}</div>
        <div class="sub">Gross Margin: ${escapeHtml(formatCurrency(grossMargin))}</div>
      </div>
    </div>

    <h2>1. Weight / Quantity Summary (Purchased vs Sold)</h2>
    <table class="small-table">
      <thead>
        <tr>
          <th>Unit</th>
          <th class="num">Total Purchased</th>
          <th class="num">Total Sold / Gone</th>
        </tr>
      </thead>
      <tbody>${unitSummaryRows}</tbody>
    </table>

    <h2>2. Stock Movement, Remaining &amp; Shortage</h2>
    <table class="small-table">
      <thead>
        <tr>
          <th>Commodity</th>
          <th class="num">Purchased (Bills)</th>
          <th class="num">Sold / Gone (Bills)</th>
          <th class="num">Period Net</th>
          <th class="num">Remaining Stock</th>
          <th>Status / Shortage</th>
        </tr>
      </thead>
      <tbody>${stockRows}</tbody>
    </table>

    <h2>3. Expenses Breakdown by Category</h2>
    <table class="small-table">
      <thead>
        <tr>
          <th>Category</th>
          <th class="num">Entries</th>
          <th class="num">Total Amount</th>
        </tr>
      </thead>
      <tbody>${expCategoryRows}</tbody>
    </table>

    <h2>4. Itemized Expense Entries (${report.expenses.length})</h2>
    <table class="small-table">
      <thead>
        <tr>
          <th>Date</th>
          <th>Category</th>
          <th>Description</th>
          <th>Mode</th>
          <th class="num">Amount</th>
        </tr>
      </thead>
      <tbody>${expDetailRows}</tbody>
    </table>

    <h2>5. Detailed Purchase Register (${report.purchases.length})</h2>
    <table class="small-table">
      <thead>
        <tr>
          <th>Bill / Date</th>
          <th>Supplier</th>
          <th>Commodity</th>
          <th>Vehicle</th>
          <th class="num">Weight</th>
          <th class="num">Rate</th>
          <th class="num">Total</th>
          <th class="num">Due</th>
        </tr>
      </thead>
      <tbody>${purchaseDetailRows}</tbody>
    </table>

    <h2>6. Detailed Sales Register (${report.sales.length})</h2>
    <table class="small-table">
      <thead>
        <tr>
          <th>Bill / Date</th>
          <th>Customer</th>
          <th>Particular / HSN</th>
          <th>Vehicle</th>
          <th class="num">Weight</th>
          <th class="num">Rate</th>
          <th class="num">Total</th>
          <th class="num">Due</th>
        </tr>
      </thead>
      <tbody>${saleDetailRows}</tbody>
    </table>

    <div class="footer">
      <span>Generated locally by ${escapeHtml(company?.name || 'Gurudatta Treding Company')} App</span>
      <span>Net P&amp;L: ${escapeHtml(formatCurrency(netProfitLoss))}</span>
    </div>
  </body></html>`;

  await printAndShareHtml(html, `Detailed P&L Report - ${dateLabel}`);
}

export async function shareStockStatementPdf(
  title: string,
  dateLabel: string,
  report: StockStatementReport,
  company?: Company
): Promise<void> {
  const co = getCompanyHeaderMeta(company);
  const unitLabels = (['Ton', 'Quintal', 'Kg'] as const)
    .map((u) => ({
      unit: u,
      sold: report.soldByUnit[u] || 0,
      purchased: report.purchasedByUnit[u] || 0,
    }))
    .filter((x) => x.sold > 0 || x.purchased > 0);

  const unitRows =
    unitLabels.length === 0
      ? `<tr><td colspan="3" style="text-align:center;color:#64748b;">No stock movement in this period.</td></tr>`
      : unitLabels
          .map(
            (u) => `<tr>
              <td><strong>${escapeHtml(u.unit)}</strong></td>
              <td class="num">${escapeHtml(formatWeight(u.purchased, u.unit))}</td>
              <td class="num">${escapeHtml(formatWeight(u.sold, u.unit))}</td>
            </tr>`
          )
          .join('');

  const itemBlocks =
    report.items.length === 0
      ? `<p class="sub">No commodity stock records found.</p>`
      : report.items
          .map((item) => {
            const supRows =
              item.suppliers.length === 0
                ? `<tr><td colspan="4" class="sub">No inward receipts in this period.</td></tr>`
                : item.suppliers
                    .map(
                      (s) => `<tr>
                        <td>${escapeHtml(s.partyName)}</td>
                        <td class="num">${s.billsCount}</td>
                        <td class="num">${escapeHtml(formatWeight(s.totalQty, item.unit))}</td>
                        <td>${escapeHtml(s.vehicles.join(', ') || '-')}</td>
                      </tr>`
                    )
                    .join('');

            const buyRows =
              item.buyers.length === 0
                ? `<tr><td colspan="4" class="sub">No outward sales in this period.</td></tr>`
                : item.buyers
                    .map(
                      (b) => `<tr>
                        <td>${escapeHtml(b.partyName)}</td>
                        <td class="num">${b.billsCount}</td>
                        <td class="num">${escapeHtml(formatWeight(b.totalQty, item.unit))}</td>
                        <td>${escapeHtml(b.vehicles.join(', ') || '-')}</td>
                      </tr>`
                    )
                    .join('');

            return `<div class="box" style="margin-bottom:12px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <strong style="font-size:13px;">${escapeHtml(item.itemName)} (${escapeHtml(item.unit)})</strong>
                <span class="${item.remainingStock <= 0 || item.shortageQty > 0 ? 'red' : 'green'}">
                  Available Stock: ${escapeHtml(formatWeight(item.remainingStock, item.unit))}
                  ${item.shortageQty > 0 ? ` (Shortage: ${escapeHtml(formatWeight(item.shortageQty, item.unit))})` : ''}
                </span>
              </div>
              <div class="sub" style="margin-bottom:8px;">
                Inward (Purchased): <strong>${escapeHtml(formatWeight(item.purchasedQty, item.unit))}</strong> •
                Outward (Sold): <strong>${escapeHtml(formatWeight(item.soldQty, item.unit))}</strong> •
                Period Net: <strong>${item.periodNetQty > 0 ? '+' : ''}${escapeHtml(formatWeight(item.periodNetQty, item.unit))}</strong>
              </div>
              <div class="grid" style="margin-bottom:0;">
                <div style="flex:1;">
                  <div class="box-title">Who Sent (Suppliers)</div>
                  <table class="small-table" style="margin-top:4px;">
                    <thead><tr><th>Supplier</th><th class="num">Bills</th><th class="num">Qty</th><th>Vehicles</th></tr></thead>
                    <tbody>${supRows}</tbody>
                  </table>
                </div>
                <div style="flex:1;">
                  <div class="box-title">Who Sold To (Customers)</div>
                  <table class="small-table" style="margin-top:4px;">
                    <thead><tr><th>Customer</th><th class="num">Bills</th><th class="num">Qty</th><th>Vehicles</th></tr></thead>
                    <tbody>${buyRows}</tbody>
                  </table>
                </div>
              </div>
            </div>`;
          })
          .join('');

  const movementRows =
    report.movements.length === 0
      ? `<tr><td colspan="7" style="text-align:center;color:#64748b;">No stock movements in this period.</td></tr>`
      : report.movements
          .map(
            (m) => `<tr>
              <td>${escapeHtml(formatDateDisplay(m.date))}</td>
              <td class="${m.kind === 'INWARD' ? 'green' : 'red'}">${m.kind}</td>
              <td>${escapeHtml(m.billNumber)}</td>
              <td>${escapeHtml(m.partyName)}</td>
              <td>${escapeHtml(m.itemName)}</td>
              <td>${escapeHtml(m.vehicleNumber)}</td>
              <td class="num">${escapeHtml(formatWeight(m.qty, m.unit))}</td>
            </tr>`
          )
          .join('');

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>${BASE_CSS}</style></head><body>
    <div class="header">
      <div>
        <div class="brand">${escapeHtml(co.name)}</div>
        <div class="sub">${escapeHtml(title)} • ${escapeHtml(co.subline)}</div>
      </div>
      <div class="badge">Stock Statement</div>
    </div>

    <div class="box" style="margin-bottom:12px;">
      <div class="box-title">Statement Period</div>
      <div class="val">${escapeHtml(dateLabel)} • ${report.totalPurchaseCount} Inward Bills • ${report.totalSalesCount} Outward Bills</div>
    </div>

    <h2>1. Quantity Summary by Unit</h2>
    <table class="small-table">
      <thead><tr><th>Unit</th><th class="num">Total Received (Inward)</th><th class="num">Total Sold (Outward)</th></tr></thead>
      <tbody>${unitRows}</tbody>
    </table>

    <h2>2. Commodity Stock Breakdown (Suppliers, Buyers &amp; Available Stock)</h2>
    ${itemBlocks}

    <h2>3. Chronological Stock Movement Register (${report.movements.length})</h2>
    <table class="small-table">
      <thead>
        <tr>
          <th>Date</th>
          <th>Type</th>
          <th>Bill No</th>
          <th>Party (From / To)</th>
          <th>Commodity</th>
          <th>Vehicle</th>
          <th class="num">Quantity</th>
        </tr>
      </thead>
      <tbody>${movementRows}</tbody>
    </table>

    <div class="footer">
      <span>Generated locally by ${escapeHtml(company?.name || 'Gurudatta Treding Company')}</span>
      <span>Spark Free Tier Local PDF</span>
    </div>
  </body></html>`;

  await printAndShareHtml(html, `Stock Statement - ${dateLabel}`);
}

export async function sharePartyBillRecordsPdf(
  title: string,
  dateLabel: string,
  rows: PartyBillRecordRow[],
  totals: PartyBillRecordsTotals,
  company?: Company
): Promise<void> {
  const co = getCompanyHeaderMeta(company);

  const partyRowsHtml =
    rows.length === 0
      ? `<tr><td colspan="7" style="text-align:center;color:#64748b;">No party records found for this filter.</td></tr>`
      : rows
          .map((r, idx) => {
            const stockText =
              r.stockSummaryLines.length > 0
                ? r.stockSummaryLines.map((line) => escapeHtml(line)).join('<br/>')
                : '<span class="sub">No stock bills in period</span>';
            const activityNotes = r.activities
              .slice(0, 6)
              .map(
                (a) =>
                  `${escapeHtml(formatDateDisplay(a.date))} • ${escapeHtml(a.billNumber ? `${a.billNumber}: ` : '')}${escapeHtml(a.title)} (${escapeHtml(formatCurrency(a.amount))})`
              )
              .join('<br/>');

            const statusLabel =
              r.currentBalance > 0
                ? `Yet to Receive: ${formatCurrency(r.yetToReceive)}`
                : r.currentBalance < 0
                  ? `Payable / To Settle: ${formatCurrency(r.yetToSettlePayable)}`
                  : 'Settled (₹0.00)';
            const statusClass =
              r.currentBalance > 0 ? 'green' : r.currentBalance < 0 ? 'red' : '';

            return `<tr>
              <td class="num">${idx + 1}</td>
              <td>
                <strong>${escapeHtml(r.partyName)}</strong><br/>
                <span class="sub">${escapeHtml(r.partyType)}${r.vehicleNumber ? ` • ${escapeHtml(r.vehicleNumber)}` : ''}${r.villageCity ? ` • ${escapeHtml(r.villageCity)}` : ''}${r.phone ? ` • ${escapeHtml(r.phone)}` : ''}</span>
              </td>
              <td>${r.lastDate ? escapeHtml(formatDateDisplay(r.lastDate)) : '-'}</td>
              <td>
                ${stockText}
                ${activityNotes ? `<div class="sub" style="margin-top:4px;">${activityNotes}</div>` : ''}
              </td>
              <td class="num">
                ${r.periodSalesAmount > 0 ? `<span class="green">Sale: ${escapeHtml(formatCurrency(r.periodSalesAmount))}</span><br/>` : ''}
                ${r.periodPurchaseAmount > 0 ? `<span>Pur: ${escapeHtml(formatCurrency(r.periodPurchaseAmount))}</span><br/>` : ''}
                ${r.periodServiceDue > 0 ? `<span class="red">Work/Wage Due: ${escapeHtml(formatCurrency(r.periodServiceDue))}</span>` : ''}
                ${r.periodSalesAmount === 0 && r.periodPurchaseAmount === 0 && r.periodServiceDue === 0 ? '-' : ''}
              </td>
              <td class="num">
                ${r.periodAdvanceGiven > 0 ? `<span class="red">Adv/Paid: ${escapeHtml(formatCurrency(r.periodAdvanceGiven))}</span><br/>` : ''}
                ${r.periodJamaReceived > 0 ? `<span class="green">Jama: ${escapeHtml(formatCurrency(r.periodJamaReceived))}</span>` : ''}
                ${r.periodAdvanceGiven === 0 && r.periodJamaReceived === 0 ? '-' : ''}
              </td>
              <td class="num ${statusClass}"><strong>${escapeHtml(statusLabel)}</strong></td>
            </tr>`;
          })
          .join('');

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>${BASE_CSS}</style></head><body>
    <div class="header">
      <div>
        <div class="brand">${escapeHtml(co.name)}</div>
        <div class="sub">${escapeHtml(title)} • ${escapeHtml(co.subline)}</div>
      </div>
      <div class="badge">Hisaab-Kitab</div>
    </div>

    <div class="box" style="margin-bottom:12px;">
      <div class="box-title">Filter Period &amp; Scope</div>
      <div class="val">${escapeHtml(dateLabel)} • Total Unique Parties: ${totals.uniquePartiesCount} (No Duplicates)</div>
    </div>

    <h2>1. Party-Wise Bill, Stock, Advance &amp; Settlement Record</h2>
    <table class="small-table">
      <thead>
        <tr>
          <th class="num">#</th>
          <th>Party / Labour</th>
          <th>Last Date</th>
          <th>Stock Bought / Sold &amp; Particulars</th>
          <th class="num">Period Sales / Purchase</th>
          <th class="num">Advance / Jama</th>
          <th class="num">Closing Balance</th>
        </tr>
      </thead>
      <tbody>${partyRowsHtml}</tbody>
    </table>

    <h2>2. Final Calculations &amp; Total Hisaab-Kitab Summary</h2>
    <table class="small-table">
      <thead>
        <tr>
          <th>Calculation Metric</th>
          <th class="num">Count / Details</th>
          <th class="num">Amount (₹)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Total Unique Parties</td>
          <td class="num">${totals.uniquePartiesCount} (${totals.receivablePartiesCount} Receivable • ${totals.payablePartiesCount} Payable • ${totals.settledPartiesCount} Settled)</td>
          <td class="num">-</td>
        </tr>
        <tr>
          <td>Period Total Sales (Stock Sold)</td>
          <td class="num">Received: ${escapeHtml(formatCurrency(totals.periodTotalSalesReceived))}</td>
          <td class="num green">${escapeHtml(formatCurrency(totals.periodTotalSales))}</td>
        </tr>
        <tr>
          <td>Period Total Purchases (Stock Taken)</td>
          <td class="num">Paid: ${escapeHtml(formatCurrency(totals.periodTotalPurchasePaid))}</td>
          <td class="num">${escapeHtml(formatCurrency(totals.periodTotalPurchases))}</td>
        </tr>
        <tr>
          <td>Period Advance / Salary / Udhar Paid</td>
          <td class="num">Cash/UPI/Bank given</td>
          <td class="num red">${escapeHtml(formatCurrency(totals.periodTotalAdvanceGiven))}</td>
        </tr>
        <tr>
          <td>Period Work / Labour / Freight Bills Due</td>
          <td class="num">Wages / Bhada / Services</td>
          <td class="num red">${escapeHtml(formatCurrency(totals.periodTotalServiceDue))}</td>
        </tr>
        <tr>
          <td>Period Jama / Settlements Received</td>
          <td class="num">Collections</td>
          <td class="num green">${escapeHtml(formatCurrency(totals.periodTotalJamaReceived))}</td>
        </tr>
        <tr>
          <td><strong>Total Amount Yet to Receive (Receivable)</strong></td>
          <td class="num">${totals.receivablePartiesCount} parties</td>
          <td class="num green"><strong>${escapeHtml(formatCurrency(totals.totalYetToReceive))}</strong></td>
        </tr>
        <tr>
          <td><strong>Total Payable / Yet to Settle (Labour / Suppliers)</strong></td>
          <td class="num">${totals.payablePartiesCount} parties</td>
          <td class="num red"><strong>${escapeHtml(formatCurrency(totals.totalYetToSettlePayable))}</strong></td>
        </tr>
        <tr style="background:#001e50;color:#fff;font-weight:800;">
          <td>NET HISAAB-KITAB BALANCE (Yet to Receive − Payable)</td>
          <td class="num">${totals.netHisaabBalance >= 0 ? 'Net Receivable' : 'Net Payable'}</td>
          <td class="num">${escapeHtml(formatCurrency(totals.netHisaabBalance))}</td>
        </tr>
      </tbody>
    </table>

    <div class="footer">
      <span>Generated locally by ${escapeHtml(company?.name || 'Gurudatta Treding Company')}</span>
      <span>Spark Free Tier Local PDF</span>
    </div>
  </body></html>`;

  await printAndShareHtml(html, `Party Bill Record - ${dateLabel}`);
}
