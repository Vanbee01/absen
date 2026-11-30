import PDFDocument from 'pdfkit';
import type {
  AttendanceRecord,
  CompanySettings,
  EmployeeProfile,
  PayslipRecord,
} from '../shared/types.ts';
import { formatRupiah } from '../shared/payroll.ts';

export async function generatePayslipPdfBuffer(
  payslip: PayslipRecord,
  employee: Pick<EmployeeProfile, 'nik' | 'fullName' | 'division' | 'position' | 'email'>,
  settings: Pick<CompanySettings, 'companyName' | 'companyAddress'>,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 42 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header band
    doc.rect(0, 0, doc.page.width, 96).fill('#0F172A');

    // Geometric company emblem
    doc.save();
    doc.roundedRect(42, 24, 40, 40, 8).fill('#14B8A6');
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(18)
      .text('NK', 42, 36, { width: 40, align: 'center' });
    doc.restore();

    doc
      .fillColor('#F8FAFC')
      .font('Helvetica-Bold')
      .fontSize(16)
      .text(settings.companyName, 94, 26);
    doc
      .fillColor('#94A3B8')
      .font('Helvetica')
      .fontSize(9.5)
      .text(settings.companyAddress, 94, 48, { width: 320 });

    doc
      .fillColor('#2DD4BF')
      .font('Helvetica-Bold')
      .fontSize(12)
      .text('SLIP GAJI KARYAWAN', 360, 28, { width: 192, align: 'right' });
    doc
      .fillColor('#CBD5E1')
      .font('Helvetica')
      .fontSize(9)
      .text(`No: ${payslip.slipNumber}`, 320, 48, { width: 232, align: 'right' })
      .text(`Periode: ${payslip.period} | Status: ${payslip.status}`, 320, 62, {
        width: 232,
        align: 'right',
      });

    // Employee info card
    const infoTop = 116;
    doc
      .roundedRect(42, infoTop, 511, 98, 6)
      .fillAndStroke('#F8FAFC', '#CBD5E1');

    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(10);
    doc.text('Nama Karyawan', 56, infoTop + 14);
    doc.text('NIK', 56, infoTop + 34);
    doc.text('Divisi / Jabatan', 56, infoTop + 54);
    doc.text('Skema / Gaji Harian', 56, infoTop + 74);

    doc.font('Helvetica').fillColor('#334155');
    doc.text(`: ${employee.fullName}`, 164, infoTop + 14);
    doc.text(`: ${employee.nik}`, 164, infoTop + 34);
    doc.text(`: ${employee.division} — ${employee.position}`, 164, infoTop + 54);
    doc.text(
      `: ${payslip.salaryType === 'daily' ? 'Harian' : 'Bulanan'} (${formatRupiah(payslip.dailySalary)}/hari)`,
      164,
      infoTop + 74,
    );

    doc.font('Helvetica-Bold').fillColor('#0F172A');
    doc.text('Kehadiran', 366, infoTop + 14);
    doc.text('Terlambat / Alpha', 366, infoTop + 34);
    doc.text('Jam Lembur', 366, infoTop + 54);

    doc.font('Helvetica').fillColor('#334155');
    doc.text(`: ${payslip.presentDays} / ${payslip.workingDays} hari`, 462, infoTop + 14);
    doc.text(
      `: ${payslip.lateMinutes} mnt / ${payslip.alphaDays} hr`,
      462,
      infoTop + 34,
    );
    doc.text(`: ${payslip.overtimeHours} jam`, 462, infoTop + 54);

    // Two columns: Pendapatan vs Potongan
    const colTop = 232;
    const colWidth = 248;
    const leftX = 42;
    const rightX = 305;

    doc.rect(leftX, colTop, colWidth, 24).fill('#0F172A');
    doc.rect(rightX, colTop, colWidth, 24).fill('#0F172A');
    doc.fillColor('#F8FAFC').font('Helvetica-Bold').fontSize(10);
    doc.text('RINCIAN PENDAPATAN', leftX + 10, colTop + 7);
    doc.text('RINCIAN POTONGAN', rightX + 10, colTop + 7);

    const earningsRows: Array<[string, number]> = [
      ['Gaji Pokok', payslip.baseSalary],
      ['Tunjangan Transport', payslip.allowanceTransport],
      ['Tunjangan Makan', payslip.allowanceMeal],
      ['Tunjangan Jabatan', payslip.allowancePosition],
      ['Upah Lembur', payslip.overtimePay],
      ['Bonus / Insentif', payslip.bonus],
    ];

    const deductionRows: Array<[string, number]> = [
      ['Potongan Keterlambatan', payslip.deductionLate],
      ['Potongan Alpha', payslip.deductionAlpha],
      ['BPJS Kesehatan', payslip.deductionBpjsKes],
      ['BPJS Ketenagakerjaan', payslip.deductionBpjsTk],
      [payslip.pph21Applied ? 'Pajak PPh 21' : 'Pajak PPh 21 (Nonaktif)', payslip.deductionPph21],
      ['Kasbon / Pinjaman', payslip.deductionKasbon],
    ];

    let y = colTop + 34;
    doc.fontSize(9.5);
    for (let i = 0; i < 6; i += 1) {
      const [eLabel, eVal] = earningsRows[i];
      const [dLabel, dVal] = deductionRows[i];

      doc.fillColor('#334155').font('Helvetica').text(eLabel, leftX + 10, y);
      doc
        .fillColor('#0F172A')
        .font('Helvetica-Bold')
        .text(formatRupiah(eVal), leftX + 10, y, {
          width: colWidth - 20,
          align: 'right',
        });

      doc.fillColor('#334155').font('Helvetica').text(dLabel, rightX + 10, y);
      doc
        .fillColor('#0F172A')
        .font('Helvetica-Bold')
        .text(formatRupiah(dVal), rightX + 10, y, {
          width: colWidth - 20,
          align: 'right',
        });

      doc
        .moveTo(leftX, y + 18)
        .lineTo(leftX + colWidth, y + 18)
        .strokeColor('#E2E8F0')
        .stroke();
      doc
        .moveTo(rightX, y + 18)
        .lineTo(rightX + colWidth, y + 18)
        .strokeColor('#E2E8F0')
        .stroke();

      y += 26;
    }

    // Totals row
    const totY = y + 8;
    doc.rect(leftX, totY, colWidth, 28).fill('#ECFEFF');
    doc.rect(rightX, totY, colWidth, 28).fill('#FFF1F2');
    doc.fillColor('#0F766E').font('Helvetica-Bold').fontSize(10);
    doc.text('Total Pendapatan', leftX + 10, totY + 8);
    doc.text(formatRupiah(payslip.totalEarnings), leftX + 10, totY + 8, {
      width: colWidth - 20,
      align: 'right',
    });

    doc.fillColor('#BE123C').font('Helvetica-Bold').fontSize(10);
    doc.text('Total Potongan', rightX + 10, totY + 8);
    doc.text(formatRupiah(payslip.totalDeductions), rightX + 10, totY + 8, {
      width: colWidth - 20,
      align: 'right',
    });

    // Net Salary box
    const netY = totY + 48;
    doc.roundedRect(42, netY, 511, 56, 6).fill('#0F172A');
    doc
      .fillColor('#94A3B8')
      .font('Helvetica')
      .fontSize(10)
      .text('GAJI BERSIH YANG DITERIMA (TAKE HOME PAY)', 58, netY + 12);
    doc
      .fillColor('#2DD4BF')
      .font('Helvetica-Bold')
      .fontSize(18)
      .text(formatRupiah(payslip.netSalary), 58, netY + 28);

    if (payslip.notes) {
      doc
        .fillColor('#475569')
        .font('Helvetica-Oblique')
        .fontSize(9)
        .text(`Catatan: ${payslip.notes}`, 42, netY + 72, { width: 511 });
    }

    // Signature / verification footer
    const footY = netY + 115;
    doc
      .fillColor('#64748B')
      .font('Helvetica')
      .fontSize(8.5)
      .text(
        `Dokumen ini diterbitkan secara elektronik oleh ${settings.companyName} dan sah tanpa tanda tangan basah.`,
        42,
        footY,
      )
      .text(
        `Tanggal Terbit: ${payslip.publishedAt ? payslip.publishedAt.slice(0, 10) : 'Draft Preview'}`,
        42,
        footY + 14,
      );

    doc.end();
  });
}

export async function generateAttendanceReportPdfBuffer(
  records: AttendanceRecord[],
  settings: Pick<CompanySettings, 'companyName'>,
  filterLabel: string,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(15).text(
      `Laporan Absensi Karyawan — ${settings.companyName}`,
    );
    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(9.5)
      .text(`Filter: ${filterLabel} | Total Data: ${records.length}`);
    doc.moveDown(0.8);

    const headers = [
      { label: 'Tanggal', x: 36, w: 72 },
      { label: 'NIK', x: 108, w: 68 },
      { label: 'Nama Karyawan', x: 176, w: 135 },
      { label: 'Divisi', x: 311, w: 115 },
      { label: 'Masuk', x: 426, w: 54 },
      { label: 'Pulang', x: 480, w: 54 },
      { label: 'Status', x: 534, w: 74 },
      { label: 'Jarak (m)', x: 608, w: 62 },
      { label: 'Verifikasi', x: 670, w: 95 },
    ];

    let y = doc.y;
    doc.rect(36, y, 769, 22).fill('#0F172A');
    doc.fillColor('#F8FAFC').font('Helvetica-Bold').fontSize(8.5);
    for (const h of headers) {
      doc.text(h.label, h.x + 4, y + 6, { width: h.w - 8 });
    }
    y += 24;

    doc.font('Helvetica').fontSize(8.5);
    for (const row of records.slice(0, 120)) {
      if (y > 530) {
        doc.addPage();
        y = 36;
      }
      const inTime = row.checkInAt ? row.checkInAt.slice(11, 16) : '-';
      const outTime = row.checkOutAt ? row.checkOutAt.slice(11, 16) : '-';
      const dist = row.checkInDistanceM !== null ? `${Math.round(row.checkInDistanceM)} m` : '-';

      doc.fillColor('#0F172A');
      doc.text(row.workDate, headers[0].x + 4, y + 4, { width: headers[0].w - 8 });
      doc.text(row.employeeNik ?? '-', headers[1].x + 4, y + 4, { width: headers[1].w - 8 });
      doc.text(row.employeeName ?? '-', headers[2].x + 4, y + 4, { width: headers[2].w - 8 });
      doc.text(row.division ?? '-', headers[3].x + 4, y + 4, { width: headers[3].w - 8 });
      doc.text(inTime, headers[4].x + 4, y + 4, { width: headers[4].w - 8 });
      doc.text(outTime, headers[5].x + 4, y + 4, { width: headers[5].w - 8 });
      doc.text(row.status, headers[6].x + 4, y + 4, { width: headers[6].w - 8 });
      doc.text(dist, headers[7].x + 4, y + 4, { width: headers[7].w - 8 });
      doc.text(row.verificationStatus, headers[8].x + 4, y + 4, { width: headers[8].w - 8 });

      doc
        .moveTo(36, y + 19)
        .lineTo(805, y + 19)
        .strokeColor('#E2E8F0')
        .stroke();
      y += 20;
    }

    doc.end();
  });
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function generateAttendanceCsv(records: AttendanceRecord[]): string {
  const header = [
    'Tanggal',
    'NIK',
    'Nama Karyawan',
    'Divisi',
    'Jam Masuk',
    'Jam Pulang',
    'Status',
    'Terlambat (Menit)',
    'Lembur (Menit)',
    'Mode Foto',
    'Jarak Kantor (m)',
    'Status Verifikasi',
  ].join(',');

  const lines = records.map((r) =>
    [
      r.workDate,
      r.employeeNik ?? '',
      r.employeeName ?? '',
      r.division ?? '',
      r.checkInAt ? r.checkInAt.slice(11, 19) : '',
      r.checkOutAt ? r.checkOutAt.slice(11, 19) : '',
      r.status,
      r.lateMinutes,
      r.overtimeMinutes,
      r.photoMode ?? '',
      r.checkInDistanceM ?? '',
      r.verificationStatus,
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  return `\uFEFF${[header, ...lines].join('\n')}`;
}

function escapeHtml(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function generateAttendanceExcelHtml(records: AttendanceRecord[]): string {
  const rows = records
    .map(
      (r) => `<tr>
        <td>${escapeHtml(r.workDate)}</td>
        <td>${escapeHtml(r.employeeNik)}</td>
        <td>${escapeHtml(r.employeeName)}</td>
        <td>${escapeHtml(r.division)}</td>
        <td>${escapeHtml(r.checkInAt ? r.checkInAt.slice(11, 19) : '-')}</td>
        <td>${escapeHtml(r.checkOutAt ? r.checkOutAt.slice(11, 19) : '-')}</td>
        <td>${escapeHtml(r.status)}</td>
        <td>${escapeHtml(r.lateMinutes)}</td>
        <td>${escapeHtml(r.overtimeMinutes)}</td>
        <td>${escapeHtml(r.photoMode)}</td>
        <td>${escapeHtml(r.checkInDistanceM)}</td>
        <td>${escapeHtml(r.verificationStatus)}</td>
      </tr>`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body>
<table border="1">
  <thead>
    <tr>
      <th>Tanggal</th><th>NIK</th><th>Nama Karyawan</th><th>Divisi</th>
      <th>Jam Masuk</th><th>Jam Pulang</th><th>Status</th><th>Terlambat (Menit)</th>
      <th>Lembur (Menit)</th><th>Mode Foto</th><th>Jarak Kantor (m)</th><th>Verifikasi</th>
    </tr>
  </thead>
  <tbody>
    ${rows}
  </tbody>
</table>
</body>
</html>`;
}
